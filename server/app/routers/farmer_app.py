"""Farmer self-service API — the web/mobile portal for `role = 'farmer'`.

Reads happen straight from Supabase with the farmer's own RLS rules
(`farmer_fields`, `bookings`, `booking_changes`). These endpoints exist only
for the writes RLS forbids: editing the profile, CRUD on saved addresses,
placing/editing a booking request, and accepting/rejecting a staff proposal.

Everything is scoped to the farmer linked to the caller's profile
(`farmers.profile_id = profiles.id`) — a farmer can never touch another
farmer's rows.
"""
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..ist_time import live_now_ist
from ..models import ACTIVE, Booking, BookingChange, Farmer, FarmerField, Machine, Profile, Village
from ..security import require
from .bookings import NEEDS, BookingOut, mark_busy, out as booking_out

router = APIRouter(prefix="/farmer", tags=["farmer"])

farmer_only = require("farmer")

SERVICES = ("rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool")
MACHINE_SERVICES = ("rotavator", "seed_drill", "harvester", "straw_reaper")
IST = ZoneInfo("Asia/Kolkata")
PAST_BOOKING_MSG = "Booking date/time cannot be in the past"
# keys a staff proposal is allowed to change on the booking when the farmer accepts
PROPOSAL_KEYS = ("preferred_date", "scheduled_start", "scheduled_end", "dispatch_at", "machine_id",
                 "implement_id", "operator_id", "estimated_acres", "estimated_hours",
                 "delivery_eta_mins", "notes")


# --------------------------------------------------------------------- helpers
def mine(user: Profile = Depends(farmer_only), db: Session = Depends(get_db)) -> Farmer:
    """The Farmer row for the logged-in profile, or 404."""
    farmer = db.scalar(select(Farmer).where(Farmer.profile_id == user.id))
    if not farmer:
        raise HTTPException(404, "No farmer record is linked to this account")
    return farmer


def own_booking(db: Session, farmer: Farmer, booking_id: int) -> Booking:
    booking = db.get(Booking, booking_id)
    if not booking or booking.farmer_id != farmer.id:
        raise HTTPException(404, "No such booking")
    return booking


def now_ist() -> datetime:
    """The authoritative "now" — live IST (GMT+05:30) synced from DB, never client/OS clock."""
    return live_now_ist()


def as_ist(value: datetime) -> datetime:
    """Treat a naive datetime as IST wall-clock; keep an aware one as-is."""
    return value if value.tzinfo else value.replace(tzinfo=IST)


def guard_future(preferred_date: date | None, scheduled_start: datetime | None,
                 pickup_due_at: datetime | None) -> None:
    """Reject a booking that is already in the past (server clock is authoritative)."""
    now = now_ist()
    if preferred_date is not None and preferred_date < now.date():
        raise HTTPException(400, PAST_BOOKING_MSG)
    if scheduled_start is not None and as_ist(scheduled_start) < now:
        raise HTTPException(400, PAST_BOOKING_MSG)
    if pickup_due_at is not None and as_ist(pickup_due_at) <= now:
        raise HTTPException(400, PAST_BOOKING_MSG)


def travel_eta(db: Session, farmer: Farmer, field: FarmerField | None) -> int:
    """Travel time to the field, from the settings table (same village / cluster / farther)."""
    def mins(key: str, default: int) -> int:
        try:
            return int(setting(db, key))
        except KeyError:
            return default

    if not field or not field.village_id or not farmer.village_id:
        return mins("travel_same_cluster_mins", 30)
    if field.village_id == farmer.village_id:
        return mins("travel_same_village_mins", 15)
    home = db.get(Village, farmer.village_id)
    dest = db.get(Village, field.village_id)
    if home and dest and home.cluster == dest.cluster:
        return mins("travel_same_cluster_mins", 30)
    return mins("travel_other_cluster_mins", 60)


