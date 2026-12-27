"""End-to-end check against the SHARED Supabase database. Run from server/:  python -m tests.smoke

The database is shared by the team, so the test creates its own farmers, bookings, calls and logins with
random phone numbers and dates far in the future, and deletes everything it created at the end.
Needs the demo staff login from sql/010_seed_demo.sql.
"""
import random
import time
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app import supabase_admin
from app.config import settings
from app.db import SessionLocal
from app.main import app
from app.models import Booking, Call, Farmer, FarmerField, Machine, Operator, Profile

rnd = random.Random()
phones = [f"97{rnd.randrange(10**8):08d}" for _ in range(3)]  # test farmer, new caller, app sign-up
day = f"2031-{rnd.randrange(1, 13):02d}-{rnd.randrange(1, 28):02d}"  # far future: no clash with real bookings
created_users: list[uuid.UUID] = []


def wait_for(check, what: str, timeout: float = 20) -> None:
    """The server writes call events in the background; poll the database instead of sleeping a fixed time."""
    end = time.time() + timeout
    while time.time() < end:
        with SessionLocal() as db:
            if check(db):
                return
        time.sleep(0.5)
    raise AssertionError(f"timed out waiting for {what}")


# Confirming a booking also marks its machines "allocated" and its operator "on_duty": put those back at the end.
with SessionLocal() as _db:
    statuses = {model: dict(_db.execute(select(model.id, model.status)).all()) for model in (Machine, Operator)}
touched: dict[type, set[int]] = {Machine: set(), Operator: set()}


def cleanup() -> None:
    with SessionLocal() as db:
        for model, ids in touched.items():
            for row in db.scalars(select(model).where(model.id.in_(ids))):
                row.status = statuses[model][row.id]
        farmer_ids = db.scalars(select(Farmer.id).where(Farmer.phone.in_(phones))).all()
        db.execute(delete(Booking).where(Booking.farmer_id.in_(farmer_ids)))
        db.execute(delete(Booking).where(Booking.call_id.in_(select(Call.id).where(Call.room.like("smoke-%")))))
        db.execute(delete(Call).where(Call.room.like("smoke-%")))
        db.execute(delete(FarmerField).where(FarmerField.farmer_id.in_(farmer_ids)))
        db.execute(delete(Farmer).where(Farmer.id.in_(farmer_ids)))
        db.execute(delete(Profile).where(Profile.phone.in_(phones)))
        db.commit()
    for uid in created_users:
        supabase_admin.delete_user(uid)


