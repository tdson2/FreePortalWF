import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.api.routes import ap, auth, bandwidth, devices, lookup, portal, system, ws
from app.core.config import get_settings
from app.core.security import hash_password
from app.db.database import AsyncSessionLocal, init_db
from app.db.models import User
from app.services import capture_settings, devices as devices_service, network
from app.services.bandwidth import monitor
from app.services.packet_capture import capture_service
from app.ws.manager import manager

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("freeportal.main")
settings = get_settings()

_background_tasks: list[asyncio.Task] = []


async def _ensure_bootstrap_admin() -> None:
    async with AsyncSessionLocal() as db:
        result = await db.execute(select(User))
        if result.scalars().first() is not None:
            return
        db.add(
            User(
                username=settings.admin_username,
                hashed_password=hash_password(settings.admin_password),
            )
        )
        await db.commit()
        logger.warning(
            "Created bootstrap admin user %r with the configured default password. "
            "Change it immediately in production.",
            settings.admin_username,
        )


async def _monitor_loop() -> None:
    """Background loop: reconcile devices, poll bandwidth counters, and
    push a combined snapshot to every connected dashboard websocket."""
    prune_counter = 0
    while True:
        try:
            async with AsyncSessionLocal() as db:
                all_devices = await devices_service.sync_devices(db)

            snapshot = await monitor.poll_once()

            devices_payload = []
            for device in all_devices:
                rates = snapshot["devices"].get(device.last_ip or "", {})
                devices_payload.append(
                    {
                        "id": device.id,
                        "mac_address": device.mac_address,
                        "friendly_name": device.friendly_name,
                        "last_ip": device.last_ip,
                        "is_online": bool(device.__dict__.get("is_online", False)),
                        "is_blocked": device.is_blocked,
                        "rx_bps": rates.get("rx_bps", 0.0),
                        "tx_bps": rates.get("tx_bps", 0.0),
                        "total_rx_bytes": rates.get("rx_bytes", device.total_rx_bytes),
                        "total_tx_bytes": rates.get("tx_bytes", device.total_tx_bytes),
                    }
                )

            online_count = sum(1 for d in all_devices if d.__dict__.get("is_online"))
            await manager.broadcast_json(
                {
                    "type": "snapshot",
                    "timestamp": snapshot["timestamp"],
                    "totals": {**monitor.totals(), "device_count": online_count},
                    "devices": devices_payload,
                }
            )

            prune_counter += 1
            if prune_counter >= 300:  # roughly hourly at a 2s poll interval
                await monitor.prune_old_samples()
                prune_counter = 0

        except Exception:
            logger.exception("monitor loop iteration failed")

        await asyncio.sleep(settings.poll_interval_seconds)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await _ensure_bootstrap_admin()
    try:
        await network.ensure_accounting_chain()
    except Exception:
        logger.warning(
            "Could not set up the iptables accounting chain (bandwidth numbers will stay at "
            "zero until this is fixed) — see README for the required sudoers rule.",
            exc_info=True,
        )
    async with AsyncSessionLocal() as db:
        await capture_settings.load_into_service(db)
    await capture_service.start(settings.ap_interface)
    _background_tasks.append(asyncio.create_task(_monitor_loop()))
    yield
    await capture_service.stop()
    for task in _background_tasks:
        task.cancel()


app = FastAPI(title="FreePortalWF API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(ap.router)
app.include_router(devices.router)
app.include_router(bandwidth.router)
app.include_router(lookup.router)
app.include_router(system.router)
app.include_router(ws.router)


@app.get("/api/health")
async def health():
    return {"status": "ok"}


# Registered LAST: portal.router has a catch-all `/{full_path:path}` GET
# route (any unmatched path shows the captive-portal form for unauthorized
# guest devices) that must never shadow the API/websocket routes above.
app.include_router(portal.router)
