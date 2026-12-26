import re
import uuid
from functools import lru_cache

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Profile

bearer = HTTPBearer()

JWKS_URL = f"{settings.supabase_url}/auth/v1/.well-known/jwks.json"
ASYMMETRIC = ("RS256", "ES256")
AUDIENCE = "authenticated"


@lru_cache(maxsize=1)
def _jwks_client() -> PyJWKClient:
    """One client for the process, so PyJWKClient's key cache is shared across requests."""
    return PyJWKClient(JWKS_URL, cache_keys=True)


def number_key(number: str | None) -> str:
    """Last 10 digits of a phone number, or "" (same rule as Unveil)."""
    digits = re.sub(r"\D", "", number or "")
    return digits[-10:] if len(digits) >= 10 else ""


def decode_supabase_token(token: str) -> dict:
    """Verify a Supabase access token against the project's JWKS (or the legacy HS256 secret)."""
    try:
        alg = jwt.get_unverified_header(token).get("alg", "")
        if alg in ASYMMETRIC:
            key = _jwks_client().get_signing_key_from_jwt(token).key
        elif alg == "HS256" and settings.supabase_jwt_secret:
            key = settings.supabase_jwt_secret
        else:
            raise HTTPException(401, "Unsupported token algorithm")
        return jwt.decode(token, key, algorithms=[alg], audience=AUDIENCE)
    except jwt.PyJWTError:
        raise HTTPException(401, "Invalid or expired token")


def get_current_profile(credentials: HTTPAuthorizationCredentials = Depends(bearer),
                        db: Session = Depends(get_db)) -> Profile:
    payload = decode_supabase_token(credentials.credentials)
    try:
        sub = uuid.UUID(str(payload["sub"]))
    except (KeyError, ValueError):
        raise HTTPException(401, "Token has no valid subject")
    profile = db.get(Profile, sub)
    if not profile:
        raise HTTPException(403, "No profile for this account")
    return profile


def require(*roles: str):
    def current_profile(profile: Profile = Depends(get_current_profile)) -> Profile:
        if profile.role not in roles:
            raise HTTPException(403, "Not allowed")
        return profile

    return current_profile
