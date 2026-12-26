"""Login checks. Users log in with Supabase Auth; every API call carries the Supabase access token.

The token is verified with the project's public signing keys (JWKS), then the user's role is read from
`profiles`. Routes use require("owner", "staff") and get the logged-in Profile back.
"""
import re
import uuid

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import func
from sqlalchemy.orm import Session

from .config import settings
from .db import get_db
from .models import Profile

bearer = HTTPBearer()
_jwks = jwt.PyJWKClient(f"{settings.supabase_url}/auth/v1/.well-known/jwks.json", cache_jwk_set=True, lifespan=3600)


def number_key(number: str | None) -> str:
    """Last 10 digits of a phone number, or "" (same rule as Unveil)."""
    digits = re.sub(r"\D", "", number or "")
    return digits[-10:] if len(digits) >= 10 else ""


def same_phone(column, key: str):
    """SQL condition: the stored number's last 10 digits equal `key`, so '9561857265' and
    '+919561857265' both match (rows created by phone-OTP sign-up store the +91 form)."""
    return func.right(func.regexp_replace(column, r"\D", "", "g"), 10) == key


def login_email(phone: str) -> str:
    return f"{phone}@{settings.login_domain}"


def user_id_from_token(token: str) -> uuid.UUID:
    key = _jwks.get_signing_key_from_jwt(token).key
    # leeway: small clock differences between this machine and Supabase must not reject a fresh token
    claims = jwt.decode(token, key, algorithms=["ES256", "RS256"], audience="authenticated", leeway=60)
    return uuid.UUID(claims["sub"])


def require(*roles: str):
    def current_user(cred: HTTPAuthorizationCredentials = Depends(bearer), db: Session = Depends(get_db)) -> Profile:
        try:
            uid = user_id_from_token(cred.credentials)
        except (jwt.PyJWTError, KeyError, ValueError):
            raise HTTPException(401, "Invalid or expired token")
        user = db.get(Profile, uid)
        if not user or user.role not in roles:
            raise HTTPException(403, "Not allowed")
        return user

    return current_user


ANY_USER = ("owner", "staff", "operator", "farmer")
