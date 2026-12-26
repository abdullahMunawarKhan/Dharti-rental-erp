"""Login is Supabase Auth. The apps sign in with supabase-js (<phone>@dharti.app + password) and send the access
token to every API call. POST /auth/login does the same sign-in for Swagger, tests and simple clients."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Farmer, Profile, Village
from ..security import ANY_USER, number_key, require, same_phone
from .. import supabase_admin

router = APIRouter(prefix="/auth", tags=["auth"])


class Login(BaseModel):
    phone: str
    password: str


class FarmerSignup(BaseModel):
    phone: str
    pin: str = Field(pattern=r"^\d{6}$", description="6-digit PIN (Supabase needs at least 6 characters)")
    name: str | None = Field(default=None, max_length=80, description="Needed if we don't know this farmer yet")
    village_id: int | None = None


def _session(tokens: dict, user: Profile) -> dict:
    return {"token": tokens["access_token"], "refresh_token": tokens.get("refresh_token"),
            "role": user.role, "name": user.name}


@router.post("/login")
def login(body: Login, db: Session = Depends(get_db)):
    phone = number_key(body.phone)
    tokens = supabase_admin.password_login(phone, body.password)
    user = db.scalar(select(Profile).where(Profile.phone == phone))
    if not user:
        raise HTTPException(403, "This account has no profile")
    return _session(tokens, user)


@router.get("/me")
def me(user: Profile = Depends(require(*ANY_USER)), db: Session = Depends(get_db)):
    farmer = db.scalar(select(Farmer).where(Farmer.profile_id == user.id)) if user.role == "farmer" else None
    return {"id": str(user.id), "name": user.name, "phone": user.phone, "role": user.role,
            "farmer_id": farmer.id if farmer else None}


@router.post("/farmer-signup", status_code=201)
def farmer_signup(body: FarmerSignup, db: Session = Depends(get_db)):
    """Mobile app sign-up: phone + 6-digit PIN. Links to the farmer row we already have for this phone
    (e.g. from a phone call), or creates one. DEMO ONLY: there is no OTP, so anyone could claim a number."""
    phone = number_key(body.phone)
    if not phone:
        raise HTTPException(422, "Phone needs 10 digits")
    if db.scalar(select(Profile).where(Profile.phone == phone)):
        raise HTTPException(409, "This phone already has an account")
    farmer = db.scalar(select(Farmer).where(same_phone(Farmer.phone, phone)).limit(1))
    if farmer and farmer.profile_id:
        raise HTTPException(409, "This farmer already has an account")
    if not farmer and not body.name:
        raise HTTPException(422, "Tell us your name")
    if body.village_id and not db.get(Village, body.village_id):
        raise HTTPException(422, "No such village")

    name = farmer.name if farmer else body.name.strip()
    user_id = supabase_admin.create_user(phone, body.pin, name)
    try:
        user = Profile(id=user_id, name=name, phone=phone, role="farmer")
        db.add(user)
        db.flush()
        if not farmer:
            farmer = Farmer(name=name, phone=phone, village_id=body.village_id)
            db.add(farmer)
        farmer.profile_id = user_id
        db.commit()
    except Exception:
        db.rollback()
        supabase_admin.delete_user(user_id)  # don't leave a login without a profile
        raise
    return {**_session(supabase_admin.password_login(phone, body.pin), user), "farmer_id": farmer.id}
