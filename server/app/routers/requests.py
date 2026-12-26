"""Request intake for the owner/staff console: manual entry, upload and scan.

Every channel creates one `bookings` row with status='draft' — the same queue a
phone call produces — so a fresh request immediately shows up in
GET /admin/dashboard and the live owner console. Writes go through FastAPI only
(SPEC §1a); the DB This router never touches Supabase tables directly.

An uploaded photo or scanned slip is stored in the private `job-photos` Storage
bucket with the server secret key (the apps never hold that key). `details.intake`
records which channel created the request; `details.photo_path` / `details.scan_path`
hold the object path, and GET /requests/{id}/photo-url hands back a signed URL.

Note: `bookings.source` is constrained by 001_schema.sql to
(call, missed_call, whatsapp_voice, app, staff, sarpanch_bulk), so all console
intakes use 'staff' and the channel lives in `details.intake`.
"""
import re
import uuid
from datetime import date, datetime
from pathlib import Path

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import settings
from ..db import get_db
from ..models import Booking, Farmer, Profile
from ..security import require

router = APIRouter(prefix="/requests", tags=["requests"])
staff = require("owner", "staff")

SERVICES = ("rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool")
CHANNELS = ("manual", "upload", "scan")
BUCKET = "job-photos"
MAX_BYTES = 8 * 1024 * 1024  # 8 MB — a phone photo or a scanned slip


# ------------------------------------------------------------------- helpers
def _last10(phone: str | None) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return digits[-10:] if len(digits) >= 10 else ""


def resolve_farmer(db: Session, farmer_id: int | None, phone: str | None, name: str | None) -> Farmer:
    """The Farmer for this request: an explicit id, or a phone (creating a new row if needed)."""
    if farmer_id is not None:
        farmer = db.get(Farmer, farmer_id)
        if not farmer:
            raise HTTPException(422, "No such farmer")
        return farmer
    number = _last10(phone)
    if not number:
        raise HTTPException(422, "Give a farmer_id or a 10-digit phone number")
    farmer = db.scalar(select(Farmer).where(Farmer.phone == number))
    if farmer:
        return farmer
    if not (name and name.strip()):
        raise HTTPException(422, "This phone is new — give the farmer's name too")
    farmer = Farmer(name=name.strip(), phone=number)
    db.add(farmer)
    db.flush()
    return farmer


def _ext(filename: str | None, content_type: str | None) -> str:
    suffix = Path(filename or "").suffix.lower()
    if suffix and len(suffix) <= 6:
        return suffix
    return {
        "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp",
        "application/pdf": ".pdf", "audio/mpeg": ".mp3", "audio/ogg": ".ogg",
    }.get(content_type or "", ".bin")


def store_object(path: str, data: bytes, content_type: str | None) -> str:
    """Upload bytes to the private job-photos bucket with the server secret key."""
    r = httpx.post(
        f"{settings.supabase_url}/storage/v1/object/{BUCKET}/{path}",
        content=data,
        headers={
            "apikey": settings.supabase_secret_key,
            "Authorization": f"Bearer {settings.supabase_secret_key}",
            "Content-Type": content_type or "application/octet-stream",
            "x-upsert": "true",
        },
        timeout=30,
    )
    if r.status_code >= 400:
        raise HTTPException(502, f"File upload failed ({r.status_code})")
    return path


def signed_url(path: str, expires: int = 3600) -> str:
    r = httpx.post(
        f"{settings.supabase_url}/storage/v1/object/sign/{BUCKET}/{path}",
        json={"expiresIn": expires},
        headers={"apikey": settings.supabase_secret_key,
                 "Authorization": f"Bearer {settings.supabase_secret_key}"},
        timeout=20,
    )
    if r.status_code >= 400:
        raise HTTPException(502, f"Could not sign the file URL ({r.status_code})")
    return f"{settings.supabase_url}/storage/v1{r.json()['signedURL']}"


async def read_upload(file: UploadFile) -> tuple[bytes, str]:
    data = await file.read()
    if not data:
        raise HTTPException(422, "The uploaded file is empty")
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "File is larger than 8 MB")
    return data, file.content_type or "application/octet-stream"


