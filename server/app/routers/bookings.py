"""Bookings: the queue (oldest request first), confirming with machine + operator, and the day schedule.

Double booking is refused by PostgreSQL itself (EXCLUDE constraints on the generated `slot`, travel included),
so two staff confirming at the same moment can never both win.
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from ..app_settings import setting
from ..db import get_db
from ..ist_time import live_now_ist, live_today_ist
from ..models import ACTIVE, Booking, BookingChange, Farmer, FarmerField, Machine, Operator, Profile
from ..security import require

router = APIRouter(tags=["bookings"])
staff = require("owner", "staff")
IST = ZoneInfo("Asia/Kolkata")

# service -> (main machine type, implement type or None)
NEEDS = {
    "rotavator": ("tractor", "rotavator"),
    "seed_drill": ("tractor", "seed_drill"),
    "harvester": ("harvester", None),
    "straw_reaper": ("tractor", "straw_reaper"),  # assumption: the problem statement does not say
}
SERVICES = (*NEEDS, "small_tool")
WAITING = ("draft", "awaiting_farmer")  # not confirmed yet


class BookingIn(BaseModel):
    farmer_id: int
    service: str
    field_id: int | None = None
    preferred_date: date | None = None
    estimated_acres: Decimal | None = Field(default=None, gt=0)
    billing_quantity: Decimal | None = Field(default=None, ge=0)
    notes: str | None = None


class ConfirmIn(BaseModel):
    start: AwareDatetime
    hours: Decimal = Field(gt=0, le=14)
    operator_id: int
    machine_id: int
    implement_id: int | None = None


class ProposeIn(ConfirmIn):
    reason: str | None = Field(default=None, max_length=200)  # shown to the farmer


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    farmer_id: int | None
    farmer_name: str | None = None
    field_id: int | None
    call_id: int | None
    service: str
    source: str
    village_id: int | None
    village_name: str | None = None
    preferred_date: date | None
    details: dict
    machine_id: int | None
    implement_id: int | None
    operator_id: int | None
    dispatch_at: datetime | None
    scheduled_start: datetime | None
    scheduled_end: datetime | None
    estimated_acres: Decimal | None
    estimated_hours: Decimal | None
    billing_quantity: Decimal | None
    delivery_eta_mins: int | None
    status: str
    notes: str | None
    created_at: datetime


def out(b: Booking) -> BookingOut:
    o = BookingOut.model_validate(b)
    o.farmer_name = b.farmer.name if b.farmer else None
    o.village_name = b.village.name if b.village else None
    return o


@router.get("/bookings", response_model=list[BookingOut], dependencies=[Depends(staff)])
def list_bookings(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Booking).order_by(Booking.created_at)  # fair order: oldest request first
    if status:
        q = q.where(Booking.status == status)
    return [out(b) for b in db.scalars(q).all()]


@router.post("/bookings", response_model=BookingOut, status_code=201)
def add_booking(body: BookingIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    if body.service not in SERVICES:
        raise HTTPException(422, f"service must be one of {', '.join(SERVICES)}")
    if body.preferred_date is not None and body.preferred_date < live_today_ist():
        raise HTTPException(400, "Booking date/time cannot be in the past")
    farmer = db.get(Farmer, body.farmer_id)
    if not farmer:
        raise HTTPException(422, "Farmer does not exist")
    field = db.get(FarmerField, body.field_id) if body.field_id else None
    if body.field_id and (not field or field.farmer_id != farmer.id):
        raise HTTPException(422, "That field does not belong to this farmer")
    booking = Booking(**body.model_dump(), source="staff", created_by=user.id,
                      village_id=(field.village_id if field else None) or farmer.village_id)
    if field and not body.estimated_acres:
        booking.estimated_acres = field.area_acres
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return out(booking)


def check_machine(db: Session, machine_id: int | None, kind: str | None) -> "Machine | None":
    if kind is None:
        if machine_id is not None:
            raise HTTPException(422, "This service does not use an implement")
        return None
    machine = db.get(Machine, machine_id) if machine_id else None
    if not machine or machine.type != kind:
        raise HTTPException(422, f"Choose a {kind.replace('_', ' ')}")
    if machine.status == "under_repair":
        raise HTTPException(422, f"{machine.name} is under repair")
    return machine


def travel_minutes(db: Session, booking: Booking, machine_id: int, start: datetime) -> int:
    """Travel from the machine's previous job that day (same village / same cluster / other), else from the yard."""
    prev = db.scalar(select(Booking).where(
        Booking.machine_id == machine_id, Booking.id != booking.id, Booking.status.in_((*ACTIVE, "done", "billed")),
        Booking.scheduled_end <= start, Booking.scheduled_end > start - timedelta(hours=12),
    ).order_by(Booking.scheduled_end.desc()).limit(1))
    here = booking.village
    there = prev.village if prev else None
    if here and there and here.id == there.id:
        key = "travel_same_village_mins"
    elif here and there and here.cluster == there.cluster:
        key = "travel_same_cluster_mins"
    else:
        key = "travel_other_cluster_mins"
    return int(setting(db, key))


