from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Farmer
from ..security import number_key, require

router = APIRouter(prefix="/farmers", tags=["farmers"], dependencies=[Depends(require("owner", "staff"))])


class FarmerIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str
    village_id: int | None = None


class FarmerOut(FarmerIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


@router.get("", response_model=list[FarmerOut])
def list_farmers(db: Session = Depends(get_db)):
    return db.scalars(select(Farmer).order_by(Farmer.name)).all()


@router.post("", response_model=FarmerOut, status_code=201)
def add_farmer(body: FarmerIn, db: Session = Depends(get_db)):
    # farmers.phone is stored as the last 10 digits (farmers_phone_check);
    # profiles.phone stays E.164 (+91...) — see the Signup flow in web/.
    phone = number_key(body.phone)
    if not phone:
        raise HTTPException(422, "Phone needs 10 digits")
    farmer = Farmer(name=body.name, phone=phone, village_id=body.village_id)
    db.add(farmer)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Phone already registered, or the village does not exist")
    return farmer
