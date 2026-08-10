"""Per-client traffic accounting and blocking via iptables.

NAT/forwarding themselves are NOT managed here: when the controlled
NetworkManager connection uses `ipv4.method=shared` (the default for a
hotspot profile), NM sets up masquerading and `net.ipv4.ip_forward` on its
own whenever that connection is active, using whatever interface currently
holds the default route. Duplicating that here would just be redundant
rules to keep in sync.

What NM does *not* do is per-client byte accounting, so this module adds a
dedicated chain (WFP_ACCT) in the mangle table with two RETURN rules per
client IP (source-match and destination-match). iptables keeps per-rule
byte/packet counters that get polled and diffed over time into instantaneous
rates — see app/services/bandwidth.py.

iptables itself needs root, which the app's own user normally doesn't have
(nmcli, unlike iptables, is polkit-mediated and needs no elevation here).
Commands are transparently run under `sudo -n` when not already root; see
README for the one-time NOPASSWD sudoers rule this depends on.
"""

import os
import re

from app.core.config import get_settings
from app.services.system_cmd import CommandResult, run

settings = get_settings()

ACCT_CHAIN = "WFP_ACCT"
_IPV4_RE = re.compile(r"^(\d{1,3}\.){3}\d{1,3}$")

_COUNTER_LINE_RE = re.compile(
    # The protocol column reads "all" on iptables-legacy but "0" on
    # iptables-nft (this app's rules never specify -p, so it's always
    # "match anything" either way) — accept either rather than hardcoding one.
    r"^\s*\d+\s+(?P<pkts>\d+)\s+(?P<bytes>\d+)\s+RETURN\s+\S+\s+--\s+\S+\s+\S+\s+"
    r"(?P<src>\S+)\s+(?P<dst>\S+)"
)


def _validate_ip(ip: str) -> str:
    if not _IPV4_RE.match(ip):
        raise ValueError(f"Invalid IPv4 address: {ip}")
    return ip


async def _iptables(*args: str, check: bool = False) -> CommandResult:
    argv = ["iptables", *args]
    if os.geteuid() != 0:
        argv = ["sudo", "-n", *argv]
    return await run(argv, check=check)


async def ensure_accounting_chain() -> None:
    """Idempotently create the WFP_ACCT chain and hook it into FORWARD."""
    await _iptables("-t", "mangle", "-N", ACCT_CHAIN)  # no-op if it already exists
    check = await _iptables("-t", "mangle", "-C", "FORWARD", "-j", ACCT_CHAIN)
    if not check.ok:
        await _iptables("-t", "mangle", "-I", "FORWARD", "-j", ACCT_CHAIN, check=True)


async def ensure_device_accounted(ip_address: str) -> None:
    """Add per-IP counter rules for a client if they don't already exist."""
    ip_address = _validate_ip(ip_address)
    for args in (
        ("-s", ip_address, "-j", "RETURN"),
        ("-d", ip_address, "-j", "RETURN"),
    ):
        check = await _iptables("-t", "mangle", "-C", ACCT_CHAIN, *args)
        if not check.ok:
            await _iptables("-t", "mangle", "-A", ACCT_CHAIN, *args, check=True)


async def remove_device_accounting(ip_address: str) -> None:
    ip_address = _validate_ip(ip_address)
    for args in (
        ("-s", ip_address, "-j", "RETURN"),
        ("-d", ip_address, "-j", "RETURN"),
    ):
        await _iptables("-t", "mangle", "-D", ACCT_CHAIN, *args)


async def read_accounting_counters() -> dict[str, dict[str, int]]:
    """Return {ip: {"tx_bytes": upload_from_ip, "rx_bytes": download_to_ip}}."""
    result = await _iptables("-t", "mangle", "-L", ACCT_CHAIN, "-v", "-n", "-x", "--line-numbers")
    counters: dict[str, dict[str, int]] = {}
    if not result.ok:
        return counters

    for line in result.stdout.splitlines():
        match = _COUNTER_LINE_RE.match(line)
        if not match:
            continue
        byte_count = int(match.group("bytes"))
        src, dst = match.group("src"), match.group("dst")
        if src != "0.0.0.0/0":
            ip = src.split("/")[0]
            counters.setdefault(ip, {"tx_bytes": 0, "rx_bytes": 0})
            counters[ip]["tx_bytes"] = byte_count
        elif dst != "0.0.0.0/0":
            ip = dst.split("/")[0]
            counters.setdefault(ip, {"tx_bytes": 0, "rx_bytes": 0})
            counters[ip]["rx_bytes"] = byte_count
    return counters


async def block_device(ip_address: str) -> None:
    ip_address = _validate_ip(ip_address)
    check = await _iptables("-C", "FORWARD", "-s", ip_address, "-j", "DROP")
    if not check.ok:
        await _iptables("-I", "FORWARD", "1", "-s", ip_address, "-j", "DROP", check=True)


async def unblock_device(ip_address: str) -> None:
    ip_address = _validate_ip(ip_address)
    await _iptables("-D", "FORWARD", "-s", ip_address, "-j", "DROP")


def _portal_redirect_args(ip_address: str, ap_ip: str, portal_port: int) -> tuple[str, ...]:
    return (
        "-i", settings.ap_interface, "-s", ip_address, "-p", "tcp", "--dport", "80",
        "-j", "DNAT", "--to-destination", f"{ap_ip}:{portal_port}",
    )


async def add_portal_redirect(ip_address: str, ap_ip: str, portal_port: int) -> None:
    """Captive portal: send this (not-yet-authorized) client's plain HTTP
    traffic to our own portal page instead of wherever it was headed —
    combined with block_device() this is what makes a phone/laptop pop up
    "Sign in to Wi-Fi network" the way a public hotspot does."""
    ip_address = _validate_ip(ip_address)
    args = _portal_redirect_args(ip_address, ap_ip, portal_port)
    check = await _iptables("-t", "nat", "-C", "PREROUTING", *args)
    if not check.ok:
        await _iptables("-t", "nat", "-I", "PREROUTING", "1", *args, check=True)


async def remove_portal_redirect(ip_address: str, ap_ip: str, portal_port: int) -> None:
    ip_address = _validate_ip(ip_address)
    await _iptables("-t", "nat", "-D", "PREROUTING", *_portal_redirect_args(ip_address, ap_ip, portal_port))
