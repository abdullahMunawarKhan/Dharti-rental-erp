"""Small tools: the tool list, checking one out to a farmer, and recording its return.

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
On return the rental is billed (rent + damage + late) and the deposit refunded; a damaged tool goes to
the repair queue instead of back to available.
"""
import math
from datetime import date, datetime, timezone
from decimal import Decimal
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..ist_time import live_today_ist
from ..models_ops import Invoice, SmallTool, SmallToolRental, Tool, ToolRental
from ..security import require
from .billing import InvoiceOut

router = APIRouter(tags=["tools"], dependencies=[Depends(require("owner", "staff"))])

IST = ZoneInfo("Asia/Kolkata")
DEPOSIT_PAISE = 100000  # small-tool deposit is a flat, non-negotiable Rs 1,000

DEFAULT_DAILY_PAISE = Decimal(30000)  # Rs 300 / day when app_settings has no small_tool_daily_rate_paise
DAMAGE_WORDS = ("damaged", "broken", "repair")


class ToolOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    kind: str  # sprayer | pump
    condition: str
    status: str  # available | rented | repair
    created_at: datetime


class RentalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    tool_id: int
    farmer_id: int
    booking_id: int | None
    deposit_paise: int
    out_at: datetime
    due_at: datetime
    returned_at: datetime | None
    damage_paise: int
    late_charge_paise: int
    refund_paise: int
    condition_out: str | None
    condition_in: str | None
    note: str | None


class RentIn(BaseModel):
    tool_id: int
    farmer_id: int
    booking_id: int | None = None
    deposit_paise: int = Field(default=100000, ge=0)
    due_at: AwareDatetime
    condition_out: str | None = None
    note: str | None = None


class ReturnIn(BaseModel):
    damage_paise: int = Field(default=0, ge=0)
    late_charge_paise: int | None = Field(default=None, ge=0)  # omit to auto-compute from due_at
    condition_in: str | None = None
    note: str | None = None


class ReturnResult(BaseModel):
    rental: RentalOut
    invoice: InvoiceOut
    tool_status: str
    shortfall_paise: int


class SmallToolOut(BaseModel):
    """One register row: the tool plus, when rented, its booking id and holder details."""
    model_config = ConfigDict(from_attributes=True)
    id: int
    code: str
    name: str
    kind: str  # sprayer | pump
    status: str  # available | rented
    booking_code: str | None
    farmer_id: int | None
    farmer_name: str | None
    mobile_no: str | None
    rented_on: date | None
    return_due: date | None
    deposit_paise: int
    deposit_submitted: bool
    extra_days: int
    note: str | None


class SmallToolIn(BaseModel):
    """Create a new physical small tool in the register."""
    name: str = Field(min_length=1, max_length=120)
    kind: str = Field(pattern="^(sprayer|pump)$")
    code: str | None = Field(default=None, max_length=40)


class AllocateIn(BaseModel):
    """Staff hand out a tool to a farmer. No farmer signup: name + mobile are free text.
    The deposit is fixed at Rs 1,000 and cannot be changed."""
    farmer_id: int | None = None
    farmer_name: str = Field(min_length=1, max_length=120)
    mobile_no: str = Field(pattern=r"^\d{10}$")
    rented_on: date
    return_due: date
    deposit_submitted: bool = True
    note: str | None = None


class SmallReturnIn(BaseModel):
    """Handing a rented tool back. `extra_days` covers a longer-than-planned keep (or a forgotten
    extension); `returned_on` defaults to today in IST."""
    extra_days: int = Field(default=0, ge=0)
    returned_on: date | None = None
    note: str | None = None


class ExtraDaysIn(BaseModel):
    extra_days: int = Field(ge=0)


class SmallToolRentalOut(BaseModel):
    """One completed rental — a permanent bill line in the rent history."""
    model_config = ConfigDict(from_attributes=True)
    id: int
    booking_code: str  # renting id, e.g. "ST-20261227-3F9A"
    tool_id: int | None
    tool_code: str
    tool_name: str
    farmer_id: int | None
    farmer_name: str
    mobile_no: str | None
    rented_on: date
    return_due: date | None
    returned_on: date
    billed_days: int
    extra_days: int
    daily_rate_paise: int
    bill_paise: int
    deposit_paise: int
    deposit_submitted: bool
    note: str | None
    created_at: datetime


