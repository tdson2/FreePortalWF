from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class CaptureSettings(Base):
    """Singleton row (id is always 1) holding the admin-editable packet
    capture policy — see app/services/capture_settings.py."""

    __tablename__ = "capture_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    retention_hours: Mapped[float] = mapped_column(Float, default=1.0)
    capture_udp: Mapped[bool] = mapped_column(Boolean, default=True)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Device(Base):
    """A client known to the portal, keyed by MAC address."""

    __tablename__ = "devices"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    mac_address: Mapped[str] = mapped_column(String(17), unique=True, index=True)
    friendly_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    last_ip: Mapped[str | None] = mapped_column(String(45), nullable=True)
    last_hostname: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    total_rx_bytes: Mapped[int] = mapped_column(Integer, default=0)
    total_tx_bytes: Mapped[int] = mapped_column(Integer, default=0)

    # Captive portal: new devices start unauthorized (blocked + redirected to
    # the portal form) until they submit name/phone — see app/services/portal.py.
    is_portal_authorized: Mapped[bool] = mapped_column(Boolean, default=False)
    portal_name: Mapped[str | None] = mapped_column(String(128), nullable=True)
    portal_phone: Mapped[str | None] = mapped_column(String(32), nullable=True)
    portal_authorized_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    samples: Mapped[list["TrafficSample"]] = relationship(
        back_populates="device", cascade="all, delete-orphan"
    )


class TrafficSample(Base):
    """A point-in-time snapshot of a device's cumulative traffic counters, used for history charts."""

    __tablename__ = "traffic_samples"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    device_id: Mapped[int] = mapped_column(ForeignKey("devices.id"), index=True)
    timestamp: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    rx_bytes: Mapped[int] = mapped_column(Integer, default=0)
    tx_bytes: Mapped[int] = mapped_column(Integer, default=0)
    rx_rate_bps: Mapped[float] = mapped_column(Float, default=0.0)
    tx_rate_bps: Mapped[float] = mapped_column(Float, default=0.0)

    device: Mapped["Device"] = relationship(back_populates="samples")