def apply_proposal(booking: Booking, new: dict) -> None:
    """Copy a staff proposal's proposed values onto the booking (best effort)."""
    for key in PROPOSAL_KEYS:
        if key not in new or new[key] is None:
            continue
        value = new[key]
        if key in ("scheduled_start", "scheduled_end", "dispatch_at"):
            value = datetime.fromisoformat(value) if isinstance(value, str) else value
        elif key == "preferred_date":
            value = date.fromisoformat(value) if isinstance(value, str) else value
        elif key in ("estimated_acres", "estimated_hours"):
            value = Decimal(str(value))  # 2.5 hours must stay 2.5
        elif isinstance(value, (int, float, str)) and key != "notes":
            try:
                value = int(value)
            except (TypeError, ValueError):
                continue
        setattr(booking, key, value)


# ---------------------------------------------------------------------- models
class ProfileIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    preferred_lang: str | None = Field(default=None, pattern="^(hi|en)$")


class FarmerProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    phone: str
    village_id: int | None
    village_name: str | None = None
    preferred_lang: str


class FieldIn(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    village_id: int | None = None
    area_acres: Decimal | None = Field(default=None, gt=0)
    original_bigha: Decimal | None = Field(default=None, gt=0)
    crop: str | None = Field(default=None, pattern="^(soybean|wheat|other)$")
    map_lat: Decimal | None = None
    map_lng: Decimal | None = None


class FieldPatch(BaseModel):
    label: str | None = Field(default=None, min_length=1, max_length=80)
    village_id: int | None = None
    area_acres: Decimal | None = Field(default=None, gt=0)
    original_bigha: Decimal | None = Field(default=None, gt=0)
    crop: str | None = Field(default=None, pattern="^(soybean|wheat|other)$")
    map_lat: Decimal | None = None
    map_lng: Decimal | None = None


class FieldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    farmer_id: int
    label: str
    village_id: int | None
    area_acres: Decimal
    original_bigha: Decimal | None
    crop: str | None
    map_lat: Decimal | None
    map_lng: Decimal | None
    created_at: datetime


class BookingIn(BaseModel):
    service: str
    field_id: int | None = None
    preferred_date: date | None = None
    scheduled_start: datetime | None = None  # requested time slot (IST)
    estimated_acres: Decimal | None = Field(default=None, gt=0)
    # the quantity the farmer asked for, in the service's billing unit (hours for rotavator, acres otherwise)
    billing_quantity: Decimal | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=500)
    source: str = Field(default="app", pattern="^(app|call)$")
    delivery_eta_mins: int | None = Field(default=None, ge=0)
    pickup_due_at: datetime | None = None  # small tools: the requested return date/time
    machine_id: int | None = None          # heavy machine preference (allocation stays with staff)
    tool_id: int | None = None             # small tool preference


class BookingPatch(BaseModel):
    service: str | None = None
    field_id: int | None = None
    preferred_date: date | None = None
    scheduled_start: datetime | None = None
    billing_quantity: Decimal | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=500)
    delivery_eta_mins: int | None = Field(default=None, ge=0)
    pickup_due_at: datetime | None = None
    machine_id: int | None = None
    tool_id: int | None = None


class RejectIn(BaseModel):
    reason: str | None = Field(default=None, max_length=200)


# -------------------------------------------------------------------- profile
def profile_out(farmer: Farmer) -> FarmerProfileOut:
    return FarmerProfileOut(
        id=farmer.id, name=farmer.name, phone=farmer.phone, village_id=farmer.village_id,
        village_name=farmer.village.name if farmer.village else None,
        preferred_lang=farmer.preferred_lang,
    )


@router.get("/profile", response_model=FarmerProfileOut)
def get_profile(farmer: Farmer = Depends(mine)):
    return profile_out(farmer)