class SmallReturnResult(BaseModel):
    rental: SmallToolRentalOut
    tool: SmallToolOut


class SmallRateOut(BaseModel):
    daily_rate_paise: int
    deposit_paise: int


def setting_or(db: Session, key: str, default: Decimal) -> Decimal:
    try:
        return setting(db, key)
    except KeyError:
        return default


@router.get("/tools", response_model=list[ToolOut])
def list_tools(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Tool).order_by(Tool.name)
    if status:
        q = q.where(Tool.status == status)
    return db.scalars(q).all()


@router.post("/tools/rentals", response_model=RentalOut, status_code=201)
def rent_tool(body: RentIn, db: Session = Depends(get_db)):
    tool = db.get(Tool, body.tool_id)
    if not tool:
        raise HTTPException(404, "No such tool")
    if tool.status != "available":
        raise HTTPException(409, f"{tool.name} is not available ({tool.status})")
    rental = ToolRental(**body.model_dump())
    tool.status = "rented"
    db.add(rental)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"{tool.name} is already out with a farmer")
    db.refresh(rental)
    return rental


def rental_description(name: str, days: int, daily: Decimal, late: int, late_days: int | None,
                       damage: int, shortfall: int) -> str:
    parts = [f"{name}: {days} day(s) @ Rs{daily / 100}"]
    if late:
        suffix = f" ({late_days} late day(s))" if late_days is not None else ""
        parts.append(f"late {late} paise{suffix}")
    if damage:
        parts.append(f"damage {damage} paise")
    if shortfall:
        parts.append(f"deposit shortfall {shortfall} paise")
    return "; ".join(parts)


@router.patch("/tools/rentals/{rental_id}/return", response_model=ReturnResult)
def return_tool(rental_id: int, body: ReturnIn, db: Session = Depends(get_db)):
    rental = db.get(ToolRental, rental_id)
    if not rental:
        raise HTTPException(404, "No such rental")
    if rental.returned_at is not None:
        raise HTTPException(409, "This rental has already been returned")
    tool = db.get(Tool, rental.tool_id)
    if not tool:
        raise HTTPException(404, "No such tool")

    now = datetime.now(timezone.utc)
    if body.late_charge_paise is not None:
        late, late_days = body.late_charge_paise, None
    else:
        late_days = max(0, math.ceil((now - rental.due_at).total_seconds() / 86400))
        late = int(late_days * setting_or(db, "late_charge_per_day_paise", Decimal(0)))
    days = max(1, math.ceil((now - rental.out_at).total_seconds() / 86400))
    daily = setting_or(db, "small_tool_daily_rate_paise", DEFAULT_DAILY_PAISE)
    fee = int(days * daily)
    gross = fee + body.damage_paise + late
    shortfall = max(0, gross - rental.deposit_paise)

    rental.returned_at = now
    rental.damage_paise = body.damage_paise
    rental.late_charge_paise = late
    if body.condition_in is not None:
        rental.condition_in = body.condition_in
    if body.note is not None:
        rental.note = body.note
    rental.refund_paise = max(0, rental.deposit_paise - body.damage_paise - late)

    damaged = body.damage_paise > 0 or any(w in (body.condition_in or "").lower() for w in DAMAGE_WORDS)
    tool.status = "repair" if damaged else "available"

    invoice = Invoice(farmer_id=rental.farmer_id, tool_rental_id=rental.id, gross_paise=gross,
                      discount_paise=0, amount_paise=gross,
                      description=rental_description(tool.name, days, daily, late, late_days,
                                                     body.damage_paise, shortfall))
    db.add(invoice)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "This rental has already been billed")
    db.refresh(rental)
    db.refresh(invoice)
    return ReturnResult(rental=rental, invoice=invoice, tool_status=tool.status, shortfall_paise=shortfall)