def plan(db: Session, booking: Booking, body: ConfirmIn) -> dict:
    """Check the machine, implement and operator for this booking; returns the values to put on it."""
    if booking.service == "small_tool":
        raise HTTPException(422, "Small tools are checked out on the Tool rentals screen")
    if not booking.farmer_id:
        raise HTTPException(422, "Set the farmer first")
    machine_kind, implement_kind = NEEDS[booking.service]
    check_machine(db, body.machine_id, machine_kind)
    check_machine(db, body.implement_id, implement_kind)
    operator = db.get(Operator, body.operator_id)
    if not operator or operator.status != "active":
        raise HTTPException(422, "Choose an active operator")
    travel = travel_minutes(db, booking, body.machine_id, body.start)
    return {"dispatch_at": body.start - timedelta(minutes=travel), "scheduled_start": body.start,
            "scheduled_end": body.start + timedelta(hours=float(body.hours)), "estimated_hours": body.hours,
            "delivery_eta_mins": travel, "machine_id": body.machine_id, "implement_id": body.implement_id,
            "operator_id": body.operator_id}


def mark_busy(db: Session, booking: Booking) -> None:
    """A confirmed booking takes its operator and machines (released when the trip is completed)."""
    db.get(Operator, booking.operator_id).status = "on_duty"
    for machine_id in (booking.machine_id, booking.implement_id):
        if machine_id:
            db.get(Machine, machine_id).status = "allocated"


@router.post("/bookings/{booking_id}/confirm", response_model=BookingOut, dependencies=[Depends(staff)])
def confirm(booking_id: int, body: ConfirmIn, db: Session = Depends(get_db)):
    booking = db.get(Booking, booking_id, with_for_update={"of": Booking})
    if not booking:
        raise HTTPException(404, "No such booking")
    if booking.status not in WAITING:  # awaiting_farmer too: the farmer may agree on the phone
        raise HTTPException(409, "Only a draft can be confirmed")
    for key, value in plan(db, booking, body).items():
        setattr(booking, key, value)
    booking.status = "confirmed"
    try:
        mark_busy(db, booking)  # inside: its queries already send the booking to the database
        db.commit()
    except IntegrityError as e:
        db.rollback()
        constraint = getattr(getattr(e.orig, "diag", None), "constraint_name", "") or ""
        if constraint.startswith("no_double"):
            raise HTTPException(409, "That machine or operator is already booked at this time")
        raise HTTPException(422, f"Booking rejected by the database ({constraint or 'constraint'})")
    db.refresh(booking)
    return out(booking)


@router.post("/bookings/{booking_id}/propose", response_model=BookingOut)
def propose(booking_id: int, body: ProposeIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    """Offer the farmer a different day, time or machine. The farmer accepts or rejects in the app
    (farmer_app.py). Nothing is held meanwhile: the double-booking rule is applied when the farmer accepts."""
    booking = db.get(Booking, booking_id, with_for_update={"of": Booking})
    if not booking:
        raise HTTPException(404, "No such booking")
    if booking.status not in WAITING:
        raise HTTPException(409, "Only a request that is not confirmed yet can be changed")
    if body.start <= live_now_ist():
        raise HTTPException(422, "Choose a start time in the future")
    if booking.farmer and not booking.farmer.profile_id:
        raise HTTPException(422, "This farmer has no app login, so call them and confirm the booking instead")
    offer = plan(db, booking, body)
    machines = [m for m in (body.machine_id, body.implement_id) if m]
    if db.scalar(select(Booking.id).where(
            Booking.id != booking.id, Booking.status.in_(ACTIVE),
            Booking.dispatch_at < offer["scheduled_end"], Booking.scheduled_end > offer["dispatch_at"],
            or_(Booking.machine_id.in_(machines), Booking.implement_id.in_(machines),
                Booking.operator_id == body.operator_id)).limit(1)):
        raise HTTPException(409, "That machine or operator is already booked at this time")
    asked = {"preferred_date": booking.preferred_date, "scheduled_start": booking.scheduled_start}
    offer["preferred_date"] = body.start.astimezone(IST).date()
    db.add(BookingChange(booking_id=booking.id, kind="proposed", old=jsonable_encoder(asked),
                         new=jsonable_encoder(offer), reason=body.reason or None, changed_by=user.id))
    booking.status = "awaiting_farmer"
    db.commit()
    db.refresh(booking)
    return out(booking)


class ScheduleItem(BookingOut):
    machine_name: str | None = None
    implement_name: str | None = None
    operator_name: str | None = None


@router.get("/schedule", response_model=list[ScheduleItem], dependencies=[Depends(staff)])
def schedule(date: date, db: Session = Depends(get_db)):
    """Everything holding a machine on that day (India time), travel included, earliest first."""
    day_start = datetime.combine(date, time.min, IST)
    day_end = day_start + timedelta(days=1)
    implement = aliased(Machine)
    rows = db.execute(
        select(Booking, Machine.name, implement.name, Operator.name)
        .outerjoin(Machine, Machine.id == Booking.machine_id)
        .outerjoin(implement, implement.id == Booking.implement_id)
        .outerjoin(Operator, Operator.id == Booking.operator_id)
        .where(Booking.status.in_((*ACTIVE, "done", "billed")),
               Booking.dispatch_at < day_end, Booking.scheduled_end > day_start)
        .order_by(Booking.dispatch_at)
    ).all()
    items = []
    for b, machine_name, implement_name, operator_name in rows:
        item = ScheduleItem(**out(b).model_dump(), machine_name=machine_name, implement_name=implement_name,
                            operator_name=operator_name)
        items.append(item)
    return items
