"""Demo users and machines. Run once from server/: python seed.py"""
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.db import SessionLocal
from app.main import app
from app.models import Machine, User
from app.security import hash_password


def seed():
    with TestClient(app):  # creates the tables
        pass
    with SessionLocal() as db:
        if db.scalar(select(User)):
            print("already seeded")
            return
        people = [("Owner", "9000000001", "owner"), ("Staff", "9000000002", "staff")]
        people += [(f"Operator {n}", f"90000001{n:02d}", "operator") for n in range(1, 11)]
        db.add_all(User(name=n, phone=p, role=r, password_hash=hash_password("demo1234")) for n, p, r in people)
        fleet = {"tractor": 8, "seed_drill": 5, "harvester": 2, "straw_reaper": 2}
        db.add_all(Machine(type=t, name=f"{t}-{n}") for t, count in fleet.items() for n in range(1, count + 1))
        db.commit()
        print("seeded: owner 9000000001, staff 9000000002, password demo1234")


if __name__ == "__main__":
    seed()