# --- small tools register: staff allocate by hand, no farmer signup ---------

def next_booking_code() -> str:
    """A short, unique booking id, e.g. ST-20261227-3F9A."""
    return f"ST-{datetime.now(timezone.utc):%Y%m%d}-{uuid4().hex[:4].upper()}"


def next_small_tool_code(db: Session, kind: str) -> str:
    """Generate the next sequential code for a small tool kind (e.g. ST-SP-03, ST-PU-03)."""
    prefix = "ST-SP-" if kind == "sprayer" else "ST-PU-"
    existing = db.scalars(select(SmallTool.code).where(SmallTool.code.like(f"{prefix}%"))).all()
    max_num = 0
    for code in existing:
        suffix = code[len(prefix):]
        if suffix.isdigit():
            max_num = max(max_num, int(suffix))
    return f"{prefix}{max_num + 1:02d}"


@router.get("/tools/small", response_model=list[SmallToolOut])
def list_small_tools(status: str | None = None, db: Session = Depends(get_db)):
    q = select(SmallTool).order_by(SmallTool.code)
    if status:
        q = q.where(SmallTool.status == status)
    return db.scalars(q).all()


@router.post("/tools/small", response_model=SmallToolOut, status_code=201)
def add_small_tool(body: SmallToolIn, db: Session = Depends(get_db)):
    """Add a new small tool to the register as available."""
    name = body.name.strip()
    if not name:
        raise HTTPException(422, "Enter the tool name")
    raw_code = (body.code or "").strip().upper()
    code = raw_code if raw_code else next_small_tool_code(db, body.kind)
    if db.scalar(select(SmallTool.id).where(SmallTool.code == code)):
        raise HTTPException(409, f"A small tool with code '{code}' already exists")
    tool = SmallTool(
        code=code,
        name=name,
        kind=body.kind,
        status="available",
        deposit_paise=DEPOSIT_PAISE,
    )
    db.add(tool)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"Could not add tool '{code}' — code may already exist")
    db.refresh(tool)
    return tool


@router.delete("/tools/small/{tool_id}", status_code=204)
def delete_small_tool(tool_id: int, db: Session = Depends(get_db)):
    """Delete an unallocated small tool with no rental history (enforced by DB trigger & FK)."""
    tool = db.get(SmallTool, tool_id)
    if not tool:
        raise HTTPException(404, "No such small tool")
    if tool.status == "rented" or tool.booking_code or tool.farmer_name:
        raise HTTPException(409, f"{tool.name} is currently allocated to a farmer. Return it before deleting.")
    if db.scalar(select(SmallToolRental.id).where(SmallToolRental.tool_id == tool.id).limit(1)):
        raise HTTPException(409, f"{tool.name} has rental history and cannot be deleted.")
    db.delete(tool)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, f"{tool.name} is allocated or referenced in rental history and cannot be deleted.")


@router.get("/tools/small/rate", response_model=SmallRateOut)
def small_tool_rate(db: Session = Depends(get_db)):
    """The live daily rate (Rs 300 / day by default) and the flat deposit, for the return bill."""
    return SmallRateOut(
        daily_rate_paise=int(setting_or(db, "small_tool_daily_rate_paise", DEFAULT_DAILY_PAISE)),
        deposit_paise=DEPOSIT_PAISE,
    )


@router.get("/tools/small/rentals", response_model=list[SmallToolRentalOut])
def list_small_tool_rentals(tool_id: int | None = None, booking_code: str | None = None,
                            db: Session = Depends(get_db)):
    """Rent history: every completed small-tool rental, newest first — the earnings ledger."""
    q = select(SmallToolRental).order_by(SmallToolRental.created_at.desc())
    if tool_id is not None:
        q = q.where(SmallToolRental.tool_id == tool_id)
    if booking_code:
        q = q.where(SmallToolRental.booking_code == booking_code)
    return db.scalars(q).all()


