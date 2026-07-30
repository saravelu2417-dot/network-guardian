"""WebSocket endpoint streaming live monitoring status to the dashboard."""

import asyncio
import json

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from app.security import decode_token
from app.services.ws_manager import manager

router = APIRouter(tags=["Realtime"])


@router.websocket("/ws/live")
async def live(websocket: WebSocket, token: str = Query(default="")):
    """Authenticated live feed. The client passes ?token=<JWT>."""
    payload = decode_token(token) if token else None
    if not payload:
        await websocket.close(code=4401)
        return

    await manager.connect(websocket)
    try:
        while True:
            # The client sends periodic pings; anything else is ignored.
            try:
                message = await asyncio.wait_for(websocket.receive_text(), timeout=60)
                if message == "ping":
                    await websocket.send_text(json.dumps({"type": "pong"}))
            except asyncio.TimeoutError:
                await websocket.send_text(json.dumps({"type": "heartbeat"}))
    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        pass
    finally:
        await manager.disconnect(websocket)
