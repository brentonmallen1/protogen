from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth import User, require_auth
from app.database import get_db
from app.models import Project, Image, Mesh

router = APIRouter(prefix="/api/projects", tags=["projects"])


class ProjectCreate(BaseModel):
    name: str
    description: str | None = None


class ProjectUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    image_prompt: str | None = None


class ImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    file_path: str
    mask_path: str | None
    prompt: str | None
    generation_params: dict | None
    is_selected: bool
    created_at: datetime
    mesh_count: int = 0


class MeshResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    image_id: int
    preset_id: int | None
    file_path: str
    validation_result: dict | None
    current_version: int
    created_at: datetime


class ProjectResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    image_prompt: str | None
    created_at: datetime
    updated_at: datetime
    image_count: int = 0
    mesh_count: int = 0


class ProjectDetailResponse(ProjectResponse):
    images: list[ImageResponse] = []
    meshes: list[MeshResponse] = []


@router.get("", response_model=list[ProjectResponse])
async def list_projects(
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> list[ProjectResponse]:
    stmt = select(Project).order_by(Project.updated_at.desc())
    projects = db.scalars(stmt).all()

    result = []
    for project in projects:
        result.append(
            ProjectResponse(
                id=project.id,
                name=project.name,
                description=project.description,
                image_prompt=project.image_prompt,
                created_at=project.created_at,
                updated_at=project.updated_at,
                image_count=len(project.images),
                mesh_count=len(project.meshes),
            )
        )
    return result


@router.post("", response_model=ProjectResponse, status_code=status.HTTP_201_CREATED)
async def create_project(
    data: ProjectCreate,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> ProjectResponse:
    project = Project(name=data.name, description=data.description)
    db.add(project)
    db.commit()
    db.refresh(project)

    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        image_prompt=project.image_prompt,
        created_at=project.created_at,
        updated_at=project.updated_at,
        image_count=0,
        mesh_count=0,
    )


def image_to_response(img: Image) -> ImageResponse:
    """Convert Image model to response with mesh_count."""
    return ImageResponse(
        id=img.id,
        type=img.type,
        file_path=img.file_path,
        mask_path=img.mask_path,
        prompt=img.prompt,
        generation_params=img.generation_params,
        is_selected=img.is_selected,
        created_at=img.created_at,
        mesh_count=len(img.meshes),
    )


@router.get("/{project_id}", response_model=ProjectDetailResponse)
async def get_project(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> ProjectDetailResponse:
    stmt = (
        select(Project)
        .where(Project.id == project_id)
        .options(
            selectinload(Project.images).selectinload(Image.meshes),
            selectinload(Project.meshes),
        )
        .execution_options(populate_existing=True)
    )
    project = db.scalar(stmt)

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    return ProjectDetailResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        image_prompt=project.image_prompt,
        created_at=project.created_at,
        updated_at=project.updated_at,
        image_count=len(project.images),
        mesh_count=len(project.meshes),
        images=[image_to_response(img) for img in project.images],
        meshes=[MeshResponse.model_validate(mesh) for mesh in project.meshes],
    )


@router.patch("/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: int,
    data: ProjectUpdate,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> ProjectResponse:
    project = db.get(Project, project_id)

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    if data.name is not None:
        project.name = data.name
    if data.description is not None:
        project.description = data.description
    if data.image_prompt is not None:
        project.image_prompt = data.image_prompt if data.image_prompt else None

    db.commit()
    db.refresh(project)

    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        image_prompt=project.image_prompt,
        created_at=project.created_at,
        updated_at=project.updated_at,
        image_count=len(project.images),
        mesh_count=len(project.meshes),
    )


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> None:
    project = db.get(Project, project_id)

    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found",
        )

    db.delete(project)
    db.commit()
