from datetime import datetime

from pydantic import BaseModel, Field, field_validator


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    username: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str = Field(min_length=8, max_length=128)


class ApConfigOut(BaseModel):
    ssid: str
    password: str
    is_open: bool
    channel: int
    band: str


class ApConfigUpdate(BaseModel):
    ssid: str = Field(min_length=1, max_length=32)
    # Empty string = open network (no password). Non-empty must meet the
    # WPA2 8-63 character requirement — enforced in the validator below
    # rather than via min_length, since 0 is also a valid length here.
    password: str = Field(default="", max_length=63)
    channel: int = Field(ge=0, le=165)
    band: str = Field(pattern="^(a|bg)$")

    @field_validator("password")
    @classmethod
    def _validate_password(cls, value: str) -> str:
        if value and not (8 <= len(value) <= 63):
            raise ValueError("Password must be empty (open network) or 8-63 characters (WPA2 requirement)")
        return value


class ApStatus(BaseModel):
    is_running: bool
    ssid: str
    channel: int
    connected_stations: int
    ap_interface: str
    wan_interface: str


class DeviceOut(BaseModel):
    id: int
    mac_address: str
    friendly_name: str | None
    last_ip: str | None
    last_hostname: str | None
    is_blocked: bool
    is_online: bool
    is_portal_authorized: bool
    portal_name: str | None
    portal_phone: str | None
    first_seen: datetime
    last_seen: datetime
    total_rx_bytes: int
    total_tx_bytes: int
    rx_bps: float = 0.0
    tx_bps: float = 0.0

    model_config = {"from_attributes": True}


class DeviceRenameRequest(BaseModel):
    friendly_name: str = Field(min_length=1, max_length=128)


class DeviceBlockRequest(BaseModel):
    is_blocked: bool


class BandwidthSnapshot(BaseModel):
    timestamp: str | None
    total_rx_bps: float
    total_tx_bps: float
    device_count: int
    devices: dict[str, dict]


class BandwidthHistoryPoint(BaseModel):
    timestamp: datetime
    rx_rate_bps: float
    tx_rate_bps: float


class PacketOut(BaseModel):
    timestamp: float
    protocol: str
    direction: str  # "in" | "out" | "local" (both ends are known devices)
    src_ip: str
    src_port: int | None
    dst_ip: str
    dst_port: int | None
    length: int
    info: str
    raw_dump: str = ""


class PacketCaptureStatus(BaseModel):
    available: bool
    last_error: str | None


class CaptureSettingsOut(BaseModel):
    retention_hours: float
    capture_udp: bool


class CaptureSettingsUpdate(BaseModel):
    retention_hours: float = Field(ge=0.1, le=168)  # 6 minutes .. 7 days
    capture_udp: bool


class IpInfoOut(BaseModel):
    ip: str
    is_private: bool
    hostname: str | None = None
    org: str | None = None
    isp: str | None = None
    asn: str | None = None
    country: str | None = None
    country_code: str | None = None
    city: str | None = None
    error: str | None = None


class HostStats(BaseModel):
    cpu_percent: float
    memory_percent: float
    memory_used_mb: float
    memory_total_mb: float
    wan_interface: dict
    ap_interface: dict
