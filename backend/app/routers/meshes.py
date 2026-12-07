import logging
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, model_validator
from sqlalchemy.orm import Session

from app.auth import User, require_auth
from app.config import Settings, get_settings
from app.database import SessionLocal, get_db
from app.models import Image, Mesh, MeshVersion, Project
from app.models.job import JobType
from app.services.export import ExportFormat, ExportService, ExportUnit, MIME_TYPES
from app.services.job_queue import JobQueue
from app.services.repair import RepairConfig

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["meshes"])


class MeshResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    image_id: int
    preset_id: int | None
    file_path: str
    validation_result: dict | None
    current_version: int
    created_at: datetime


class MeshVersionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    mesh_id: int
    version: int
    file_path: str
    operation: str
    created_at: datetime


class GenerationConfig(BaseModel):
    num_inference_steps: int = 50
    guidance_scale: float = 7.5
    octree_resolution: int = 384
    seed: int | None = None
    border_ratio: float = 0.15


class ImageViewAssignment(BaseModel):
    image_id: int
    view: Literal["front", "back", "left", "right"] | None = None


class GenerateMeshRequest(BaseModel):
    image_id: int | None = None
    images: list[ImageViewAssignment] | None = None
    preset_id: int | None = None
    config: GenerationConfig | None = None

    @model_validator(mode="after")
    def validate_image_input(self):
        if not self.image_id and not self.images:
            raise ValueError("Either image_id or images must be provided")
        if self.image_id and self.images:
            raise ValueError("Cannot specify both image_id and images")
        if self.images:
            if len(self.images) < 2 or len(self.images) > 4:
                raise ValueError("Multi-view requires 2-4 images")
            views = [img.view for img in self.images if img.view]
            if len(views) != len(set(views)):
                raise ValueError("Duplicate view assignments not allowed")
        return self


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    status: str
    progress: int


class RepairRequest(BaseModel):
    config: RepairConfig
    auto_validate: bool = True


class ExportPreviewResponse(BaseModel):
    mesh_id: int
    version: int
    filename: str
    stats: dict
    estimated_sizes: dict[str, int]


class ExportRequest(BaseModel):
    format: ExportFormat = ExportFormat.STL
    unit: ExportUnit = ExportUnit.MM
    scale: float = 1.0


