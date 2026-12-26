import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import Booking, Machine, Profile
from ..security import require

router = APIRouter(prefix="/bookings", tags=["bookings"], dependencies=[Depends(require("owner", "staff"))])

# service -> (needs a tractor, implement type it needs)
NEEDS = {
    "rotavator": (True, None),
    "seed_drill": (True, "seed_drill"),
    "harvester": (False, "harvester"),
    "straw_reaper": (True, "straw_reaper"),  # assumption: the PS does not say a tractor pulls it
}


class BookingIn(BaseModel):
    farmer_id: int
    service: str
    preferred_date: date | None = None


class ConfirmIn(BaseModel):
    start: AwareDatetime
    hours: float = Field(gt=0, le=14)
    operator_id: uuid.UUID
    tractor_id: int | None = None
    implement_id: int | None = None


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    farmer_id: int | None
    service: str
    status: str
    source: str
    preferred_date: date | None
    details: dict
    tractor_id: int | None
    implement_id: int | None
    operator_id: uuid.UUID | None
    created_at: datetime


@router.get("", response_model=list[BookingOut])
def list_bookings(db: Session = Depends(get_db)):
    return db.scalars(select(Booking).order_by(Booking.created_at)).all()  # oldest request first


@router.post("", response_model=BookingOut, status_code=201)
def add_booking(body: BookingIn, db: Session = Depends(get_db)):
    if body.service not in NEEDS:
        raise HTTPException(422, "Unknown service")
    booking = Booking(**body.model_dump())
    db.add(booking)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(422, "Farmer does not exist")
    db.refresh(booking)
    return booking


def check_machine(db: Session, machine_id: int | None, kind: str | None) -> None:
    if kind is None:
        if machine_id is not None:
            raise HTTPException(422, "This service does not use that machine")
        return
    machine = db.get(Machine, machine_id) if machine_id else None
    if not machine or machine.type != kind:
        raise HTTPException(422, f"Choose a {kind}")


@router.post("/{booking_id}/confirm", response_model=BookingOut)
def confirm(booking_id: int, body: ConfirmIn, db: Session = Depends(get_db)):
    booking = db.get(Booking, booking_id, with_for_update=True)
    if not booking:
        raise HTTPException(404, "No such booking")
    if booking.status != "draft":
        raise HTTPException(409, "Only a draft can be confirmed")
    if not booking.farmer_id or booking.service not in NEEDS:
        raise HTTPException(422, "Set the farmer and service first")
    needs_tractor, implement = NEEDS[booking.service]
    check_machine(db, body.tractor_id, "tractor" if needs_tractor else None)
    check_machine(db, body.implement_id, implement)
    operator = db.get(Profile, body.operator_id)
    if not operator or operator.role != "operator":
        raise HTTPException(422, "Choose an operator")

    travel = timedelta(minutes=settings.travel_minutes)
    booking.slot = Range(body.start - travel, body.start + timedelta(hours=body.hours))
    booking.tractor_id = body.tractor_id
    booking.implement_id = body.implement_id
    booking.operator_id = body.operator_id
    booking.status = "confirmed"
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "That machine or operator is already booked at this time")
    return booking
