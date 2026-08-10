import re

from fastapi import APIRouter, Depends, HTTPException

from app.api.deps import get_current_user
from app.schemas import IpInfoOut
from app.services.ip_lookup import lookup_ip

router = APIRouter(prefix="/api/lookup", tags=["lookup"], dependencies=[Depends(get_current_user)])

_IP_RE = re.compile(r"^([0-9a-fA-F:.]{2,45})$")  # loose IPv4/IPv6 shape check


@router.get("/{ip}", response_model=IpInfoOut)
async def lookup(ip: str):
    if not _IP_RE.match(ip):
        raise HTTPException(status_code=400, detail="Not a valid IP address")
    info = await lookup_ip(ip)
    return IpInfoOut(**info.__dict__)
