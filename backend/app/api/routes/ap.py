from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_user
from app.core.config import get_settings
from app.schemas import ApConfigOut, ApConfigUpdate, ApStatus
from app.services import network, wifi_ap
from app.services.wifi_ap import ApValidationError

router = APIRouter(prefix="/api/ap", tags=["access-point"], dependencies=[Depends(get_current_user)])
settings = get_settings()


@router.get("/status", response_model=ApStatus)
async def get_status():
    running = await wifi_ap.is_running()
    config = await wifi_ap.get_config()
    stations = await wifi_ap.list_connected_stations() if running else []
    return ApStatus(
        is_running=running,
        ssid=config["ssid"],
        channel=config["channel"],
        connected_stations=len(stations),
        ap_interface=settings.ap_interface,
        wan_interface=settings.wan_interface,
    )


@router.get("/config", response_model=ApConfigOut)
async def get_config():
    return ApConfigOut(**(await wifi_ap.get_config()))


@router.put("/config", response_model=ApConfigOut)
async def update_config(payload: ApConfigUpdate):
    try:
        await wifi_ap.apply_config(payload.ssid, payload.password, payload.channel, payload.band)
    except ApValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=500, detail=f"NetworkManager rejected the change: {exc}") from exc

    # `connection modify` only updates the stored profile — it does NOT
    # reconfigure an already-broadcasting AP (security/SSID/channel changes
    # need a re-activation to actually take effect on air). Without this,
    # the live hotspot silently keeps running with its old settings, which
    # looks like "the open-network toggle doesn't work" even though the
    # profile was updated correctly. Connected clients will briefly drop
    # and reassociate, same as toggling WiFi off/on.
    if await wifi_ap.is_running():
        await wifi_ap.start()

    return ApConfigOut(**(await wifi_ap.get_config()))


@router.post("/start", response_model=ApStatus)
async def start_ap():
    await network.ensure_accounting_chain()
    if not await wifi_ap.start():
        raise HTTPException(
            status_code=500,
            detail=f"Failed to bring up NetworkManager connection '{settings.nm_connection_name}'.",
        )
    return await get_status()


@router.post("/stop", response_model=ApStatus)
async def stop_ap():
    await wifi_ap.stop()
    return await get_status()
