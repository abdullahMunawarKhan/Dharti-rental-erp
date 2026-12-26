"""Core tables. Job logs, diesel, tools, invoices and payments come next (see SPEC.md).

The schema itself is owned by Supabase; these models only map onto it (no create_all).
"""
import uuid
from datetime import date, datetime

from sqlalchemy import DateTime, ForeignKey, String, func, text
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, UUID, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ACTIVE = "status IN ('confirmed', 'in_progress')"


def no_overlap(column: str) -> ExcludeConstraint:
    """PostgreSQL itself refuses two active bookings that share this resource at overlapping times."""
    return ExcludeConstraint((column, "="), ("slot", "&&"), where=text(ACTIVE), name=f"no_double_{column}")


class Profile(Base):
    """Mirrors public.profiles. The id is the Supabase auth user id."""
    __tablename__ = "profiles"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(unique=True)  # E.164, e.g. +919876543210
    role: Mapped[str]  # owner | staff | operator | farmer
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Village(Base):
    __tablename__ = "villages"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(unique=True)
    bigha_to_acre: Mapped[float | None]


class Farmer(Base):
    __tablename__ = "farmers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    phone: Mapped[str] = mapped_column(String(10), unique=True)  # last 10 digits only
    village_id: Mapped[int | None] = mapped_column(ForeignKey("villages.id"))
    profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    is_group_member: Mapped[bool] = mapped_column(default=False)
    group_name: Mapped[str | None]
    preferred_lang: Mapped[str] = mapped_column(default="hi")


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
    status: Mapped[str] = mapped_column(default="available")  # available | on_job | under_repair
    has_engine: Mapped[bool] = mapped_column(default=True)
    engine_hours: Mapped[float] = mapped_column(default=0)
    next_service_hours: Mapped[float | None]
    loan_emi_paise: Mapped[int] = mapped_column(default=0)
    subsidy_percent: Mapped[float | None]
    subsidy_status: Mapped[str | None]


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
    operator_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    farmer: Mapped[Farmer | None] = relationship()
