import io
import logging
import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from fastapi.responses import FileResponse, StreamingResponse
from PIL import Image as PILImage
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.auth import User, require_auth
from app.config import Settings, get_settings
from app.database import SessionLocal, get_db
from app.models import Image, Project
from app.models.image import ImageType
from app.models.job import JobType
from app.services.job_queue import JobQueue
from app.services.image_preprocessor import preview_from_paths

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["images"])

ALLOWED_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}


class ImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    project_id: int
    type: str
    file_path: str
    mask_path: str | None
    prompt: str | None
    generation_params: dict | None
    is_selected: bool
    created_at: datetime
    mesh_count: int = 0


class ImageSelectUpdate(BaseModel):
    is_selected: bool


class ImageGenerationRequest(BaseModel):
    prompt: str
    model: str | None = None
    negative_prompt: str | None = None
    num_inference_steps: int | None = None
    guidance_scale: float = 7.5
    seed: int | None = None


def image_to_response(image: Image) -> ImageResponse:
    """Convert Image model to response with mesh_count."""
    return ImageResponse(
        id=image.id,
        project_id=image.project_id,
        type=image.type,
        file_path=image.file_path,
        mask_path=image.mask_path,
        prompt=image.prompt,
        generation_params=image.generation_params,
        is_selected=image.is_selected,
        created_at=image.created_at,
        mesh_count=len(image.meshes),
    )


@router.post(
    "/projects/{project_id}/images/upload",
    response_model=list[ImageResponse],
    status_code=status.HTTP_201_CREATED,
)
async def upload_images(
    project_id: int,
    files: list[UploadFile],
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> list[ImageResponse]:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    uploaded_images = []
    project_images_dir = settings.images_path / str(project_id)
    project_images_dir.mkdir(parents=True, exist_ok=True)

    for file in files:
        if not file.filename:
            continue

        ext = Path(file.filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"File type {ext} not allowed. Allowed: {ALLOWED_EXTENSIONS}",
            )

        file_id = uuid.uuid4().hex
        filename = f"{file_id}{ext}"
        file_path = project_images_dir / filename

        async with aiofiles.open(file_path, "wb") as f:
            content = await file.read()
            await f.write(content)

        image = Image(
            project_id=project_id,
            type=ImageType.UPLOADED.value,
            file_path=str(file_path.relative_to(settings.data_path)),
            is_selected=True,
        )
        db.add(image)
        uploaded_images.append(image)

    db.commit()

    for img in uploaded_images:
        db.refresh(img)

    return [image_to_response(img) for img in uploaded_images]


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    status: str
    progress: int


@router.post(
    "/projects/{project_id}/images/generate",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def generate_image(
    project_id: int,
    data: ImageGenerationRequest,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    settings = get_settings()
    model = data.model or settings.default_image_model

    generation_params = {
        "model": model,
        "negative_prompt": data.negative_prompt,
        "num_inference_steps": data.num_inference_steps,
        "guidance_scale": data.guidance_scale,
        "seed": data.seed,
    }

    image = Image(
        project_id=project_id,
        type=ImageType.GENERATED.value,
        file_path="",
        prompt=data.prompt,
        generation_params=generation_params,
        is_selected=True,
    )
    db.add(image)
    db.commit()
    db.refresh(image)

    job_queue = JobQueue(lambda: SessionLocal())
    job = job_queue.enqueue(JobType.GENERATE_IMAGE, "image", image.id)

    return JobResponse.model_validate(job)


class ImageModelInfo(BaseModel):
    id: str
    name: str
    repo: str
    default_steps: int


@router.get("/image-models", response_model=list[ImageModelInfo])
async def list_image_models(
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> list[ImageModelInfo]:
    """List available image generation models."""
    from app.services.image_generator import parse_model_config

    models = parse_model_config(settings.image_models)
    return [
        ImageModelInfo(
            id=info.id,
            name=info.name,
            repo=info.repo,
            default_steps=info.default_steps,
        )
        for info in models.values()
    ]


@router.get("/images", response_model=list[ImageResponse])
async def list_images(
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
    project_id: int | None = None,
) -> list[ImageResponse]:
    """List all images with optional project filter."""
    query = db.query(Image)
    if project_id is not None:
        query = query.filter(Image.project_id == project_id)
    images = query.order_by(Image.created_at.desc()).all()
    return [image_to_response(img) for img in images]


@router.get("/images/{image_id}", response_model=ImageResponse)
async def get_image(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> ImageResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )
    return image_to_response(image)


@router.get("/images/{image_id}/file")
async def get_image_file(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> FileResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    file_path = settings.data_path / image.file_path
    if not file_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image file not found",
        )

    return FileResponse(file_path)


@router.get("/images/{image_id}/mask")
async def get_mask_file(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> FileResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    if not image.mask_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask not generated yet",
        )

    file_path = settings.data_path / image.mask_path
    if not file_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask file not found",
        )

    return FileResponse(file_path)


@router.get("/images/{image_id}/masked")
async def get_masked_preview(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> StreamingResponse:
    """Get the image composited with its mask (transparent background preview)."""
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    if not image.mask_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask not generated yet",
        )

    image_path = settings.data_path / image.file_path
    mask_path = settings.data_path / image.mask_path

    if not image_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image file not found",
        )

    if not mask_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask file not found",
        )

    original = PILImage.open(image_path).convert("RGB")
    mask = PILImage.open(mask_path).convert("L")

    if mask.size != original.size:
        mask = mask.resize(original.size, PILImage.Resampling.LANCZOS)

    rgba = PILImage.new("RGBA", original.size)
    rgba.paste(original, (0, 0))
    rgba.putalpha(mask)

    buffer = io.BytesIO()
    rgba.save(buffer, format="PNG")
    buffer.seek(0)

    return StreamingResponse(buffer, media_type="image/png")


class PreprocessPreviewRequest(BaseModel):
    border_ratio: float = 0.15


@router.post("/images/{image_id}/preprocess-preview")
async def get_preprocess_preview(
    image_id: int,
    config: PreprocessPreviewRequest,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> StreamingResponse:
    """Get a 512x512 preview showing how the image will be preprocessed for mesh generation.

    Returns RGBA PNG with transparent padding to show object positioning.
    """
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    if not image.mask_path:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask not generated yet",
        )

    image_path = settings.data_path / image.file_path
    mask_path = settings.data_path / image.mask_path

    if not image_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image file not found",
        )

    if not mask_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mask file not found",
        )

    border_ratio = max(0.05, min(0.30, config.border_ratio))

    try:
        preview = preview_from_paths(image_path, mask_path, border_ratio)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )

    buffer = io.BytesIO()
    preview.save(buffer, format="PNG")
    buffer.seek(0)

    return StreamingResponse(buffer, media_type="image/png")