def make_booking(db: Session, user: Profile, *, farmer: Farmer, service: str,
                 preferred_date: date | None, notes: str | None, channel: str,
                 extra: dict | None = None) -> Booking:
    if service not in SERVICES:
        raise HTTPException(422, f"service must be one of {', '.join(SERVICES)}")
    details = {"intake": channel, "entered_by": str(user.id)}
    if extra:
        details.update(extra)
    booking = Booking(
        farmer_id=farmer.id,
        service=service,
        source="staff",
        village_id=farmer.village_id,
        preferred_date=preferred_date,
        details=details,
        status="draft",
        notes=notes,
        created_by=user.id,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return booking


# -------------------------------------------------------------------- models
class RequestOut(BaseModel):
    id: int
    farmer_id: int | None
    farmer_name: str | None
    farmer_phone: str | None
    service: str
    source: str
    intake: str
    status: str
    preferred_date: date | None
    notes: str | None
    photoPath: str | None
    createdAt: datetime


def out(b: Booking) -> RequestOut:
    details = b.details or {}
    return RequestOut(
        id=b.id,
        farmer_id=b.farmer_id,
        farmer_name=b.farmer.name if b.farmer else None,
        farmer_phone=b.farmer.phone if b.farmer else None,
        service=b.service,
        source=b.source,
        intake=details.get("intake", "manual"),
        status=b.status,
        preferred_date=b.preferred_date,
        notes=b.notes,
        photoPath=details.get("photo_path") or details.get("scan_path"),
        createdAt=b.created_at,
    )


class PhotoUrlOut(BaseModel):
    url: str


class RequestIn(BaseModel):
    service: str
    farmer_id: int | None = None
    phone: str | None = None
    name: str | None = None
    preferred_date: date | None = None
    notes: str | None = None


# ----------------------------------------------------------------- endpoints
@router.get("", response_model=list[RequestOut])
def list_requests(limit: int = 20, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    limit = max(1, min(limit, 100))
    rows = db.scalars(select(Booking).order_by(Booking.created_at.desc()).limit(limit)).all()
    return [out(b) for b in rows]


@router.post("", response_model=RequestOut, status_code=201)
def create_request(body: RequestIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    farmer = resolve_farmer(db, body.farmer_id, body.phone, body.name)
    booking = make_booking(
        db, user, farmer=farmer, service=body.service, preferred_date=body.preferred_date,
        notes=body.notes, channel="manual",
    )
    return out(booking)


@router.post("/upload", response_model=RequestOut, status_code=201)
async def upload_request(
    file: UploadFile = File(...),
    service: str = Form(...),
    farmer_id: int | None = Form(None),
    phone: str | None = Form(None),
    name: str | None = Form(None),
    preferred_date: date | None = Form(None),
    notes: str | None = Form(None),
    user: Profile = Depends(staff),
    db: Session = Depends(get_db),
):
    farmer = resolve_farmer(db, farmer_id, phone, name)
    data, content_type = await read_upload(file)
    path = f"requests/{date.today().isoformat()}/{uuid.uuid4().hex}{_ext(file.filename, content_type)}"
    store_object(path, data, content_type)
    booking = make_booking(
        db, user, farmer=farmer, service=service, preferred_date=preferred_date, notes=notes,
        channel="upload", extra={"photo_path": path, "photo_content_type": content_type},
    )
    return out(booking)


@router.post("/scan", response_model=RequestOut, status_code=201)
async def scan_request(
    file: UploadFile = File(...),
    service: str = Form(...),
    farmer_id: int | None = Form(None),
    phone: str | None = Form(None),
    name: str | None = Form(None),
    preferred_date: date | None = Form(None),
    notes: str | None = Form(None),
    scan_text: str | None = Form(None),
    user: Profile = Depends(staff),
    db: Session = Depends(get_db),
):
    farmer = resolve_farmer(db, farmer_id, phone, name)
    data, content_type = await read_upload(file)
    path = f"requests/{date.today().isoformat()}/{uuid.uuid4().hex}{_ext(file.filename, content_type)}"
    store_object(path, data, content_type)
    extra = {"scan_path": path, "scan_content_type": content_type}
    if scan_text:
        extra["scan_text"] = scan_text[:2000]
    booking = make_booking(
        db, user, farmer=farmer, service=service, preferred_date=preferred_date, notes=notes,
        channel="scan", extra=extra,
    )
    return out(booking)


@router.get("/{request_id}/photo-url", response_model=PhotoUrlOut)
def request_photo_url(request_id: int, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    booking = db.get(Booking, request_id)
    if not booking:
        raise HTTPException(404, "No such request")
    details = booking.details or {}
    path = details.get("photo_path") or details.get("scan_path")
    if not path:
        raise HTTPException(404, "This request has no attached file")
    return PhotoUrlOut(url=signed_url(path))
