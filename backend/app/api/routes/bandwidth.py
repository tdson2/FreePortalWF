from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.database import get_db
from app.db.models import Device, TrafficSample
from app.schemas import BandwidthHistoryPoint, BandwidthSnapshot
from app.services.bandwidth import monitor

router = APIRouter(prefix="/api/bandwidth", tags=["bandwidth"], dependencies=[Depends(get_current_user)])


@router.get("/summary", response_model=BandwidthSnapshot)
async def bandwidth_summary(db: AsyncSession = Depends(get_db)):
    totals = monitor.totals()
    device_count = await db.scalar(select(func.count()).select_from(Device))
    return BandwidthSnapshot(
        timestamp=monitor.latest_snapshot.get("timestamp"),
        total_rx_bps=totals["total_rx_bps"],
        total_tx_bps=totals["total_tx_bps"],
        device_count=device_count or 0,
        devices=monitor.latest_snapshot.get("devices", {}),
    )


@router.get("/history", response_model=list[BandwidthHistoryPoint])
async def bandwidth_history(
    device_id: int | None = Query(default=None),
    hours: int = Query(default=1, ge=1, le=24 * 7),
    db: AsyncSession = Depends(get_db),
):
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    stmt = select(TrafficSample).where(TrafficSample.timestamp >= cutoff).order_by(TrafficSample.timestamp)
    if device_id is not None:
        stmt = stmt.where(TrafficSample.device_id == device_id)
    result = await db.execute(stmt)
    samples = result.scalars().all()
    return [
        BandwidthHistoryPoint(
            timestamp=s.timestamp, rx_rate_bps=s.rx_rate_bps, tx_rate_bps=s.tx_rate_bps
        )
        for s in samples
    ]


@router.get("/history/total", response_model=list[BandwidthHistoryPoint])
async def bandwidth_history_total(
    hours: int = Query(default=1, ge=1, le=24 * 7),
    db: AsyncSession = Depends(get_db),
):
    """Total (all devices summed) bandwidth, bucketed to the minute for a
    smooth aggregate chart on the dashboard."""
    cutoff = datetime.utcnow() - timedelta(hours=hours)
    bucket = func.strftime("%Y-%m-%d %H:%M:00", TrafficSample.timestamp)
    stmt = (
        select(
            bucket.label("bucket"),
            func.sum(TrafficSample.rx_rate_bps).label("rx"),
            func.sum(TrafficSample.tx_rate_bps).label("tx"),
        )
        .where(TrafficSample.timestamp >= cutoff)
        .group_by(bucket)
        .order_by(bucket)
    )
    result = await db.execute(stmt)
    return [
        BandwidthHistoryPoint(timestamp=datetime.fromisoformat(row.bucket), rx_rate_bps=row.rx or 0, tx_rate_bps=row.tx or 0)
        for row in result.all()
    ]
