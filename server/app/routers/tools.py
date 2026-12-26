"""Small tools: the tool list, checking one out to a farmer, and recording its return.

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
"""
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models_ops import Tool, ToolRental
from ..security import require

router = APIRouter(tags=["tools"], dependencies=[Depends(require("owner", "staff"))])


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
    late_charge_paise: int = Field(default=0, ge=0)
    condition_in: str | None = None
    note: str | None = None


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


@router.patch("/tools/rentals/{rental_id}/return", response_model=RentalOut)
def return_tool(rental_id: int, body: ReturnIn, db: Session = Depends(get_db)):
    rental = db.get(ToolRental, rental_id)
    if not rental:
        raise HTTPException(404, "No such rental")
    rental.returned_at = datetime.now(timezone.utc)
    rental.damage_paise = body.damage_paise
    rental.late_charge_paise = body.late_charge_paise
    if body.condition_in is not None:
        rental.condition_in = body.condition_in
    if body.note is not None:
        rental.note = body.note
    rental.refund_paise = max(0, rental.deposit_paise - body.damage_paise - body.late_charge_paise)
    tool = db.get(Tool, rental.tool_id)
    if tool:
        tool.status = "available"
    db.commit()
    db.refresh(rental)
    return rental