try:
    with TestClient(app) as api:
        # Login: Supabase Auth through /auth/login; role from profiles
        r = api.post("/auth/login", json={"phone": "9000000002", "password": "demo1234"})
        assert r.status_code == 200, r.text
        staff = {"Authorization": f"Bearer {r.json()['token']}"}
        assert r.json()["role"] == "staff"
        assert api.post("/auth/login", json={"phone": "9000000002", "password": "wrong!!"}).status_code == 401
        assert api.get("/bookings").status_code in (401, 403)
        assert api.get("/auth/me", headers=staff).json()["role"] == "staff"

        villages = {v["name"]: v for v in api.get("/villages", headers=staff).json()}
        assert len(villages) >= 40

        # Farmer + field
        farmer = api.post("/farmers", headers=staff, json={
            "name": "Smoke Ramesh", "phone": "+91 " + phones[0], "village_id": villages["Sanwer"]["id"]}).json()
        assert farmer["village_name"] == "Sanwer", farmer
        field = api.post(f"/farmers/{farmer['id']}/fields", headers=staff,
                         json={"label": "Test khet", "area_acres": 2.5, "crop": "wheat"}).json()
        assert field["village_id"] == villages["Sanwer"]["id"]

        # Double booking is refused; travel time is part of the slot
        with SessionLocal() as db:
            tractor = db.scalar(select(Machine.id).where(Machine.name == "Tractor #8"))
            rotavators = db.scalars(select(Machine.id).where(Machine.type == "rotavator").order_by(Machine.id)).all()
            ops = db.scalars(select(Operator.id).where(Operator.status == "active").order_by(Operator.id)).all()

        def draft():
            r = api.post("/bookings", headers=staff, json={"farmer_id": farmer["id"], "service": "rotavator",
                                                           "field_id": field["id"]})
            assert r.status_code == 201, r.text
            return r.json()

        def confirm(booking, start, operator, rotavator):
            touched[Machine] |= {tractor, rotavator}
            touched[Operator].add(operator)
            return api.post(f"/bookings/{booking['id']}/confirm", headers=staff, json={
                "start": f"{day}T{start}:00+05:30", "hours": 3, "operator_id": operator,
                "machine_id": tractor, "implement_id": rotavator})

        r = confirm(draft(), "07:00", ops[-1], rotavators[-1])
        assert r.status_code == 200, r.text
        first = r.json()
        assert first["delivery_eta_mins"] == 60, first  # from the yard = other-cluster travel
        assert first["scheduled_end"].startswith(f"{day}T04:30") or "10:00" in first["scheduled_end"]
        r = confirm(draft(), "08:00", ops[-2], rotavators[-2])  # same tractor, overlapping
        assert r.status_code == 409, r.text
        r = confirm(draft(), "10:00", ops[-2], rotavators[-2])  # next job, same village: 15 min travel
        assert r.status_code == 409, r.text  # 09:45 dispatch overlaps the first job (ends 10:00)
        r = confirm(draft(), "10:15", ops[-2], rotavators[-2])
        assert r.status_code == 200 and r.json()["delivery_eta_mins"] == 15, r.text
        bad = api.post(f"/bookings/{draft()['id']}/confirm", headers=staff, json={
            "start": f"{day}T15:00:00+05:30", "hours": 2, "operator_id": ops[-3], "machine_id": rotavators[0]})
        assert bad.status_code == 422, bad.text  # a rotavator is not a tractor
        sched = api.get(f"/schedule?date={day}", headers=staff).json()
        mine = [s for s in sched if s["farmer_id"] == farmer["id"]]
        assert len(mine) == 2 and mine[0]["machine_name"] == "Tractor #8", sched

        # Voice agent: known caller is greeted by name; a booking becomes a draft; a dropped call needs a callback
        link = {"Authorization": f"Bearer {settings.agent_link_secret}"}
        with api.websocket_connect("/agent/ws", headers=link) as ws:
            ws.send_json({"type": "hello", "room": "smoke-1", "caller_number": "0" + phones[0], "transcript": []})
            assert ws.receive_json() == {"type": "farmer", "name": "Smoke Ramesh"}
            ws.send_json({"type": "transcript", "i": 0, "role": "caller", "text": "seed drill chahiye"})
            ws.send_json({"type": "booking", "booking": {"service": "seed_drill", "preferred_date": "2031-06-12",
                                                         "village": "sanwer"}})
            ws.send_json({"type": "ended"})
            wait_for(lambda db: db.scalar(select(Call.ended_at).where(Call.room == "smoke-1")), "call 1 to end")
        with api.websocket_connect("/agent/ws", headers=link) as ws:
            ws.send_json({"type": "hello", "room": "smoke-2", "caller_number": "+91" + phones[1], "transcript": []})
            assert ws.receive_json()["name"] is None
            ws.send_json({"type": "booking", "booking": {"service": "harvester", "name": "Smoke Suresh",
                                                         "village": "Betma"}})
            wait_for(lambda db: db.scalar(select(Farmer.id).where(Farmer.phone == phones[1])), "caller registration")
        with api.websocket_connect("/agent/ws", headers=link) as ws:
            ws.send_json({"type": "hello", "room": "smoke-3", "caller_number": "+91" + phones[1], "transcript": []})
            assert ws.receive_json()["name"] == "Smoke Suresh"  # registered by the previous call
            ws.send_json({"type": "ended"})
            wait_for(lambda db: db.scalar(select(Call.ended_at).where(Call.room == "smoke-3")), "call 3 to end")
        with SessionLocal() as db:
            calls = {c.room: c for c in db.scalars(select(Call).where(Call.room.like("smoke-%")))}
            assert calls["smoke-1"].status == "booked" and calls["smoke-1"].transcript[0]["text"] == "seed drill chahiye"
            assert calls["smoke-3"].status == "callback_needed"
            suresh = db.scalar(select(Farmer).where(Farmer.phone == phones[1]))
            assert suresh.village.name == "Betma"
            drafts = db.scalars(select(Booking).where(Booking.call_id.in_([c.id for c in calls.values()]))).all()
            assert sorted(b.service for b in drafts) == ["harvester", "seed_drill"]
            assert all(b.status == "draft" and b.source == "call" and b.village_id for b in drafts)

        # Farmer sign-up from the mobile app (phone + 6-digit PIN), then /auth/me
        r = api.post("/auth/farmer-signup", json={"phone": phones[2], "pin": "246810", "name": "Smoke Kamla",
                                                  "village_id": villages["Hatod"]["id"]})
        assert r.status_code == 201, r.text
        signup = r.json()
        with SessionLocal() as db:
            created_users.append(db.scalar(select(Profile.id).where(Profile.phone == phones[2])))
        me = api.get("/auth/me", headers={"Authorization": f"Bearer {signup['token']}"}).json()
        assert me["role"] == "farmer" and me["farmer_id"] == signup["farmer_id"], me
        assert api.post("/auth/farmer-signup", json={"phone": phones[2], "pin": "135790"}).status_code == 409
        app_user = {"Authorization": f"Bearer {signup['token']}"}
        assert api.get("/bookings", headers=app_user).status_code == 403

        # Free machines per slot: Tractor #8 (07:00 job, leaves 06:00; 10:15 job until 13:15) is out in slots 1 and 2
        def free(service, on):
            r = api.get("/farmer/availability", headers=app_user, params={"service": service, "date": on})
            assert r.status_code == 200, r.text
            return [slot["free"] for slot in r.json()]

        morning, midday, afternoon = free("rotavator", day)
        assert morning == midday == afternoon - 1, (morning, midday, afternoon)
        assert free("rotavator", "2020-01-01") == [0, 0, 0]  # past days are never free
        assert api.get("/farmer/availability", headers=app_user,
                       params={"service": "tractor", "date": day}).status_code == 422
        assert api.get("/farmer/availability", headers=staff,
                       params={"service": "rotavator", "date": day}).status_code == 403

        # A farmer's own change to a per-acre booking keeps the acres the staff see in step
        mine = api.post("/farmer/bookings", headers=app_user, json={
            "service": "harvester", "preferred_date": day, "billing_quantity": 3, "estimated_acres": 3}).json()
        changed = api.patch(f"/farmer/bookings/{mine['id']}", headers=app_user, json={"billing_quantity": 4.5}).json()
        assert float(changed["estimated_acres"]) == 4.5 and changed["village_name"] == "Hatod", changed

        # Staff offer another time; nothing is confirmed until the farmer accepts in the app
        with SessionLocal() as db:
            harvester = db.scalar(select(Machine.id).where(Machine.type == "harvester", Machine.status == "available"))
        touched[Machine].add(harvester)
        touched[Operator].add(ops[0])

        def offer(booking_id, start="09:00"):
            return api.post(f"/bookings/{booking_id}/propose", headers=staff, json={
                "start": f"{day}T{start}:00+05:30", "hours": 2.5, "operator_id": ops[0], "machine_id": harvester,
                "reason": "Harvester is busy in the morning"})

        assert api.post(f"/bookings/{mine['id']}/propose", headers=app_user, json={}).status_code == 403
        assert offer(draft()["id"]).status_code == 422  # not a harvester job, and that farmer has no app login
        r = offer(mine["id"])
        assert r.status_code == 200 and r.json()["status"] == "awaiting_farmer" and not r.json()["machine_id"], r.text
        r = api.post(f"/farmer/bookings/{mine['id']}/accept", headers=app_user)
        assert r.status_code == 200, r.text
        done = r.json()
        assert done["status"] == "confirmed" and done["machine_id"] == harvester, done
        assert float(done["estimated_hours"]) == 2.5 and done["preferred_date"] == day, done
        assert offer(mine["id"]).status_code == 409  # already confirmed
        with SessionLocal() as db:
            assert db.get(Machine, harvester).status == "allocated" and db.get(Operator, ops[0]).status == "on_duty"

    print("smoke test passed")
finally:
    cleanup()
