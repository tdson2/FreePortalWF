from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="WFP_")

    # --- Network interfaces ---
    ap_interface: str = "wlan0"       # WiFi interface NetworkManager runs the AP on
    wan_interface: str = "eth0"       # interface with internet access (informational; NM's
                                       # "shared" mode auto-selects the default-route interface)

    # --- The NetworkManager connection profile this app controls ---
    # Point this at an existing hotspot profile (e.g. one already created via
    # nm-connection-editor or `nmcli device wifi hotspot`) so starting/stopping
    # it doesn't disrupt anything already using that profile.
    nm_connection_name: str = "Hotspot"

    # --- Default AP config (only used the first time /api/ap/config is read,
    # before it's ever synced from the real NM connection) ---
    default_ssid: str = "FreePortalWiFi"
    default_password: str = "changeme123"
    default_channel: int = 0  # 0 = auto
    default_band: str = "bg"  # "bg" = 2.4GHz, "a" = 5GHz

    # --- Paths ---
    # NetworkManager's own dnsmasq instance writes DHCP leases here, named
    # after the AP interface. Leave blank to auto-derive from ap_interface.
    dnsmasq_leases_path: str = ""

    # --- App / DB ---
    database_url: str = "sqlite+aiosqlite:///./freeportal.db"
    secret_key: str = "CHANGE_ME_IN_PRODUCTION_ENV"
    access_token_expire_minutes: int = 60 * 12
    algorithm: str = "HS256"

    # --- Monitoring ---
    poll_interval_seconds: float = 2.0
    history_retention_hours: int = 24 * 7

    # --- Bootstrap admin user (only used if no user exists yet) ---
    admin_username: str = "admin"
    admin_password: str = "admin123"

    # --- Captive portal ---
    # New devices are blocked + DNAT-redirected to the portal form until they
    # submit name/phone. Requires the same iptables sudoers rule as bandwidth
    # accounting — no extra privileges needed. The port must match whatever
    # port this app is actually served on (see `uvicorn --port`).
    portal_enabled: bool = True
    portal_port: int = 8000

    @property
    def resolved_dnsmasq_leases_path(self) -> str:
        return self.dnsmasq_leases_path or f"/var/lib/NetworkManager/dnsmasq-{self.ap_interface}.leases"


@lru_cache
def get_settings() -> Settings:
    return Settings()
