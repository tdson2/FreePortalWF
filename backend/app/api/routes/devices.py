from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.database import get_db
from app.db.models import Device
from app.schemas import (
    CaptureSettingsOut,
    CaptureSettingsUpdate,
    DeviceBlockRequest,
    DeviceOut,
    DeviceRenameRequest,
    PacketCaptureStatus,
    PacketOut,
)
from app.services import capture_settings, devices as devices_service
from app.services.bandwidth import monitor
from app.services.packet_capture import Packet, capture_service

router = APIRouter(prefix="/api/devices", tags=["devices"], dependencies=[Depends(get_current_user)])


def _to_out(device: Device) -> DeviceOut:
    rates = monitor.latest_snapshot.get("devices", {}).get(device.last_ip or "", {})
    return DeviceOut(
        id=device.id,
        mac_address=device.mac_address,
        friendly_name=device.friendly_name,
        last_ip=device.last_ip,
        last_hostname=device.last_hostname,
        is_blocked=device.is_blocked,
        is_online=bool(device.__dict__.get("is_online", False)),
        is_portal_authorized=device.is_portal_authorized,
        portal_name=device.portal_name,
        portal_phone=device.portal_phone,
        first_seen=device.first_seen,
        last_seen=device.last_seen,
        total_rx_bytes=device.total_rx_bytes,
        total_tx_bytes=device.total_tx_bytes,
        rx_bps=rates.get("rx_bps", 0.0),
        tx_bps=rates.get("tx_bps", 0.0),
    )


@router.get("", response_model=list[DeviceOut])
async def list_devices(db: AsyncSession = Depends(get_db)):
    all_devices = await devices_service.sync_devices(db)
    return [_to_out(d) for d in all_devices]


async def _get_device_or_404(db: AsyncSession, device_id: int) -> Device:
    result = await db.execute(select(Device).where(Device.id == device_id))
    device = result.scalar_one_or_none()
    if device is None:
        raise HTTPException(status_code=404, detail="Device not found")
    return device


@router.patch("/{device_id}/name", response_model=DeviceOut)
async def rename_device(device_id: int, payload: DeviceRenameRequest, db: AsyncSession = Depends(get_db)):
    device = await _get_device_or_404(db, device_id)
    device = await devices_service.rename_device(db, device, payload.friendly_name)
    return _to_out(device)


@router.patch("/{device_id}/block", response_model=DeviceOut)
async def block_device(device_id: int, payload: DeviceBlockRequest, db: AsyncSession = Depends(get_db)):
    device = await _get_device_or_404(db, device_id)
    device = await devices_service.set_device_blocked(db, device, payload.is_blocked)
    return _to_out(device)


def _packet_to_out(packet: Packet, device_ip: str) -> PacketOut:
    if packet.src_ip == device_ip and packet.dst_ip == device_ip:
        direction = "local"
    elif packet.src_ip == device_ip:
        direction = "out"
    else:
        direction = "in"
    return PacketOut(
        timestamp=packet.timestamp,
        protocol=packet.protocol,
        direction=direction,
        src_ip=packet.src_ip,
        src_port=packet.src_port,
        dst_ip=packet.dst_ip,
        dst_port=packet.dst_port,
        length=packet.length,
        info=packet.info,
        raw_dump=packet.raw_dump,
    )


@router.get("/capture/status", response_model=PacketCaptureStatus)
async def packet_capture_status():
    return PacketCaptureStatus(available=capture_service.available, last_error=capture_service.last_error)


@router.get("/capture/settings", response_model=CaptureSettingsOut)
async def get_capture_settings(db: AsyncSession = Depends(get_db)):
    row = await capture_settings.get(db)
    return CaptureSettingsOut(retention_hours=row.retention_hours, capture_udp=row.capture_udp)


@router.put("/capture/settings", response_model=CaptureSettingsOut)
async def update_capture_settings(payload: CaptureSettingsUpdate, db: AsyncSession = Depends(get_db)):
    row = await capture_settings.update(db, payload.retention_hours, payload.capture_udp)
    return CaptureSettingsOut(retention_hours=row.retention_hours, capture_udp=row.capture_udp)


@router.get("/{device_id}/packets", response_model=list[PacketOut])
async def device_packets(
    device_id: int, limit: int = Query(default=100, ge=1, le=500), db: AsyncSession = Depends(get_db)
):
    device = await _get_device_or_404(db, device_id)
    if not device.last_ip:
        return []
    packets = capture_service.recent_packets(device.last_ip, limit=limit)
    return [_packet_to_out(p, device.last_ip) for p in packets]


@router.get("/{device_id}/protocols", response_model=dict[str, int])
async def device_protocol_breakdown(device_id: int, db: AsyncSession = Depends(get_db)):
    device = await _get_device_or_404(db, device_id)
    if not device.last_ip:
        return {}
    return capture_service.protocol_breakdown(device.last_ip)