@router.patch("/profile", response_model=FarmerProfileOut)
def update_profile(body: ProfileIn, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    data = body.model_dump(exclude_unset=True)
    if data.get("name"):
        farmer.name = data["name"].strip()
        if farmer.profile_id:
            user = db.get(Profile, farmer.profile_id)
            if user:
                user.name = farmer.name  # keep the login name in step
    if data.get("preferred_lang"):
        farmer.preferred_lang = data["preferred_lang"]
    db.commit()
    db.refresh(farmer)
    return profile_out(farmer)


# -------------------------------------------------------------------- fields
def resolve_acres(db: Session, area_acres: Decimal | None, original_bigha: Decimal | None,
                  village_id: int | None) -> Decimal:
    if area_acres is not None:
        return area_acres
    if original_bigha:
        village = db.get(Village, village_id) if village_id else None
        if not village or not village.bigha_to_acre:
            raise HTTPException(422, "Give the area in acres: this village has no bigha size set")
        return round(original_bigha * village.bigha_to_acre, 2)
    raise HTTPException(422, "Give the area in acres or bigha")


@router.get("/fields", response_model=list[FieldOut])
def list_fields(farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    return db.scalars(select(FarmerField).where(FarmerField.farmer_id == farmer.id)
                      .order_by(FarmerField.id)).all()


@router.post("/fields", response_model=FieldOut, status_code=201)
def add_field(body: FieldIn, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    if body.village_id is not None and not db.get(Village, body.village_id):
        raise HTTPException(422, "No such village")
    village_id = body.village_id if body.village_id is not None else farmer.village_id
    field = FarmerField(
        farmer_id=farmer.id, label=body.label.strip(), village_id=village_id,
        area_acres=resolve_acres(db, body.area_acres, body.original_bigha, village_id),
        original_bigha=body.original_bigha, crop=body.crop,
        map_lat=body.map_lat, map_lng=body.map_lng,
    )
    db.add(field)
    db.commit()
    db.refresh(field)
    return field


@router.patch("/fields/{field_id}", response_model=FieldOut)
def update_field(field_id: int, body: FieldPatch, farmer: Farmer = Depends(mine),
                 db: Session = Depends(get_db)):
    field = db.get(FarmerField, field_id)
    if not field or field.farmer_id != farmer.id:
        raise HTTPException(404, "No such address")
    data = body.model_dump(exclude_unset=True)
    if data.get("village_id") is not None and not db.get(Village, data["village_id"]):
        raise HTTPException(422, "No such village")
    if data.get("label"):
        field.label = data["label"].strip()
    if "village_id" in data:
        field.village_id = data["village_id"]
    if "crop" in data:
        field.crop = data["crop"]
    if "map_lat" in data:
        field.map_lat = data["map_lat"]
    if "map_lng" in data:
        field.map_lng = data["map_lng"]
    if "original_bigha" in data:
        field.original_bigha = data["original_bigha"]
    if "area_acres" in data and data["area_acres"] is not None:
        field.area_acres = data["area_acres"]
    elif "original_bigha" in data and data["original_bigha"]:
        field.area_acres = resolve_acres(db, None, data["original_bigha"], field.village_id)
    db.commit()
    db.refresh(field)
    return field


@router.delete("/fields/{field_id}", status_code=204)
def delete_field(field_id: int, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    field = db.get(FarmerField, field_id)
    if not field or field.farmer_id != farmer.id:
        raise HTTPException(404, "No such address")
    if db.scalar(select(Booking.id).where(Booking.field_id == field_id).limit(1)):
        raise HTTPException(409, "This address is used by a booking; cancel those first")
    db.delete(field)
    db.commit()


# -------------------------------------------------------------- free machines
SLOTS = ((6, 10), (10, 14), (14, 18))  # the part of the day a farmer can ask for (IST hours)


class SlotOut(BaseModel):
    start: datetime
    end: datetime
    free: int  # machines (with their implement) not booked in this slot; 0 once the slot has started


@router.get("/availability", response_model=list[SlotOut], dependencies=[Depends(farmer_only)])
def availability(service: str, date: date, db: Session = Depends(get_db)):
    """How many machines are free in each slot of a day. RLS hides other farmers' bookings from the app,
    so the server counts them and returns only the numbers. A guide for the farmer: staff still confirm."""
    if service not in NEEDS:
        raise HTTPException(422, f"service must be one of {', '.join(NEEDS)}")
    kinds = [kind for kind in NEEDS[service] if kind]
    machines = db.execute(select(Machine.id, Machine.type).where(
        Machine.type.in_(kinds), Machine.status != "under_repair")).all()
    day = datetime.combine(date, time.min, IST)
    busy = db.execute(select(Booking.machine_id, Booking.implement_id, Booking.dispatch_at, Booking.scheduled_end)
                      .where(Booking.status.in_(ACTIVE), Booking.dispatch_at < day + timedelta(days=1),
                             Booking.scheduled_end > day)).all()
    slots = []
    for first, last in SLOTS:
        start, end = day + timedelta(hours=first), day + timedelta(hours=last)
        taken = {m for b in busy if b.dispatch_at < end and b.scheduled_end > start
                 for m in (b.machine_id, b.implement_id)}
        free = min(sum(m.type == kind and m.id not in taken for m in machines) for kind in kinds)
        slots.append(SlotOut(start=start, end=end, free=free if start > now_ist() else 0))
    return slots


# ------------------------------------------------------------------ bookings
@router.get("/bookings", response_model=list[BookingOut])
def list_bookings(farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    rows = db.scalars(select(Booking).where(Booking.farmer_id == farmer.id)
                      .order_by(Booking.created_at.desc())).all()
    return [booking_out(b) for b in rows]


def build_details(pickup_due_at: datetime | None, machine_id: int | None, tool_id: int | None) -> dict:
    details: dict = {"requested_by": "farmer"}
    if machine_id is not None:
        details["machine_id"] = machine_id
    if tool_id is not None:
        details["tool_id"] = tool_id
    if pickup_due_at is not None:
        details["self_pickup"] = True
        details["pickup_due_at"] = pickup_due_at.isoformat()
    return details


def check_field(db: Session, farmer: Farmer, field_id: int | None) -> FarmerField | None:
    if field_id is None:
        return None
    field = db.get(FarmerField, field_id)
    if not field or field.farmer_id != farmer.id:
        raise HTTPException(422, "That address does not belong to you")
    return field


@router.post("/bookings", response_model=BookingOut, status_code=201)
def create_booking(body: BookingIn, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    if body.service not in SERVICES:
        raise HTTPException(422, f"service must be one of {', '.join(SERVICES)}")
    guard_future(body.preferred_date, body.scheduled_start, body.pickup_due_at)
    field = check_field(db, farmer, body.field_id)
    booking = Booking(
        farmer_id=farmer.id,
        field_id=field.id if field else None,
        service=body.service,
        source=body.source,
        village_id=(field.village_id if field else None) or farmer.village_id,
        preferred_date=body.preferred_date,
        scheduled_start=body.scheduled_start,
        details=build_details(body.pickup_due_at, body.machine_id, body.tool_id),
        estimated_acres=body.estimated_acres or (field.area_acres if field else None),
        billing_quantity=body.billing_quantity,
        delivery_eta_mins=(body.delivery_eta_mins if body.delivery_eta_mins is not None
                           else travel_eta(db, farmer, field)) if body.service in MACHINE_SERVICES else None,
        status="draft",
        notes=body.notes,
        created_by=farmer.profile_id,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return booking_out(booking)


@router.patch("/bookings/{booking_id}", response_model=BookingOut)
def update_booking(booking_id: int, body: BookingPatch, farmer: Farmer = Depends(mine),
                   db: Session = Depends(get_db)):
    booking = own_booking(db, farmer, booking_id)
    if booking.status != "draft":
        raise HTTPException(409, f"This request is already {booking.status} — it can no longer be edited")
    data = body.model_dump(exclude_unset=True)
    if data.get("service"):
        if data["service"] not in SERVICES:
            raise HTTPException(422, f"service must be one of {', '.join(SERVICES)}")
        booking.service = data["service"]
    # guard against a past request using the values as they will be after this edit
    effective_date = data["preferred_date"] if "preferred_date" in data else booking.preferred_date
    effective_start = data["scheduled_start"] if "scheduled_start" in data else booking.scheduled_start
    if "pickup_due_at" in data:
        effective_due = data["pickup_due_at"]
    else:
        stored_due = (booking.details or {}).get("pickup_due_at")
        effective_due = datetime.fromisoformat(stored_due) if stored_due else None
    guard_future(effective_date, effective_start, effective_due)
    if "field_id" in data:
        field = check_field(db, farmer, data["field_id"])
        booking.field_id = field.id if field else None
        booking.village_id = (field.village_id if field else None) or farmer.village_id
        booking.delivery_eta_mins = travel_eta(db, farmer, field) if booking.service in MACHINE_SERVICES else None
    if "preferred_date" in data:
        booking.preferred_date = data["preferred_date"]
    if "scheduled_start" in data:
        booking.scheduled_start = data["scheduled_start"]
    if "billing_quantity" in data:
        booking.billing_quantity = data["billing_quantity"]
        if data["billing_quantity"] and booking.service in MACHINE_SERVICES and booking.service != "rotavator":
            booking.estimated_acres = data["billing_quantity"]  # billed per acre: keep what staff see in step
    if "notes" in data:
        booking.notes = data["notes"]
    if "delivery_eta_mins" in data and data["delivery_eta_mins"] is not None:
        booking.delivery_eta_mins = data["delivery_eta_mins"]

    details = dict(booking.details or {})
    if "machine_id" in data:
        if data["machine_id"] is None:
            details.pop("machine_id", None)
        else:
            details["machine_id"] = data["machine_id"]
    if "tool_id" in data:
        if data["tool_id"] is None:
            details.pop("tool_id", None)
        else:
            details["tool_id"] = data["tool_id"]
    if "pickup_due_at" in data:
        if data["pickup_due_at"] is None:
            details.pop("pickup_due_at", None)
        else:
            details["self_pickup"] = True
            details["pickup_due_at"] = data["pickup_due_at"].isoformat()
    booking.details = details

    db.commit()
    db.refresh(booking)
    return booking_out(booking)


@router.post("/bookings/{booking_id}/accept", response_model=BookingOut)
def accept_proposal(booking_id: int, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    """Accept a controller-proposed change: apply the proposal and confirm the booking."""
    booking = own_booking(db, farmer, booking_id)
    if booking.status not in ("awaiting_farmer", "draft"):
        raise HTTPException(409, f"This request is already {booking.status}")
    proposal = db.scalar(select(BookingChange).where(
        BookingChange.booking_id == booking.id, BookingChange.kind == "proposed"
    ).order_by(BookingChange.created_at.desc()))
    proposed = (proposal.new or {}) if proposal else {}
    if proposed:
        for machine_id in (proposed.get("machine_id"), proposed.get("implement_id")):
            if machine_id and db.get(Machine, machine_id).status == "under_repair":
                raise HTTPException(409, "That machine is now under repair — please call the controller")
        apply_proposal(booking, proposed)
    booking.status = "confirmed"
    db.add(BookingChange(booking_id=booking.id, kind="farmer_accepted", old=proposed or None,
                         reason="Accepted by the farmer in the app", changed_by=farmer.profile_id))
    try:
        if proposed and booking.operator_id:
            mark_busy(db, booking)  # inside: its queries already send the booking to the database
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That slot was just taken — please call the controller to re-schedule")
    db.refresh(booking)
    return booking_out(booking)


@router.post("/bookings/{booking_id}/reject", response_model=BookingOut)
def reject_proposal(booking_id: int, body: RejectIn | None = None, farmer: Farmer = Depends(mine),
                    db: Session = Depends(get_db)):
    """Decline a controller-proposed change and cancel the request."""
    booking = own_booking(db, farmer, booking_id)
    if booking.status not in ("awaiting_farmer", "draft"):
        raise HTTPException(409, f"This request is already {booking.status}")
    booking.status = "cancelled"
    db.add(BookingChange(booking_id=booking.id, kind="farmer_rejected",
                         reason=(body.reason if body and body.reason else "Rejected by the farmer"),
                         changed_by=farmer.profile_id))
    db.commit()
    db.refresh(booking)
    return booking_out(booking)


@router.post("/bookings/{booking_id}/cancel", response_model=BookingOut)
def cancel_booking(booking_id: int, farmer: Farmer = Depends(mine), db: Session = Depends(get_db)):
    booking = own_booking(db, farmer, booking_id)
    if booking.status in ("done", "billed", "cancelled"):
        raise HTTPException(409, f"This request is already {booking.status}")
    if booking.status == "in_progress":
        raise HTTPException(409, "This job has already started — please call the controller")
    booking.status = "cancelled"
    db.add(BookingChange(booking_id=booking.id, kind="cancelled", reason="Cancelled by the farmer",
                         changed_by=farmer.profile_id))
    db.commit()
    db.refresh(booking)
    return booking_out(booking)
