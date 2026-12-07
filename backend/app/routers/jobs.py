from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import User, require_auth
from app.database import get_db
from app.models.job import Job, JobStatus

router = APIRouter(prefix="/api/jobs", tags=["jobs"])


class JobResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    type: str
    status: str
    progress: int
    stage: str | None
    result: dict | None
    entity_type: str | None
    entity_id: int | None
    created_at: datetime
    updated_at: datetime


@router.get("/{job_id}", response_model=JobResponse)
async def get_job(
    job_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )
    return JobResponse.model_validate(job)


@router.post("/{job_id}/cancel", response_model=JobResponse)
async def cancel_job(
    job_id: int,
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
) -> JobResponse:
    job = db.get(Job, job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Job not found",
        )

    if job.status not in [JobStatus.PENDING.value, JobStatus.RUNNING.value]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot cancel job with status: {job.status}",
        )

    job.status = JobStatus.FAILED.value
    job.result = {"error": "Cancelled by user"}
    db.commit()
    db.refresh(job)

    return JobResponse.model_validate(job)


@router.get("", response_model=list[JobResponse])
async def list_jobs(
    db: Annotated[Session, Depends(get_db)],
    _user: Annotated[User, Depends(require_auth)],
    entity_type: Annotated[str | None, Query()] = None,
    entity_id: Annotated[int | None, Query()] = None,
    job_status: Annotated[str | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
) -> list[JobResponse]:
    stmt = select(Job).order_by(Job.created_at.desc()).limit(limit)

    if entity_type is not None:
        stmt = stmt.where(Job.entity_type == entity_type)
    if entity_id is not None:
        stmt = stmt.where(Job.entity_id == entity_id)
    if job_status is not None:
        if job_status not in [s.value for s in JobStatus]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid status: {job_status}",
            )
        stmt = stmt.where(Job.status == job_status)

    jobs = db.scalars(stmt).all()
    return [JobResponse.model_validate(job) for job in jobs]
