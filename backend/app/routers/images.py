import uuid
from datetime import datetime
from pathlib import Path
from typing import Annotated

import aiofiles
from fastapi import APIRouter, Depends, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.auth import User, require_auth
from app.config import Settings, get_settings
from app.database import get_db
from app.models import Image, Project
from app.models.image import ImageType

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
    is_selected: bool
    created_at: datetime


class ImageSelectUpdate(BaseModel):
    is_selected: bool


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

    return [ImageResponse.model_validate(img) for img in uploaded_images]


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
    return ImageResponse.model_validate(image)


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

    return ImageResponse.model_validate(image)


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

    # Delete files
    file_path = settings.data_path / image.file_path
    if file_path.exists():
        file_path.unlink()

    if image.mask_path:
        mask_path = settings.data_path / image.mask_path
        if mask_path.exists():
            mask_path.unlink()

    db.delete(image)
    db.commit()
