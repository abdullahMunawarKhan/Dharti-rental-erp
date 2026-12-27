"""SQLAlchemy models for the core tables.

The schema lives in server/sql/*.sql (applied to Supabase). These classes only MAP those tables:
never call create_all. To change a table, add a numbered SQL file in server/sql/ and update the model here.
Abdullah's tables (jobs, billing, tools, fleet) go in models_ops.py.
"""
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Computed, DateTime, ForeignKey, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB, TSTZRANGE, UUID, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ACTIVE = ("confirmed", "in_progress")  # statuses that hold a machine, implement and operator


def pk() -> Mapped[int]:
    return mapped_column(BigInteger, primary_key=True)


def created() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now())


class AppSetting(Base):
    __tablename__ = "app_settings"
    key: Mapped[str] = mapped_column(Text, primary_key=True)
    value_num: Mapped[Decimal]
    description: Mapped[str | None]


class Village(Base):
    __tablename__ = "villages"
    id: Mapped[int] = pk()
    name: Mapped[str]
    cluster: Mapped[str]
    bigha_to_acre: Mapped[Decimal | None]
    created_at: Mapped[datetime] = created()


class Profile(Base):
    """One per Supabase Auth user. id = auth.users.id. The role decides what the user may do."""
    __tablename__ = "profiles"
    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str]
    phone: Mapped[str]
    role: Mapped[str]  # owner | staff | operator | farmer
    created_at: Mapped[datetime] = created()


class Operator(Base):
    __tablename__ = "operators"
    id: Mapped[int] = pk()
    name: Mapped[str]
    phone: Mapped[str]
    status: Mapped[str] = mapped_column(server_default=text("'active'"))
    hourly_rate_paise: Mapped[int] = mapped_column(server_default=text("15000"))
    profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    created_at: Mapped[datetime] = created()


class Farmer(Base):
    __tablename__ = "farmers"
    id: Mapped[int] = pk()
    name: Mapped[str]
    phone: Mapped[str]  # last 10 digits
    village_id: Mapped[int | None] = mapped_column(ForeignKey("villages.id"))
    profile_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    is_group_member: Mapped[bool] = mapped_column(server_default=text("false"))
    group_name: Mapped[str | None]
    preferred_lang: Mapped[str] = mapped_column(server_default=text("'hi'"))
    created_at: Mapped[datetime] = created()
    village: Mapped[Village | None] = relationship(lazy="joined")
    fields: Mapped[list["FarmerField"]] = relationship(back_populates="farmer", order_by="FarmerField.id")


class FarmerField(Base):
    __tablename__ = "farmer_fields"
    id: Mapped[int] = pk()
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"))
    label: Mapped[str]
    village_id: Mapped[int | None] = mapped_column(ForeignKey("villages.id"))
    area_acres: Mapped[Decimal]
    original_bigha: Mapped[Decimal | None]
    crop: Mapped[str | None]  # soybean | wheat | other
    map_lat: Mapped[Decimal | None]
    map_lng: Mapped[Decimal | None]
    created_at: Mapped[datetime] = created()
    farmer: Mapped[Farmer] = relationship(back_populates="fields")


class Machine(Base):
    __tablename__ = "machines"
    id: Mapped[int] = pk()
    name: Mapped[str]
    type: Mapped[str]  # tractor | rotavator | seed_drill | harvester | straw_reaper
    has_engine: Mapped[bool] = mapped_column(server_default=text("false"))
    engine_hours: Mapped[Decimal] = mapped_column(server_default=text("0"))
    next_service_hours: Mapped[Decimal] = mapped_column(server_default=text("250"))
    status: Mapped[str] = mapped_column(server_default=text("'available'"))  # available | under_repair
    loan_emi_paise: Mapped[int] = mapped_column(server_default=text("0"))  # monthly loan EMI (paise)
    subsidy_percent: Mapped[Decimal] = mapped_column(server_default=text("0"))
    subsidy_status: Mapped[str | None] = mapped_column(server_default=text("'na'"))  # na | pending | approved | received
    created_at: Mapped[datetime] = created()


class Call(Base):
    __tablename__ = "calls"
    id: Mapped[int] = pk()
    room: Mapped[str]
    phone: Mapped[str]
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    direction: Mapped[str] = mapped_column(server_default=text("'in'"))  # in | out
    status: Mapped[str] = mapped_column(server_default=text("'live'"))  # live | booked | callback_needed | done
    transcript: Mapped[list] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    started_at: Mapped[datetime] = created()
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


SLOT_SQL = ("CASE WHEN dispatch_at IS NULL OR scheduled_end IS NULL THEN NULL "
            "ELSE tstzrange(dispatch_at, scheduled_end, '[)') END")


class Booking(Base):
    __tablename__ = "bookings"
    id: Mapped[int] = pk()
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    field_id: Mapped[int | None] = mapped_column(ForeignKey("farmer_fields.id"))
    call_id: Mapped[int | None] = mapped_column(ForeignKey("calls.id"))
    service: Mapped[str]  # rotavator | seed_drill | harvester | straw_reaper | small_tool
    source: Mapped[str] = mapped_column(server_default=text("'call'"))
    village_id: Mapped[int | None] = mapped_column(ForeignKey("villages.id"))
    preferred_date: Mapped[date | None]
    details: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))  # what the caller said
    machine_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))  # tractor or harvester
    implement_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))  # rotavator, seed drill, straw reaper
    operator_id: Mapped[int | None] = mapped_column(ForeignKey("operators.id"))
    dispatch_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))  # leaves the yard
    scheduled_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    scheduled_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Generated by PostgreSQL; the no-double-booking constraints work on it. Never set it.
    slot: Mapped[Range[datetime] | None] = mapped_column(TSTZRANGE, Computed(SLOT_SQL, persisted=True))
    estimated_acres: Mapped[Decimal | None]
    estimated_hours: Mapped[Decimal | None]
    # ADDED: what the farmer asked for, in the service's billing unit (hours for rotavator, acres otherwise)
    billing_quantity: Mapped[Decimal | None]
    delivery_eta_mins: Mapped[int | None]
    status: Mapped[str] = mapped_column(server_default=text("'draft'"))
    notes: Mapped[str | None]
    created_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    created_at: Mapped[datetime] = created()  # request time = fair queue order
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(),
                                                 onupdate=func.now())
    farmer: Mapped[Farmer | None] = relationship(lazy="joined")
    village: Mapped[Village | None] = relationship(lazy="joined")


class BookingChange(Base):
    __tablename__ = "booking_changes"
    id: Mapped[int] = pk()
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"))
    kind: Mapped[str]  # proposed | farmer_accepted | farmer_rejected | reassigned | priority_jump | edited | cancelled
    old: Mapped[dict | None] = mapped_column(JSONB)
    new: Mapped[dict | None] = mapped_column(JSONB)
    reason: Mapped[str | None]
    changed_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    created_at: Mapped[datetime] = created()
