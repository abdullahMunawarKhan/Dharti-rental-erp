"""Core tables. Job logs, diesel, tools, invoices and payments come next (see SPEC.md)."""
from datetime import date, datetime

from sqlalchemy import DateTime, ForeignKey, String, func, text
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ACTIVE = "status IN ('confirmed', 'in_progress')"


def no_overlap(column: str) -> ExcludeConstraint:
    """PostgreSQL itself refuses two active bookings that share this resource at overlapping times."""
    return ExcludeConstraint((column, "="), ("slot", "&&"), where=text(ACTIVE), name=f"no_double_{column}")


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(String(10), unique=True)
    role: Mapped[str]  # owner | staff | operator
    password_hash: Mapped[str]


class Village(Base):
    __tablename__ = "villages"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(unique=True)
    bigha_to_acre: Mapped[float | None]


class Farmer(Base):
    __tablename__ = "farmers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(String(10), unique=True)
    village_id: Mapped[int | None] = mapped_column(ForeignKey("villages.id"))


class Field(Base):
    __tablename__ = "fields"
    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"))
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"))
    area_acres: Mapped[float]
    crop: Mapped[str | None]


class Machine(Base):
    __tablename__ = "machines"
    id: Mapped[int] = mapped_column(primary_key=True)
    type: Mapped[str]  # tractor | seed_drill | harvester | straw_reaper
    name: Mapped[str] = mapped_column(unique=True)
    engine_hours: Mapped[float] = mapped_column(default=0)
    next_service_hours: Mapped[float | None]


class Call(Base):
    __tablename__ = "calls"
    id: Mapped[int] = mapped_column(primary_key=True)
    room: Mapped[str] = mapped_column(unique=True)
    phone: Mapped[str]
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    transcript: Mapped[list] = mapped_column(JSONB, default=list)


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (no_overlap("tractor_id"), no_overlap("implement_id"), no_overlap("operator_id"))
    id: Mapped[int] = mapped_column(primary_key=True)
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    call_id: Mapped[int | None] = mapped_column(ForeignKey("calls.id"))
    service: Mapped[str]  # rotavator | seed_drill | harvester | straw_reaper
    status: Mapped[str] = mapped_column(default="draft")
    source: Mapped[str] = mapped_column(default="staff")
    preferred_date: Mapped[date | None]
    details: Mapped[dict] = mapped_column(JSONB, default=dict)  # what the caller said, unverified
    slot: Mapped[Range[datetime] | None] = mapped_column(TSTZRANGE)  # includes travel time
    tractor_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))
    implement_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))
    operator_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    farmer: Mapped[Farmer | None] = relationship()
