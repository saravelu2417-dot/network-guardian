"""WebSocket connection registry for pushing live status to dashboards."""

import asyncio
import json
from typing import Any, Dict, List

from fastapi import WebSocket


class ConnectionManager:
    def __init__(self) -> None:
        self._connections: List[WebSocket] = []
        self._lock = asyncio.Lock()
        self.last_payload: Dict[str, Any] = {}

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections.append(websocket)
        if self.last_payload:
            try:
                await websocket.send_text(json.dumps(self.last_payload, default=str))
            except Exception:  # noqa: BLE001
                pass

    async def disconnect(self, websocket: WebSocket) -> None:
        async with self._lock:
            if websocket in self._connections:
                self._connections.remove(websocket)

    async def broadcast(self, payload: Dict[str, Any]) -> None:
        # Only the single-company "status" shape is replayed to new connections —
        # per-company "company_status" frames would otherwise clobber it for
        # whichever company last ran a cycle.
        if payload.get("type") == "status":
            self.last_payload = payload
        message = json.dumps(payload, default=str)
        async with self._lock:
            targets = list(self._connections)
        dead = []
        for connection in targets:
            try:
                await connection.send_text(message)
            except Exception:  # noqa: BLE001
                dead.append(connection)
        if dead:
            async with self._lock:
                for connection in dead:
                    if connection in self._connections:
                        self._connections.remove(connection)

    @property
    def count(self) -> int:
        return len(self._connections)


manager = ConnectionManager()
