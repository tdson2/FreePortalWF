from fastapi import APIRouter, Depends

from app.api.deps import get_current_user
from app.schemas import HostStats
from app.services.system_stats import get_host_stats

router = APIRouter(prefix="/api/system", tags=["system"], dependencies=[Depends(get_current_user)])


@router.get("/stats", response_model=HostStats)
async def system_stats():
    return get_host_stats()
