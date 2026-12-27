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
from ..models import Booking, Machine, Profile
from ..models_ops import JobLog
from ..security import require

router = APIRouter(tags=["jobs"], dependencies=[Depends(require("owner", "staff"))])
staff = require("owner", "staff")


def accrue_engine_hours(db: Session, booking: Booking, hours: Decimal | None) -> None:
    """Add a finished job's run hours to the hour meter of every engined machine on the booking.

    The Service Due panel reads `machines.engine_hours`, so this is what makes a tool's usage climb
    as it is worked. Implements (rotavator, seed drill, straw reaper) have `has_engine = false` and are
    skipped; only the tractor/harvester hour meter counts up.
    """
    if not hours or hours <= 0:
        return
    for machine_id in {booking.machine_id, booking.implement_id} - {None}:
        machine = db.get(Machine, machine_id)
        if machine is not None and machine.has_engine:
            machine.engine_hours = (machine.engine_hours or Decimal(0)) + hours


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
    was_finished = job.finished_at is not None
    job.end_hours = body.end_hours
    job.area_acres = body.area_acres
    if body.photo_path is not None:
        job.photo_path = body.photo_path
    job.finished_at = datetime.now(timezone.utc)

    # Finishing the job is what turns the trip's run hours into machine usage for Service Due.
    # Only the first finish accrues, so re-finishing can never count the same hours twice.
    if not was_finished:
        booking = db.get(Booking, job.booking_id)
        if booking is not None:
            accrue_engine_hours(db, booking, job.end_hours - job.start_hours)

    db.commit()
    db.refresh(job)
    return job
