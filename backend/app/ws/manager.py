from __future__ import annotations

import asyncio
import json
import logging
from typing import Any

from fastapi import WebSocket
from starlette.websockets import WebSocketState

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Manages WebSocket connections for job progress updates."""

    def __init__(self) -> None:
        self._job_connections: dict[int, list[WebSocket]] = {}
        self._lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket, job_id: int) -> None:
        await websocket.accept()
        async with self._lock:
            if job_id not in self._job_connections:
                self._job_connections[job_id] = []
            self._job_connections[job_id].append(websocket)
        logger.info(f"WebSocket connected for job {job_id}")

    async def disconnect(self, websocket: WebSocket, job_id: int) -> None:
        async with self._lock:
            if job_id in self._job_connections:
                self._job_connections[job_id] = [
                    ws for ws in self._job_connections[job_id] if ws != websocket
                ]
                if not self._job_connections[job_id]:
                    del self._job_connections[job_id]
        logger.debug(f"WebSocket disconnected for job {job_id}")

    async def send_progress(
        self,
        job_id: int,
        progress: int,
        stage: str,
        details: dict[str, Any] | None = None,
        status: str = "running",
    ) -> None:
        """Send progress update to all connections watching a job."""
        async with self._lock:
            connections = list(self._job_connections.get(job_id, []))

        message = json.dumps({
            "type": "progress",
            "job_id": job_id,
            "progress": progress,
            "stage": stage,
            "status": status,
            "details": details,
        })

        for websocket in connections:
            try:
                if websocket.client_state == WebSocketState.CONNECTED:
                    await websocket.send_text(message)
            except Exception as e:
                logger.warning(f"Failed to send progress to websocket: {e}")

    async def send_completion(
        self, job_id: int, result: dict[str, Any] | None = None, error: str | None = None
    ) -> None:
        """Send completion notification and close connections."""
        async with self._lock:
            connections = list(self._job_connections.get(job_id, []))

        status = "failed" if error else "completed"
        message = json.dumps({
            "type": "completion",
            "job_id": job_id,
            "status": status,
            "result": result,
            "error": error,
        })

        for websocket in connections:
            try:
                if websocket.client_state == WebSocketState.CONNECTED:
                    await websocket.send_text(message)
                    await websocket.close()
            except Exception as e:
                logger.warning(f"Failed to send completion: {e}")

        async with self._lock:
            self._job_connections.pop(job_id, None)


_manager: ConnectionManager | None = None


def get_ws_manager() -> ConnectionManager:
    global _manager
    if _manager is None:
        _manager = ConnectionManager()
    return _manager
