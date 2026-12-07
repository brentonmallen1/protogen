from __future__ import annotations

import logging
from datetime import datetime, timezone
from functools import lru_cache
from typing import TYPE_CHECKING, Annotated

from fastapi import Depends
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.job import Job, JobStatus, JobType

if TYPE_CHECKING:
    from collections.abc import Callable

logger = logging.getLogger(__name__)


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class JobQueue:
    def __init__(self, db_session_factory: Callable[[], Session]) -> None:
        self._db_factory = db_session_factory

    def enqueue(
        self,
        job_type: JobType,
        entity_type: str,
        entity_id: int,
        priority: int = 0,
        job_metadata: dict | None = None,
    ) -> Job:
        db = self._db_factory()
        try:
            job = Job(
                type=job_type.value,
                status=JobStatus.PENDING.value,
                progress=0,
                entity_type=entity_type,
                entity_id=entity_id,
                job_metadata=job_metadata,
            )
            db.add(job)
            db.commit()
            db.refresh(job)
            logger.info(f"Enqueued job {job.id}: {job_type.value} for {entity_type}:{entity_id}")
            return job
        finally:
            db.close()

    def get_next_pending(self, job_type: JobType | None = None) -> Job | None:
        db = self._db_factory()
        try:
            db.execute(text("BEGIN IMMEDIATE"))

            stmt = (
                select(Job)
                .where(Job.status == JobStatus.PENDING.value)
                .order_by(Job.created_at)
                .limit(1)
            )
            if job_type is not None:
                stmt = stmt.where(Job.type == job_type.value)

            job = db.scalars(stmt).first()

            if job is not None:
                job.status = JobStatus.RUNNING.value
                job.updated_at = utc_now()
                db.commit()
                db.refresh(job)
                logger.info(f"Claimed job {job.id}: {job.type}")

            return job
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def complete(self, job_id: int, result: dict | None = None) -> None:
        db = self._db_factory()
        try:
            job = db.get(Job, job_id)
            if job is None:
                logger.warning(f"Job {job_id} not found for completion")
                return

            job.status = JobStatus.COMPLETED.value
            job.progress = 100
            job.result = result
            job.updated_at = utc_now()
            db.commit()
            logger.info(f"Completed job {job_id}")
        finally:
            db.close()

    def fail(self, job_id: int, error: str) -> None:
        db = self._db_factory()
        try:
            job = db.get(Job, job_id)
            if job is None:
                logger.warning(f"Job {job_id} not found for failure")
                return

            job.status = JobStatus.FAILED.value
            job.result = {"error": error}
            job.updated_at = utc_now()
            db.commit()
            logger.error(f"Failed job {job_id}: {error}")
        finally:
            db.close()

    def update_progress(
        self, job_id: int, progress: int, stage: str | None = None
    ) -> None:
        db = self._db_factory()
        try:
            job = db.get(Job, job_id)
            if job is None:
                return

            job.progress = min(max(progress, 0), 100)
            if stage is not None:
                job.stage = stage
            job.updated_at = utc_now()
            db.commit()
        finally:
            db.close()

    def get_job(self, job_id: int) -> Job | None:
        db = self._db_factory()
        try:
            return db.get(Job, job_id)
        finally:
            db.close()

    def get_jobs_for_entity(
        self, entity_type: str, entity_id: int
    ) -> list[Job]:
        db = self._db_factory()
        try:
            stmt = (
                select(Job)
                .where(Job.entity_type == entity_type)
                .where(Job.entity_id == entity_id)
                .order_by(Job.created_at.desc())
            )
            return list(db.scalars(stmt).all())
        finally:
            db.close()


_job_queue: JobQueue | None = None


def get_job_queue_instance(db_factory: Callable[[], Session]) -> JobQueue:
    global _job_queue
    if _job_queue is None:
        _job_queue = JobQueue(db_factory)
    return _job_queue


def get_job_queue(
    db: Annotated[Session, Depends(get_db)],
) -> JobQueue:
    def session_factory() -> Session:
        return next(get_db())

    return get_job_queue_instance(session_factory)
