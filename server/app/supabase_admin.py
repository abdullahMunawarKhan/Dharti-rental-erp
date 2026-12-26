"""Calls to Supabase Auth that need the secret key. Server only: never expose the secret key to the apps."""
import uuid

import httpx
from fastapi import HTTPException

from .config import settings
from .security import login_email

_headers = {"apikey": settings.supabase_secret_key, "Authorization": f"Bearer {settings.supabase_secret_key}"}


def create_user(phone: str, password: str, name: str) -> uuid.UUID:
    """Create a confirmed email+password user for this phone (no SMS needed)."""
    r = httpx.post(f"{settings.supabase_url}/auth/v1/admin/users", headers=_headers, timeout=20, json={
        "email": login_email(phone), "password": password, "email_confirm": True, "user_metadata": {"name": name}})
    if r.status_code == 422 and "exists" in r.text:
        raise HTTPException(409, "This phone already has an account")
    if r.status_code >= 400:
        raise HTTPException(502, f"Could not create the account ({r.status_code})")
    return uuid.UUID(r.json()["id"])


def delete_user(user_id: uuid.UUID) -> None:
    httpx.delete(f"{settings.supabase_url}/auth/v1/admin/users/{user_id}", headers=_headers, timeout=20)


def password_login(phone: str, password: str) -> dict:
    """Same login the apps do with supabase-js. Used by POST /auth/login (Swagger, tests, simple clients)."""
    r = httpx.post(f"{settings.supabase_url}/auth/v1/token?grant_type=password", timeout=20,
                   headers={"apikey": settings.supabase_secret_key},
                   json={"email": login_email(phone), "password": password})
    if r.status_code == 400:
        raise HTTPException(401, "Wrong phone or password")
    if r.status_code >= 400:
        raise HTTPException(502, f"Login service error ({r.status_code})")
    return r.json()