@router.put("/images/{image_id}/mask", response_model=ImageResponse)
async def save_mask(
    image_id: int,
    mask: UploadFile,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> ImageResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    if not mask.filename or not mask.filename.lower().endswith(".png"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mask must be a PNG file",
        )

    mask_filename = Path(image.file_path).stem + "_mask.png"
    mask_relative_path = Path(image.file_path).parent / mask_filename
    mask_path = settings.data_path / mask_relative_path

    mask_path.parent.mkdir(parents=True, exist_ok=True)

    async with aiofiles.open(mask_path, "wb") as f:
        content = await mask.read()
        await f.write(content)

    image.mask_path = str(mask_relative_path)
    db.commit()
    db.refresh(image)

    return image_to_response(image)


@router.post("/images/{image_id}/regenerate-mask", response_model=JobResponse)
async def regenerate_mask(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    job_queue = JobQueue(lambda: SessionLocal())
    job = job_queue.enqueue(JobType.MASK, "image", image_id)

    return JobResponse.model_validate(job)


@router.patch("/images/{image_id}/select", response_model=ImageResponse)
async def toggle_image_selection(
    image_id: int,
    data: ImageSelectUpdate,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> ImageResponse:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    image.is_selected = data.is_selected
    db.commit()
    db.refresh(image)

    return image_to_response(image)


@router.delete("/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_image(
    image_id: int,
    db: Annotated[Session, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    _user: Annotated[User, Depends(require_auth)],
) -> None:
    image = db.get(Image, image_id)
    if not image:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Image not found",
        )

    # Delete files (skip if file_path is empty, e.g. incomplete generation)
    if image.file_path:
        file_path = settings.data_path / image.file_path
        if file_path.exists() and file_path.is_file():
            file_path.unlink()

    if image.mask_path:
        mask_path = settings.data_path / image.mask_path
        if mask_path.exists() and mask_path.is_file():
            mask_path.unlink()

    db.delete(image)
    db.commit()
