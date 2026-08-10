"""Loads/saves the admin-editable packet capture policy (retention window,
whether UDP is captured at all) and keeps the running capture_service in
sync with it. Persisted as a singleton DB row so it survives restarts."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import CaptureSettings
from app.services.packet_capture import capture_service

_ROW_ID = 1


async def _get_or_create(db: AsyncSession) -> CaptureSettings:
    result = await db.execute(select(CaptureSettings).where(CaptureSettings.id == _ROW_ID))
    row = result.scalar_one_or_none()
    if row is None:
        row = CaptureSettings(id=_ROW_ID)
        db.add(row)
        await db.commit()
        await db.refresh(row)
    return row


async def get(db: AsyncSession) -> CaptureSettings:
    return await _get_or_create(db)


async def load_into_service(db: AsyncSession) -> CaptureSettings:
    row = await _get_or_create(db)
    capture_service.retention_hours = row.retention_hours
    capture_service.capture_udp = row.capture_udp
    return row


async def update(db: AsyncSession, retention_hours: float, capture_udp: bool) -> CaptureSettings:
    row = await _get_or_create(db)
    row.retention_hours = retention_hours
    row.capture_udp = capture_udp
    await db.commit()
    await db.refresh(row)
    capture_service.retention_hours = row.retention_hours
    capture_service.capture_udp = row.capture_udp
    return row
