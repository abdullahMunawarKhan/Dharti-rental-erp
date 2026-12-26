"""Reference data every screen needs: villages and app settings (rates, charges, thresholds)."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import AppSetting, Profile, Village
from ..security import ANY_USER, require

router = APIRouter(tags=["catalog"])


class VillageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    cluster: str
    bigha_to_acre: Decimal | None


class SettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    key: str
    value_num: Decimal
    description: str | None


class SettingIn(BaseModel):
    value_num: Decimal


@router.get("/villages", response_model=list[VillageOut])
def villages(_: Profile = Depends(require(*ANY_USER)), db: Session = Depends(get_db)):
    return db.scalars(select(Village).order_by(Village.cluster, Village.name)).all()


@router.get("/settings", response_model=list[SettingOut])
def get_settings(_: Profile = Depends(require(*ANY_USER)), db: Session = Depends(get_db)):
    return db.scalars(select(AppSetting).order_by(AppSetting.key)).all()


@router.put("/settings/{key}", response_model=SettingOut)
def put_setting(key: str, body: SettingIn, _: Profile = Depends(require("owner")), db: Session = Depends(get_db)):
    row = db.get(AppSetting, key)
    if not row:
        raise HTTPException(404, "No such setting")
    if body.value_num < 0:
        raise HTTPException(422, "Must not be negative")
    row.value_num = body.value_num
    db.commit()
    return row
