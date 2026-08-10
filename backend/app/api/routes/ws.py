import asyncio
import re

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status

from app.core.security import decode_access_token
from app.services.packet_capture import capture_service
from app.ws.manager import manager

router = APIRouter(tags=["websocket"])

_IPV4_RE = re.compile(r"^(\d{1,3}\.){3}\d{1,3}$")
_BATCH_WINDOW_SECONDS = 0.25


@router.websocket("/ws/live")
async def live_stats(websocket: WebSocket, token: str = ""):
    username = decode_access_token(token)
    if username is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await manager.connect(websocket)
    try:
        while True:
            # Client doesn't need to send anything; we just keep the socket
            # open and let the broadcast loop push updates. Reading here
            # lets us detect disconnects promptly.
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect(websocket)


def _packet_to_dict(packet, device_ip: str) -> dict:
    if packet.src_ip == device_ip and packet.dst_ip == device_ip:
        direction = "local"
    elif packet.src_ip == device_ip:
        direction = "out"
    else:
        direction = "in"
    return {
        "timestamp": packet.timestamp,
        "protocol": packet.protocol,
        "direction": direction,
        "src_ip": packet.src_ip,
        "src_port": packet.src_port,
        "dst_ip": packet.dst_ip,
        "dst_port": packet.dst_port,
        "length": packet.length,
        "info": packet.info,
        "raw_dump": packet.raw_dump,
    }


@router.websocket("/ws/packets")
async def packet_stream(websocket: WebSocket, token: str = "", ip: str = ""):
    username = decode_access_token(token)
    if username is None or not _IPV4_RE.match(ip):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await websocket.accept()
    queue = capture_service.subscribe(ip)
    try:
        while True:
            batch = [await queue.get()]
            deadline = asyncio.get_event_loop().time() + _BATCH_WINDOW_SECONDS
            while True:
                remaining = deadline - asyncio.get_event_loop().time()
                if remaining <= 0:
                    break
                try:
                    batch.append(await asyncio.wait_for(queue.get(), timeout=remaining))
                except asyncio.TimeoutError:
                    break
            await websocket.send_json(
                {"type": "packets", "packets": [_packet_to_dict(p, ip) for p in batch]}
            )
    except WebSocketDisconnect:
        pass
    finally:
        capture_service.unsubscribe(ip, queue)
