"""Reads DHCP leases written by NetworkManager's own dnsmasq instance.

NetworkManager spawns and owns dnsmasq itself for any connection using
`ipv4.method=shared` (visible as `nm-dnsmasq-<iface>` in `ps`), writing
leases to `/var/lib/NetworkManager/dnsmasq-<iface>.leases` in the same
format upstream dnsmasq uses. This module only parses that file — it does
not manage the dnsmasq process, which is entirely NM's responsibility.
"""

import os
import re
from dataclasses import dataclass
from datetime import datetime

from app.core.config import get_settings
from app.services.system_cmd import run

settings = get_settings()

# dnsmasq lease line: <expiry-epoch> <mac> <ip> <hostname> <client-id>
_LEASE_LINE_RE = re.compile(
    r"^(?P<expiry>\d+)\s+(?P<mac>[0-9A-Fa-f:]{17})\s+(?P<ip>\S+)\s+(?P<hostname>\S+)\s+\S+$"
)


@dataclass
class DhcpLease:
    mac_address: str
    ip_address: str
    hostname: str | None
    expires_at: datetime


def parse_leases(raw: str) -> list[DhcpLease]:
    leases: list[DhcpLease] = []
    for line in raw.splitlines():
        match = _LEASE_LINE_RE.match(line.strip())
        if not match:
            continue
        hostname = match.group("hostname")
        leases.append(
            DhcpLease(
                mac_address=match.group("mac").lower(),
                ip_address=match.group("ip"),
                hostname=None if hostname == "*" else hostname,
                expires_at=datetime.fromtimestamp(int(match.group("expiry"))),
            )
        )
    return leases


async def read_leases() -> list[DhcpLease]:
    """Best-effort: this file is written root-only by NM's dnsmasq. If we're
    not root, fall back to the same scoped `sudo -n cat` pattern used for
    iptables (see network.py) rather than requiring the whole app to run as
    root just to read one file. Missing entirely, or still unreadable
    without that sudoers rule, both degrade to "no hostnames yet" — the
    primary device list comes from the ARP table (wifi_ap.list_neighbors),
    not from here.
    """
    path = settings.resolved_dnsmasq_leases_path
    try:
        with open(path) as f:
            raw = f.read()
        return parse_leases(raw)
    except FileNotFoundError:
        return []
    except PermissionError:
        pass

    argv = ["cat", path]
    if os.geteuid() != 0:
        argv = ["sudo", "-n", *argv]
    result = await run(argv)
    if not result.ok:
        return []
    return parse_leases(result.stdout)
