"""Demo fleet. Run once from server/: python seed.py

Profiles (owner / staff / operator) live in Supabase Auth and are created in web/, so this
only seeds the machines table.
"""
from sqlalchemy import select

from app.db import SessionLocal
from app.models import Machine

FLEET = {"tractor": 8, "seed_drill": 5, "harvester": 2, "straw_reaper": 2}
ENGINE = {"tractor", "harvester"}


def seed():
    with SessionLocal() as db:
        if db.scalar(select(Machine)):
            print("already seeded")
            return
        db.add_all(
            Machine(type=t, name=f"{t}-{n}", status="available", has_engine=t in ENGINE)
            for t, count in FLEET.items()
            for n in range(1, count + 1)
        )
        db.commit()
        print(f"seeded {sum(FLEET.values())} machines")


if __name__ == "__main__":
    seed()
