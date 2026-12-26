"""Fleet: the machine list and the operators (Abdullah's ops scope).

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
"""
import uuid
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Machine, Operator
from ..security import require

router = APIRouter(tags=["fleet"], dependencies=[Depends(require("owner", "staff"))])


class MachineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    type: str
    has_engine: bool
    engine_hours: Decimal
    next_service_hours: Decimal
    status: str  # available | under_repair
    loan_emi_paise: int
    subsidy_percent: Decimal
    subsidy_status: str | None


class MachineStatusIn(BaseModel):
    status: str = Field(pattern="^(available|under_repair)$")


class OperatorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    phone: str
    status: str  # active | on_leave
    hourly_rate_paise: int
    profile_id: uuid.UUID | None


@router.get("/machines", response_model=list[MachineOut])
def list_machines(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Machine).order_by(Machine.name)
    if status:
        q = q.where(Machine.status == status)
    return db.scalars(q).all()


@router.patch("/machines/{machine_id}/status", response_model=MachineOut)
def set_machine_status(machine_id: int, body: MachineStatusIn, db: Session = Depends(get_db)):
    machine = db.get(Machine, machine_id)
    if not machine:
        raise HTTPException(404, "No such machine")
    machine.status = body.status
    db.commit()
    db.refresh(machine)
    return machine


@router.get("/operators", response_model=list[OperatorOut])
def list_operators(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Operator).order_by(Operator.name)
    if status:
        q = q.where(Operator.status == status)
    return db.scalars(q).all()
