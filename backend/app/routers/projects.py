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


class ImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    file_path: str
    mask_path: str | None
    prompt: str | None
    is_selected: bool
    created_at: datetime


class MeshResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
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
        created_at=project.created_at,
        updated_at=project.updated_at,
        image_count=0,
        mesh_count=0,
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
        .options(selectinload(Project.images), selectinload(Project.meshes))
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
        created_at=project.created_at,
        updated_at=project.updated_at,
        image_count=len(project.images),
        mesh_count=len(project.meshes),
        images=[ImageResponse.model_validate(img) for img in project.images],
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

    db.commit()
    db.refresh(project)

    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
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
