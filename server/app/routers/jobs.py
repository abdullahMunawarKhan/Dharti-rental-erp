"""Job logs: staff start a job for a booking and later finish it (hours, acres, photo).

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
"""
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Profile
from ..models_ops import JobLog
from ..security import require

router = APIRouter(tags=["jobs"], dependencies=[Depends(require("owner", "staff"))])
staff = require("owner", "staff")


class JobLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    booking_id: int
    operator_id: int
    start_hours: Decimal
    end_hours: Decimal | None
    area_acres: Decimal | None
    photo_path: str | None
    logged_by: uuid.UUID | None
    started_at: datetime
    finished_at: datetime | None
    farmer_confirmed_at: datetime | None


class StartIn(BaseModel):
    booking_id: int
    operator_id: int
    start_hours: Decimal = Field(ge=0)
    logged_by: uuid.UUID | None = None


class FinishIn(BaseModel):
    end_hours: Decimal = Field(ge=0)
    area_acres: Decimal | None = Field(default=None, ge=0)
    photo_path: str | None = None


@router.get("/jobs", response_model=list[JobLogOut])
def list_jobs(booking_id: int | None = None, operator_id: int | None = None, db: Session = Depends(get_db)):
    q = select(JobLog).order_by(JobLog.started_at.desc())
    if booking_id:
        q = q.where(JobLog.booking_id == booking_id)
    if operator_id:
        q = q.where(JobLog.operator_id == operator_id)
    return db.scalars(q).all()


@router.post("/jobs/start", response_model=JobLogOut, status_code=201)
def start_job(body: StartIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    if db.scalar(select(JobLog).where(JobLog.booking_id == body.booking_id)):
        raise HTTPException(409, "A job log already exists for this booking")
    job = JobLog(**body.model_dump(exclude={"logged_by"}), logged_by=body.logged_by or user.id)
    db.add(job)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A job log already exists for this booking")
    db.refresh(job)
    return job


@router.patch("/jobs/{job_id}/finish", response_model=JobLogOut)
def finish_job(job_id: int, body: FinishIn, db: Session = Depends(get_db)):
    job = db.get(JobLog, job_id)
    if not job:
        raise HTTPException(404, "No such job log")
    job.end_hours = body.end_hours
    job.area_acres = body.area_acres
    if body.photo_path is not None:
        job.photo_path = body.photo_path
    job.finished_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(job)
    return job
