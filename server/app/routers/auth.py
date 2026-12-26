from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import User
from ..security import check_password, make_token, number_key

router = APIRouter(prefix="/auth", tags=["auth"])


class Login(BaseModel):
    phone: str
    password: str


@router.post("/login")
def login(body: Login, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.phone == number_key(body.phone)))
    if not user or not check_password(body.password, user.password_hash):
        raise HTTPException(401, "Wrong phone or password")
    return {"token": make_token(user), "role": user.role, "name": user.name}