@router.post(
    "/projects/{project_id}/meshes/generate",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def generate_mesh(
    project_id: int,
    data: GenerateMeshRequest,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    """Start mesh generation job from an image or multiple images (multi-view)."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    params = data.config.model_dump() if data.config else {}

    if data.images:
        views: dict[str, int] = {}
        primary_image_id: int | None = None

        for i, img_assignment in enumerate(data.images):
            image = db.get(Image, img_assignment.image_id)
            if not image or image.project_id != project_id:
                raise HTTPException(
                    status_code=400,
                    detail=f"Image {img_assignment.image_id} not found in project",
                )
            if not image.mask_path:
                raise HTTPException(
                    status_code=400,
                    detail=f"Image {img_assignment.image_id} has no mask",
                )

            if i == 0:
                primary_image_id = img_assignment.image_id

            view = img_assignment.view or ["front", "back", "left", "right"][i]
            views[view] = img_assignment.image_id

        params["views"] = views
        params["multi_view"] = True
        image_id = primary_image_id
    else:
        image = db.get(Image, data.image_id)
        if not image or image.project_id != project_id:
            raise HTTPException(status_code=400, detail="Image not found in project")
        if not image.mask_path:
            raise HTTPException(status_code=400, detail="Image has no mask")
        image_id = data.image_id

    mesh = Mesh(
        project_id=project_id,
        image_id=image_id,
        preset_id=data.preset_id,
        params=params,
        file_path="",
        current_version=1,
    )
    db.add(mesh)
    db.commit()
    db.refresh(mesh)

    job_queue = JobQueue(lambda: SessionLocal())
    job = job_queue.enqueue(JobType.GENERATE_MESH, "mesh", mesh.id)

    logger.info(f"Mesh generation job {job.id} created for mesh {mesh.id}")
    return JobResponse.model_validate(job)


@router.get("/meshes", response_model=list[MeshResponse])
async def list_meshes(
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
    project_id: int | None = None,
    image_id: int | None = None,
) -> list[MeshResponse]:
    """List all meshes with optional filters."""
    query = db.query(Mesh)
    if project_id is not None:
        query = query.filter(Mesh.project_id == project_id)
    if image_id is not None:
        query = query.filter(Mesh.image_id == image_id)
    meshes = query.order_by(Mesh.created_at.desc()).all()
    return [MeshResponse.model_validate(m) for m in meshes]


@router.get("/meshes/{mesh_id}", response_model=MeshResponse)
async def get_mesh(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> MeshResponse:
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")
    return MeshResponse.model_validate(mesh)


@router.get("/meshes/{mesh_id}/file")
async def get_mesh_file(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> FileResponse:
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.file_path:
        raise HTTPException(status_code=404, detail="Mesh file not ready")

    file_path = settings.data_path / mesh.file_path
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Mesh file not found")

    return FileResponse(
        file_path,
        media_type="model/gltf-binary",
        filename=f"mesh_{mesh_id}.glb",
    )


@router.get("/meshes/{mesh_id}/versions", response_model=list[MeshVersionResponse])
async def list_mesh_versions(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> list[MeshVersionResponse]:
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")
    return [MeshVersionResponse.model_validate(v) for v in mesh.versions]


@router.post(
    "/meshes/{mesh_id}/validate",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def validate_mesh(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    """Start mesh validation job."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.file_path:
        raise HTTPException(status_code=400, detail="Mesh file not ready")

    job_queue = JobQueue(lambda: SessionLocal())
    job = job_queue.enqueue(JobType.VALIDATE, "mesh", mesh_id)

    logger.info(f"Validation job {job.id} created for mesh {mesh_id}")
    return JobResponse.model_validate(job)


@router.get("/meshes/{mesh_id}/validation")
async def get_validation_result(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> dict:
    """Get the latest validation result for a mesh."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.validation_result:
        raise HTTPException(status_code=404, detail="No validation result available")

    return mesh.validation_result


@router.delete("/meshes/{mesh_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mesh(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> None:
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if mesh.file_path:
        file_path = settings.data_path / mesh.file_path
        if file_path.exists():
            file_path.unlink()

    for version in mesh.versions:
        version_path = settings.data_path / version.file_path
        if version_path.exists():
            version_path.unlink()

    db.delete(mesh)
    db.commit()
    logger.info(f"Mesh {mesh_id} deleted")


@router.post(
    "/meshes/{mesh_id}/repair",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def repair_mesh(
    mesh_id: int,
    data: RepairRequest,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    """Start mesh repair job with selected operations."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.file_path:
        raise HTTPException(status_code=400, detail="Mesh file not ready")

    has_operation = any([
        data.config.remove_non_manifold,
        data.config.fill_holes,
        data.config.isotropic_remesh,
        data.config.decimate,
        data.config.enforce_scale,
        data.config.voxel_remesh,
    ])
    if not has_operation:
        raise HTTPException(status_code=400, detail="At least one repair operation required")

    job_queue = JobQueue(lambda: SessionLocal())
    job = job_queue.enqueue(
        JobType.REPAIR,
        "mesh",
        mesh.id,
        job_metadata={
            "config": data.config.model_dump(),
            "auto_validate": data.auto_validate,
        },
    )

    logger.info(f"Repair job {job.id} created for mesh {mesh_id}")
    return JobResponse.model_validate(job)


@router.post("/meshes/{mesh_id}/undo", response_model=MeshResponse)
async def undo_mesh_version(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> MeshResponse:
    """Revert mesh to previous version."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if mesh.current_version <= 1:
        raise HTTPException(status_code=400, detail="No previous version available")

    prev_version = (
        db.query(MeshVersion)
        .filter(
            MeshVersion.mesh_id == mesh.id,
            MeshVersion.version == mesh.current_version - 1,
        )
        .first()
    )
    if not prev_version:
        raise HTTPException(status_code=400, detail="Previous version not found")

    mesh.file_path = prev_version.file_path
    mesh.current_version -= 1
    mesh.validation_result = None
    db.commit()
    db.refresh(mesh)

    logger.info(f"Mesh {mesh_id} reverted to version {mesh.current_version}")
    return MeshResponse.model_validate(mesh)


@router.post("/meshes/{mesh_id}/redo", response_model=MeshResponse)
async def redo_mesh_version(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> MeshResponse:
    """Advance mesh to next version (if available)."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    next_version = (
        db.query(MeshVersion)
        .filter(
            MeshVersion.mesh_id == mesh.id,
            MeshVersion.version == mesh.current_version + 1,
        )
        .first()
    )
    if not next_version:
        raise HTTPException(status_code=400, detail="No next version available")

    mesh.file_path = next_version.file_path
    mesh.current_version += 1
    mesh.validation_result = None
    db.commit()
    db.refresh(mesh)

    logger.info(f"Mesh {mesh_id} advanced to version {mesh.current_version}")
    return MeshResponse.model_validate(mesh)


@router.get("/meshes/{mesh_id}/versions/{version}/file")
async def get_mesh_version_file(
    mesh_id: int,
    version: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> FileResponse:
    """Download a specific version of a mesh."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    mesh_version = (
        db.query(MeshVersion)
        .filter(MeshVersion.mesh_id == mesh_id, MeshVersion.version == version)
        .first()
    )
    if not mesh_version:
        raise HTTPException(status_code=404, detail="Version not found")

    file_path = settings.data_path / mesh_version.file_path
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Version file not found")

    return FileResponse(
        file_path,
        media_type="model/gltf-binary",
        filename=f"mesh_{mesh_id}_v{version}.glb",
    )


@router.get("/meshes/{mesh_id}/export/preview", response_model=ExportPreviewResponse)
async def get_export_preview(
    mesh_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> ExportPreviewResponse:
    """Get export preview with mesh stats and estimated file sizes."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.file_path:
        raise HTTPException(status_code=400, detail="Mesh file not ready")

    file_path = settings.data_path / mesh.file_path
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Mesh file not found")

    export_service = ExportService.get_instance(settings)
    stats = export_service.get_mesh_stats(file_path)

    estimated_sizes = {}
    for fmt in ExportFormat:
        estimated_sizes[fmt.value] = export_service.estimate_export_size(file_path, fmt)

    project = db.get(Project, mesh.project_id)
    image = db.get(Image, mesh.image_id)
    image_name = image.file_path.split("/")[-1] if image and image.file_path else None

    filename_base = export_service.generate_filename(
        project_name=project.name if project else "mesh",
        image_name=image_name,
        version=mesh.current_version,
        format=ExportFormat.STL,
    ).rsplit(".", 1)[0]

    return ExportPreviewResponse(
        mesh_id=mesh_id,
        version=mesh.current_version,
        filename=filename_base,
        stats=stats,
        estimated_sizes=estimated_sizes,
    )


@router.post("/meshes/{mesh_id}/export")
async def export_mesh(
    mesh_id: int,
    data: ExportRequest,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> FileResponse:
    """Export mesh in specified format with unit/scale options."""
    mesh = db.get(Mesh, mesh_id)
    if not mesh:
        raise HTTPException(status_code=404, detail="Mesh not found")

    if not mesh.file_path:
        raise HTTPException(status_code=400, detail="Mesh file not ready")

    input_path = settings.data_path / mesh.file_path
    if not input_path.exists():
        raise HTTPException(status_code=404, detail="Mesh file not found")

    export_service = ExportService.get_instance(settings)

    project = db.get(Project, mesh.project_id)
    image = db.get(Image, mesh.image_id)
    image_name = image.file_path.split("/")[-1] if image and image.file_path else None

    filename = export_service.generate_filename(
        project_name=project.name if project else "mesh",
        image_name=image_name,
        version=mesh.current_version,
        format=data.format,
    )

    try:
        output_path, _ = export_service.export_mesh(
            input_path=input_path,
            format=data.format,
            unit=data.unit,
            scale=data.scale,
        )
    except Exception as e:
        logger.error(f"Export failed for mesh {mesh_id}: {e}")
        raise HTTPException(status_code=500, detail=f"Export failed: {str(e)}")

    logger.info(f"Mesh {mesh_id} exported as {filename}")

    return FileResponse(
        path=output_path,
        media_type=MIME_TYPES[data.format],
        filename=filename,
        background=None,
    )
