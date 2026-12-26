"""Small tools: the tool list, checking one out to a farmer, and recording its return.

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
On return the rental is billed (rent + damage + late) and the deposit refunded; a damaged tool goes to
the repair queue instead of back to available.
"""
import math
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models_ops import Invoice, Tool, ToolRental
from ..security import require
from .billing import InvoiceOut

router = APIRouter(tags=["tools"], dependencies=[Depends(require("owner", "staff"))])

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
