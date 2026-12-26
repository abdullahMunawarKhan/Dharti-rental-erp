"""The voice agent's link (adapted from Unveil's bridge.py). One WebSocket per phone call.

The call is saved as soon as it connects, so a dropped call is never lost: a call that ends without a booking
becomes "callback_needed" (shown to staff, and the owner can call back). A "booking" event becomes a draft.
"""
import asyncio
import hmac
import json
import logging
from datetime import date, datetime, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import func, select

from ..config import settings
from ..db import SessionLocal
from ..models import Booking, Call, Farmer, Village
from ..security import number_key, same_phone
from .bookings import SERVICES

router = APIRouter()
log = logging.getLogger("agri.agent")


def caller_name(hello: dict) -> str | None:
    """One quick query, answered before the call is saved, so the agent can greet a known farmer by name
    without waiting for the slower insert (the database is far away)."""
    phone = number_key(hello.get("caller_number"))
    if not phone:
        return None
    with SessionLocal() as db:
        return db.scalar(select(Farmer.name).where(same_phone(Farmer.phone, phone)).limit(1))


def open_call(hello: dict) -> tuple[int, str | None]:
    with SessionLocal() as db:
        call = db.scalar(select(Call).where(Call.room == hello["room"]))
        if not call:
            phone = number_key(hello.get("caller_number"))
            farmer = db.scalar(select(Farmer).where(same_phone(Farmer.phone, phone)).limit(1)) if phone else None
            call = Call(room=hello["room"], phone=phone or "unknown", farmer_id=farmer.id if farmer else None,
                        direction=hello.get("direction") or "in", transcript=[])
            db.add(call)
            db.commit()
        farmer = db.get(Farmer, call.farmer_id) if call.farmer_id else None
        return call.id, farmer.name if farmer else None


def add_lines(call_id: int, lines: list[dict]) -> None:
    """Each line has its index "i", so lines repeated after a reconnect are skipped."""
    with SessionLocal() as db:
        call = db.get(Call, call_id, with_for_update=True)
        have = list(call.transcript)
        for line in lines:
            if line.get("i", len(have)) >= len(have):
                have.append(line)
        call.transcript = have
        db.commit()


def find_village(db, name: str | None) -> Village | None:
    name = (name or "").strip()
    return db.scalar(select(Village).where(func.lower(Village.name) == name.lower())) if name else None


def spoken_acres(data: dict, village: Village | None) -> Decimal | None:
    """The field size said on the call, in acres. Bigha differs by village, so without its size leave it empty."""
    try:
        size = Decimal(str(data.get("field_size") or 0))
    except InvalidOperation:
        return None
    if not size.is_finite() or not 0 < size < 10000:
        return None
    if data.get("field_unit") == "acre":
        return round(size, 2)
    if data.get("field_unit") == "bigha" and village and village.bigha_to_acre:
        return round(size * village.bigha_to_acre, 2)
    return None


def save_draft(call_id: int, data: dict) -> None:
    """One draft per call. Saving again replaces it, unless staff already acted on it."""
    service = str(data.get("service") or "")
    if service not in SERVICES:
        log.warning("call %s: booking with unknown service %r ignored", call_id, service)
        return
    with SessionLocal() as db:
        call = db.get(Call, call_id, with_for_update=True)
        booking = db.scalar(select(Booking).where(Booking.call_id == call_id))
        if booking and booking.status != "draft":
            return
        village = find_village(db, data.get("village"))
        if not call.farmer_id and data.get("name") and number_key(call.phone):
            farmer = db.scalar(select(Farmer).where(same_phone(Farmer.phone, call.phone)).limit(1))
            if not farmer:  # first booking: register them, so they never have to repeat it
                farmer = Farmer(name=str(data["name"]).strip()[:80], phone=call.phone,
                                village_id=village.id if village else None)
                db.add(farmer)
                db.flush()
            call.farmer_id = farmer.id
        farmer = db.get(Farmer, call.farmer_id) if call.farmer_id else None
        booking = booking or Booking(call_id=call_id, source="call" if call.direction == "in" else "missed_call")
        booking.farmer_id = call.farmer_id
        booking.service = service
        booking.details = data  # what the caller said, unverified: staff check it before confirming
        booking_village = village or (farmer.village if farmer else None)
        booking.village_id = booking_village.id if booking_village else None
        booking.estimated_acres = spoken_acres(data, booking_village)
        try:
            booking.preferred_date = date.fromisoformat(str(data.get("preferred_date")))
        except ValueError:
            booking.preferred_date = None
        call.status = "booked"
        db.add(booking)
        db.commit()


def end_call(call_id: int) -> None:
    with SessionLocal() as db:
        call = db.get(Call, call_id)
        call.ended_at = datetime.now(timezone.utc)
        if call.status == "live":
            call.status = "callback_needed"
        db.commit()


@router.websocket("/agent/ws")
async def agent_link(ws: WebSocket):
    auth = ws.headers.get("authorization", "")
    if not hmac.compare_digest(auth.encode(), f"Bearer {settings.agent_link_secret}".encode()):
        await ws.close(code=1008)
        return
    await ws.accept()
    call_id = None
    try:
        hello = json.loads(await ws.receive_text())
        if hello.get("type") != "hello" or not hello.get("room"):
            await ws.close(code=1003)
            return
        await ws.send_json({"type": "farmer", "name": await asyncio.to_thread(caller_name, hello)})
        call_id, _ = await asyncio.to_thread(open_call, hello)
        await asyncio.to_thread(add_lines, call_id, hello.get("transcript") or [])
        while True:
            event = json.loads(await ws.receive_text())
            kind = event.pop("type", "")
            if kind == "transcript":
                await asyncio.to_thread(add_lines, call_id, [event])
            elif kind == "booking":
                await asyncio.to_thread(save_draft, call_id, event.get("booking") or {})
            elif kind == "ended":
                await asyncio.to_thread(end_call, call_id)
    except WebSocketDisconnect:
        pass
    except Exception:
        log.exception("agent link failed")
