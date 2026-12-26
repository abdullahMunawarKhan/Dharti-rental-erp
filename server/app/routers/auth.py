import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..models import Profile
from ..security import get_current_profile

router = APIRouter(prefix="/auth", tags=["auth"])


class MeOut(BaseModel):
    id: uuid.UUID
    name: str
    phone: str
    role: str


@router.get("/me", response_model=MeOut)
def me(profile: Profile = Depends(get_current_profile)):
    """Who the caller is, straight from the Supabase token. Logins happen in web/ via Phone OTP."""
    return {"id": profile.id, "name": profile.name, "phone": profile.phone, "role": profile.role}
