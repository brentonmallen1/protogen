from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Query

from app.ws.manager import get_ws_manager

router = APIRouter()


@router.websocket("/ws/jobs/{job_id}")
async def job_progress_websocket(
    websocket: WebSocket,
    job_id: int,
    token: str = Query(None),
) -> None:
    """WebSocket endpoint for real-time job progress updates."""
    manager = get_ws_manager()
    await manager.connect(websocket, job_id)

    try:
        while True:
            data = await websocket.receive_text()
            if data == "close":
                break
    except WebSocketDisconnect:
        pass
    finally:
        await manager.disconnect(websocket, job_id)
