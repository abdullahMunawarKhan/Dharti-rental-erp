from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..db import get_db
from ..models import Farmer, FarmerField, Village
from ..security import number_key, require

router = APIRouter(prefix="/farmers", tags=["farmers"], dependencies=[Depends(require("owner", "staff"))])


class FarmerIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    phone: str
    village_id: int | None = None
    is_group_member: bool = False
    group_name: str | None = None
    preferred_lang: str = Field(default="hi", pattern="^(hi|en)$")


class FieldIn(BaseModel):
    label: str = Field(min_length=1, max_length=80)
    village_id: int | None = None  # defaults to the farmer's village
    area_acres: Decimal | None = Field(default=None, gt=0)
    original_bigha: Decimal | None = Field(default=None, gt=0)  # converted with the village's bigha_to_acre
    crop: str | None = Field(default=None, pattern="^(soybean|wheat|other)$")


class FieldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    label: str
    village_id: int | None
    area_acres: Decimal
    original_bigha: Decimal | None
    crop: str | None


class FarmerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    phone: str
    village_id: int | None
    village_name: str | None = None
    cluster: str | None = None
    is_group_member: bool
    group_name: str | None
    preferred_lang: str
    has_login: bool = False


class FarmerDetail(FarmerOut):
    fields: list[FieldOut] = []


def out(farmer: Farmer, detail: bool = False) -> FarmerOut:
    cls = FarmerDetail if detail else FarmerOut
    o = cls.model_validate(farmer)
    o.village_name = farmer.village.name if farmer.village else None
    o.cluster = farmer.village.cluster if farmer.village else None
    o.has_login = farmer.profile_id is not None
    return o


@router.get("", response_model=list[FarmerOut])
def list_farmers(db: Session = Depends(get_db)):
    return [out(f) for f in db.scalars(select(Farmer).order_by(Farmer.name)).all()]


@router.get("/{farmer_id}", response_model=FarmerDetail)
def get_farmer(farmer_id: int, db: Session = Depends(get_db)):
    farmer = db.scalar(select(Farmer).where(Farmer.id == farmer_id).options(selectinload(Farmer.fields)))
    if not farmer:
        raise HTTPException(404, "No such farmer")
    return out(farmer, detail=True)


@router.post("", response_model=FarmerOut, status_code=201)
def add_farmer(body: FarmerIn, db: Session = Depends(get_db)):
    # farmers.phone is stored as the last 10 digits (farmers_phone_check);
    # profiles.phone stays E.164 (+91...) — see the Signup flow in web/.
    phone = number_key(body.phone)
    if not phone:
        raise HTTPException(422, "Phone needs 10 digits")
    farmer = Farmer(**body.model_dump(exclude={"phone"}), phone=phone)
    db.add(farmer)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Phone already registered, or the village does not exist")
    db.refresh(farmer)
    return out(farmer)


@router.post("/{farmer_id}/fields", response_model=FieldOut, status_code=201)
def add_field(farmer_id: int, body: FieldIn, db: Session = Depends(get_db)):
    farmer = db.get(Farmer, farmer_id)
    if not farmer:
        raise HTTPException(404, "No such farmer")
    village_id = body.village_id or farmer.village_id
    acres = body.area_acres
    if acres is None and body.original_bigha:
        village = db.get(Village, village_id) if village_id else None
        if not village or not village.bigha_to_acre:
            raise HTTPException(422, "Give acres: this village has no bigha size set")
        acres = round(body.original_bigha * village.bigha_to_acre, 2)
    if acres is None:
        raise HTTPException(422, "Give area_acres or original_bigha")
    field = FarmerField(farmer_id=farmer_id, label=body.label, village_id=village_id, area_acres=acres,
                        original_bigha=body.original_bigha, crop=body.crop)
    db.add(field)
    db.commit()
    db.refresh(field)
    return field
