"""End-to-end check against a SEEDED Supabase database. Run from server/:

    SMOKE_TOKEN=<supabase access token for an owner/staff profile> python -m tests.smoke

The token comes from a real Supabase login (web/ uses Phone OTP); machines and at least two
operator profiles must already exist in the project.
"""
import os
import time

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import Machine, Profile

token = os.environ["SMOKE_TOKEN"]

with TestClient(app) as api:
    auth = {"Authorization": f"Bearer {token}"}
    assert api.get("/bookings").status_code in (401, 403)
    assert api.get("/auth/me", headers=auth).json()["role"] in ("owner", "staff")

    farmer = api.post("/farmers", json={"name": "Ramesh", "phone": "+91 98765 43210"}, headers=auth).json()
    with SessionLocal() as db:
        tractor = db.scalar(select(Machine.id).where(Machine.type == "tractor"))
        operators = db.scalars(select(Profile.id).where(Profile.role == "operator")).all()

    def draft():
        body = {"farmer_id": farmer["id"], "service": "rotavator"}
        return api.post("/bookings", json=body, headers=auth).json()["id"]

    def confirm(booking, operator):
        body = {"start": "2027-06-10T06:00:00+05:30", "hours": 3, "tractor_id": tractor,
                "operator_id": str(operator)}
        return api.post(f"/bookings/{booking}/confirm", json=body, headers=auth).status_code

    assert confirm(draft(), operators[0]) == 200
    assert confirm(draft(), operators[1]) == 409  # same tractor, same time

    link = {"Authorization": f"Bearer {settings.agent_link_secret}"}
    with api.websocket_connect("/agent/ws", headers=link) as ws:
        ws.send_json({"type": "hello", "room": "sip-test", "caller_number": "09876543210", "transcript": []})
        assert ws.receive_json() == {"type": "farmer", "name": "Ramesh"}
        ws.send_json({"type": "transcript", "i": 0, "role": "caller", "text": "seed drill chahiye"})
        ws.send_json({"type": "booking", "booking": {"service": "seed_drill", "preferred_date": "2027-06-12"}})
        ws.send_json({"type": "ended"})
        time.sleep(1)  # let the server handle the events before the socket goes away

    with api.websocket_connect("/agent/ws", headers=link) as ws:
        ws.send_json({"type": "hello", "room": "sip-new", "caller_number": "09123456789", "transcript": []})
        assert ws.receive_json()["name"] is None
        ws.send_json({"type": "booking", "booking": {"service": "harvester", "name": "Suresh"}})
        time.sleep(1)
        ws.close()
    assert "Suresh" in [f["name"] for f in api.get("/farmers", headers=auth).json()]

    voice = [b for b in api.get("/bookings", headers=auth).json() if b["source"] == "voice"]
    assert len(voice) == 2 and voice[0]["status"] == "draft" and voice[0]["farmer_id"] == farmer["id"]
    print("smoke test passed")
