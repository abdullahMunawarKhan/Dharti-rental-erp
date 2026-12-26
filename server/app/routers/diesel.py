"""Diesel: staff log fuel per machine, priced from app_settings.

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
"""
import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import Booking, Machine, Profile
from ..models_ops import DieselLog
from ..security import require

router = APIRouter(tags=["diesel"], dependencies=[Depends(require("owner", "staff"))])
staff = require("owner", "staff")
PRICE_KEY = "diesel_price_per_litre_paise"


class DieselLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    machine_id: int
    booking_id: int | None
    litres: Decimal
    logged_by: uuid.UUID | None
    logged_at: datetime


class DieselIn(BaseModel):
    machine_id: int
    litres: Decimal = Field(gt=0)
    booking_id: int | None = None


class DieselResult(BaseModel):
    log: DieselLogOut
    cost_paise: int
    price_per_litre_paise: int


def price_per_litre(db: Session) -> Decimal:
    try:
        return setting(db, PRICE_KEY)
    except KeyError:
        raise HTTPException(404, f"{PRICE_KEY} is not set in app_settings")


@router.get("/diesel", response_model=list[DieselLogOut])
def list_diesel(machine_id: int | None = None, booking_id: int | None = None, db: Session = Depends(get_db)):
    q = select(DieselLog).order_by(DieselLog.logged_at.desc())
    if machine_id:
        q = q.where(DieselLog.machine_id == machine_id)
    if booking_id:
        q = q.where(DieselLog.booking_id == booking_id)
    return db.scalars(q).all()


@router.post("/diesel", response_model=DieselResult, status_code=201)
def add_diesel(body: DieselIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    if not db.get(Machine, body.machine_id):
        raise HTTPException(404, "No such machine")
    if body.booking_id is not None and not db.get(Booking, body.booking_id):
        raise HTTPException(404, "No such booking")
    price = price_per_litre(db)
    log = DieselLog(machine_id=body.machine_id, booking_id=body.booking_id, litres=body.litres,
                    logged_by=user.id)
    db.add(log)
    db.commit()
    db.refresh(log)
    return DieselResult(log=DieselLogOut.model_validate(log),
                        cost_paise=int(round(body.litres * price)),
                        price_per_litre_paise=int(price))
