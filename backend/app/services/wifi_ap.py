"""Controls the access point through NetworkManager (nmcli) rather than
driving hostapd directly.

This targets the common case where the sharing machine's WiFi card is
already managed by NetworkManager (the default on most desktop/laptop Linux
installs) — including, often, an existing "Hotspot" connection profile
created via nm-connection-editor, GNOME/KDE settings, or a previous `nmcli
device wifi hotspot` call. Rather than ripping the interface away from NM
(which would drop anyone currently connected) this service configures and
starts/stops that same NM connection profile.

No sudo is required for any of this: NetworkManager's D-Bus policy grants
`network-control` / `settings.modify.system` to users in the standard admin
groups (verified empirically on the target host — `nmcli general
permissions` shows `yes`, not `auth`), so nmcli talks to the system NM
daemon without a privilege prompt.
"""

import re

from app.core.config import get_settings
from app.services.system_cmd import run

settings = get_settings()

_SSID_RE = re.compile(r"^[\x20-\x7E]{1,32}$")
_MAC_RE = re.compile(r"^[0-9A-Fa-f]{2}(:[0-9A-Fa-f]{2}){5}$")


class ApValidationError(ValueError):
    pass


def validate_ssid(ssid: str) -> str:
    if not _SSID_RE.match(ssid):
        raise ApValidationError("SSID must be 1-32 printable ASCII characters")
    return ssid


def validate_password(password: str) -> str:
    # Empty means "open network, no password" — anything else must meet the
    # WPA2 passphrase length requirement.
    if password and not (8 <= len(password) <= 63):
        raise ApValidationError("Password must be empty (open network) or 8-63 characters (WPA2 requirement)")
    return password


def validate_band(band: str) -> str:
    if band not in {"bg", "a"}:
        raise ApValidationError("Band must be 'bg' (2.4GHz) or 'a' (5GHz)")
    return band


def validate_channel(channel: int) -> int:
    # 0 means "let NetworkManager/the driver pick" (nmcli's auto value).
    if not (0 <= channel <= 165):
        raise ApValidationError("Channel must be between 0 (auto) and 165")
    return channel


async def get_config() -> dict:
    result = await run(
        [
            "nmcli", "--terse", "--show-secrets",
            "--fields",
            "802-11-wireless.ssid,802-11-wireless.channel,802-11-wireless.band,"
            "802-11-wireless-security.key-mgmt,802-11-wireless-security.psk",
            "connection", "show", settings.nm_connection_name,
        ]
    )
    values: dict[str, str] = {}
    for line in result.stdout.splitlines():
        if ":" not in line:
            continue
        key, _, value = line.partition(":")
        values[key] = value

    key_mgmt = values.get("802-11-wireless-security.key-mgmt", "")
    return {
        "ssid": values.get("802-11-wireless.ssid", settings.default_ssid),
        "password": values.get("802-11-wireless-security.psk", ""),
        "is_open": key_mgmt == "",
        "channel": int(values.get("802-11-wireless.channel") or 0),
        "band": values.get("802-11-wireless.band") or "bg",
    }


async def apply_config(ssid: str, password: str, channel: int, band: str) -> None:
    validate_ssid(ssid)
    validate_password(password)
    validate_band(band)
    validate_channel(channel)

    await run(
        [
            "nmcli", "connection", "modify", settings.nm_connection_name,
            "802-11-wireless.ssid", ssid,
            "802-11-wireless.band", band,
            "802-11-wireless.channel", str(channel),
        ],
        check=True,
    )

    if password:
        await run(
            [
                "nmcli", "connection", "modify", settings.nm_connection_name,
                "802-11-wireless-security.key-mgmt", "wpa-psk",
                "802-11-wireless-security.psk", password,
            ],
            check=True,
        )
    else:
        # Open network: drop the whole security settings group rather than
        # just clearing the psk, so no stale key-mgmt is left behind.
        await run(
            ["nmcli", "connection", "modify", settings.nm_connection_name, "remove", "802-11-wireless-security"],
            check=True,
        )


async def start() -> bool:
    result = await run(["nmcli", "connection", "up", settings.nm_connection_name])
    return result.ok


async def stop() -> bool:
    result = await run(["nmcli", "connection", "down", settings.nm_connection_name])
    return result.ok


async def is_running() -> bool:
    result = await run(["nmcli", "--terse", "--fields", "NAME", "connection", "show", "--active"])
    active_names = {line.strip() for line in result.stdout.splitlines()}
    return settings.nm_connection_name in active_names


async def list_neighbors() -> list[tuple[str, str]]:
    """Return (mac, ip) pairs from the AP interface's neighbor table
    (ARP/NDP cache) — this is the primary source of "who's on the network
    right now" for this app, since NetworkManager doesn't expose associated
    stations over nmcli the way hostapd_cli would, `iw` isn't installed on
    this host, and the DHCP lease file NM's dnsmasq writes is root-only.
    Any client that has exchanged an ARP packet recently shows up here with
    both its IP and MAC, regardless of the entry's reachability state.
    """
    result = await run(["ip", "neigh", "show", "dev", settings.ap_interface])
    pairs: list[tuple[str, str]] = []
    for line in result.stdout.splitlines():
        parts = line.split()
        if not parts or "lladdr" not in parts:
            continue
        ip = parts[0]
        mac = parts[parts.index("lladdr") + 1]
        if _MAC_RE.match(mac):
            pairs.append((mac.lower(), ip))
    return pairs


async def list_connected_stations() -> list[str]:
    """MAC addresses only — see list_neighbors() for the (mac, ip) pairs."""
    return [mac for mac, _ip in await list_neighbors()]


_IPV4_ADDR_RE = re.compile(r"inet (\d{1,3}(?:\.\d{1,3}){3})/")


async def get_ap_ip() -> str | None:
    """The AP interface's own IPv4 address (the hotspot gateway — where the
    captive portal DNAT redirect sends unauthorized clients)."""
    result = await run(["ip", "-4", "addr", "show", "dev", settings.ap_interface])
    match = _IPV4_ADDR_RE.search(result.stdout)
    return match.group(1) if match else None
