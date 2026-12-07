import asyncio
import logging
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import SessionLocal, init_db
from app.routers import auth, projects, images, jobs, meshes
from app.ws import router as ws_router

# Configure logging for app modules
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
# Set app loggers to INFO level
logging.getLogger("app").setLevel(logging.INFO)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    settings.ensure_directories()
    init_db()

    worker_task = None
    if settings.worker_enabled:
        try:
            from app.services.job_queue import JobQueue
            from app.worker.executor import WorkerExecutor

            def session_factory():
                return SessionLocal()

            job_queue = JobQueue(session_factory)
            executor = WorkerExecutor(job_queue)
            worker_task = asyncio.create_task(executor.run_forever())
            logger.info("Background worker started")
        except ImportError:
            logger.warning("ML dependencies not installed, worker disabled")

    yield

    if worker_task is not None:
        worker_task.cancel()
        try:
            await worker_task
        except asyncio.CancelledError:
            pass
        logger.info("Background worker stopped")


app = FastAPI(
    title="Protogen",
    description="Image to 3D mesh generator with validation and repair",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5180", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(projects.router)
app.include_router(images.router)
app.include_router(jobs.router)
app.include_router(meshes.router)
app.include_router(ws_router)


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "healthy"}


@app.get("/api/info")
async def api_info() -> dict:
    from app.services.repair import is_pymeshlab_available

    settings = get_settings()
    return {
        "version": "0.1.0",
        "auth_enabled": settings.auth_enabled,
        "device": settings.device,
        "pymeshlab_available": is_pymeshlab_available(),
        "default_image_model": settings.default_image_model,
        "default_image_prompt": settings.default_image_prompt,
    }
