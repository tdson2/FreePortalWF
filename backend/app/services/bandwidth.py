import time
from datetime import datetime, timedelta

from sqlalchemy import delete, select

from app.core.config import get_settings
from app.db.database import AsyncSessionLocal
from app.db.models import Device, TrafficSample
from app.services import network

settings = get_settings()


class BandwidthMonitor:
    """Polls iptables byte counters, converts cumulative counts into
    instantaneous rates, and persists periodic samples for history charts.
    Keeps the latest snapshot in memory so the websocket layer can push
    updates without round-tripping through the database every tick.
    """

    def __init__(self) -> None:
        self._prev_counters: dict[str, dict] = {}
        self.latest_snapshot: dict = {"devices": {}, "timestamp": None}

    async def poll_once(self) -> dict:
        counters = await network.read_accounting_counters()
        now = time.time()
        rates: dict[str, dict] = {}

        for ip, counts in counters.items():
            prev = self._prev_counters.get(ip)
            tx_bps = rx_bps = 0.0
            if prev:
                dt = max(now - prev["ts"], 0.001)
                tx_delta = max(counts["tx_bytes"] - prev["tx_bytes"], 0)
                rx_delta = max(counts["rx_bytes"] - prev["rx_bytes"], 0)
                tx_bps = (tx_delta * 8) / dt
                rx_bps = (rx_delta * 8) / dt
            rates[ip] = {
                "tx_bytes": counts["tx_bytes"],
                "rx_bytes": counts["rx_bytes"],
                "tx_bps": round(tx_bps, 1),
                "rx_bps": round(rx_bps, 1),
            }
            self._prev_counters[ip] = {**counts, "ts": now}

        await self._persist(rates)

        self.latest_snapshot = {"devices": rates, "timestamp": datetime.utcnow().isoformat()}
        return self.latest_snapshot

    async def _persist(self, rates: dict[str, dict]) -> None:
        if not rates:
            return
        async with AsyncSessionLocal() as db:
            result = await db.execute(select(Device).where(Device.last_ip.in_(rates.keys())))
            devices_by_ip = {d.last_ip: d for d in result.scalars().all()}

            for ip, data in rates.items():
                device = devices_by_ip.get(ip)
                if device is None:
                    continue
                device.total_rx_bytes = data["rx_bytes"]
                device.total_tx_bytes = data["tx_bytes"]
                db.add(
                    TrafficSample(
                        device_id=device.id,
                        rx_bytes=data["rx_bytes"],
                        tx_bytes=data["tx_bytes"],
                        rx_rate_bps=data["rx_bps"],
                        tx_rate_bps=data["tx_bps"],
                    )
                )
            await db.commit()

    async def prune_old_samples(self) -> None:
        cutoff = datetime.utcnow() - timedelta(hours=settings.history_retention_hours)
        async with AsyncSessionLocal() as db:
            await db.execute(delete(TrafficSample).where(TrafficSample.timestamp < cutoff))
            await db.commit()

    def totals(self) -> dict:
        """Aggregate throughput across devices with an active iptables
        accounting rule. Deliberately doesn't include a device count here —
        that would count "devices with accounting set up" (zero until the
        sudoers rule exists, and always a beat behind newly-joined devices
        either way), not "devices actually connected". Callers that want a
        device count should use the real device list instead.
        """
        devices = self.latest_snapshot.get("devices", {})
        return {
            "total_rx_bps": round(sum(d["rx_bps"] for d in devices.values()), 1),
            "total_tx_bps": round(sum(d["tx_bps"] for d in devices.values()), 1),
        }


monitor = BandwidthMonitor()