@router.post("/tools/small/{tool_id}/allocate", response_model=SmallToolOut)
def allocate_small_tool(tool_id: int, body: AllocateIn, db: Session = Depends(get_db)):
    tool = db.get(SmallTool, tool_id)
    if not tool:
        raise HTTPException(404, "No such small tool")
    if tool.status != "available":
        raise HTTPException(409, f"{tool.name} is already out with a farmer")
    if body.rented_on < live_today_ist():
        raise HTTPException(422, "Date of rental cannot be before today")
    if body.return_due < body.rented_on:
        raise HTTPException(422, "Return date cannot be before the rental date")

    tool.status = "rented"  # auto-updates the moment staff allocate it
    tool.booking_code = next_booking_code()
    tool.farmer_id = body.farmer_id
    tool.farmer_name = body.farmer_name
    tool.mobile_no = body.mobile_no
    tool.rented_on = body.rented_on
    tool.return_due = body.return_due
    tool.deposit_paise = DEPOSIT_PAISE  # fixed Rs 1,000 — not changeable
    tool.deposit_submitted = body.deposit_submitted
    tool.extra_days = 0
    tool.note = body.note
    tool.updated_at = datetime.now(timezone.utc)
    db.add(tool)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Could not allocate this tool — please try again")
    db.refresh(tool)
    return tool


@router.patch("/tools/small/{tool_id}/extra-days", response_model=SmallToolOut)
def set_small_tool_extra_days(tool_id: int, body: ExtraDaysIn, db: Session = Depends(get_db)):
    tool = db.get(SmallTool, tool_id)
    if not tool:
        raise HTTPException(404, "No such small tool")
    tool.extra_days = body.extra_days
    tool.updated_at = datetime.now(timezone.utc)
    db.add(tool)
    db.commit()
    db.refresh(tool)
    return tool


@router.patch("/tools/small/{tool_id}/return", response_model=SmallReturnResult)
def return_small_tool(tool_id: int, body: SmallReturnIn, db: Session = Depends(get_db)):
    tool = db.get(SmallTool, tool_id)
    if not tool:
        raise HTTPException(404, "No such small tool")
    if tool.status != "rented":
        raise HTTPException(409, "This tool is not out on rent")

    returned_on = body.returned_on or live_today_ist()
    if tool.rented_on and returned_on < tool.rented_on:
        raise HTTPException(422, "Return date cannot be before the rental date")

    # Bill = (planned days + extra days) x daily rate. Planned days come from the register
    # (return_due - rented_on) and are always at least 1 (a same-day rental is one day).
    planned_days = max(1, (tool.return_due - tool.rented_on).days) if (tool.rented_on and tool.return_due) else 1
    billed_days = planned_days + body.extra_days
    daily = int(setting_or(db, "small_tool_daily_rate_paise", DEFAULT_DAILY_PAISE))
    bill_paise = billed_days * daily

    rental = SmallToolRental(
        booking_code=tool.booking_code or next_booking_code(),
        tool_id=tool.id,
        tool_code=tool.code,
        tool_name=tool.name,
        farmer_id=tool.farmer_id,
        farmer_name=tool.farmer_name or "—",
        mobile_no=tool.mobile_no,
        rented_on=tool.rented_on or returned_on,
        return_due=tool.return_due,
        returned_on=returned_on,
        billed_days=billed_days,
        extra_days=body.extra_days,
        daily_rate_paise=daily,
        bill_paise=bill_paise,
        deposit_paise=tool.deposit_paise,
        deposit_submitted=tool.deposit_submitted,
        note=body.note,
    )
    db.add(rental)

    # The register row is cleared — the tool is back on the shelf.
    tool.status = "available"
    tool.booking_code = None
    tool.farmer_id = None
    tool.farmer_name = None
    tool.mobile_no = None
    tool.rented_on = None
    tool.return_due = None
    tool.deposit_submitted = False
    tool.extra_days = 0
    tool.note = body.note
    tool.updated_at = datetime.now(timezone.utc)
    db.add(tool)
    db.commit()
    db.refresh(rental)
    db.refresh(tool)
    return SmallReturnResult(rental=rental, tool=tool)
