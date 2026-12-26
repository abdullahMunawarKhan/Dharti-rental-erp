"""Ops tables (Abdullah's scope): fleet health, spares, job logs, small tools, billing and the outbox.

Additive only — the schema itself lives in server/sql/*.sql. These classes just MAP the tables that
models.py does not already cover (Operator is defined there). Never call create_all.
"""
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, ForeignKey, text
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base
from .models import created, pk


class Breakdown(Base):
    __tablename__ = "breakdowns"
    id: Mapped[int] = pk()
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    reported_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    note: Mapped[str]
    reported_at: Mapped[datetime] = created()
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Repair(Base):
    __tablename__ = "repairs"
    id: Mapped[int] = pk()
    machine_id: Mapped[int | None] = mapped_column(ForeignKey("machines.id"))
    tool_id: Mapped[int | None] = mapped_column(ForeignKey("tools.id"))
    breakdown_id: Mapped[int | None] = mapped_column(ForeignKey("breakdowns.id"))
    cost_paise: Mapped[int] = mapped_column(server_default=text("0"))
    note: Mapped[str | None]
    repaired_at: Mapped[datetime] = created()


class SparePart(Base):
    __tablename__ = "spare_parts"
    id: Mapped[int] = pk()
    name: Mapped[str]
    machine_type: Mapped[str]
    stock: Mapped[int] = mapped_column(server_default=text("0"))
    min_stock: Mapped[int] = mapped_column(server_default=text("2"))
    unit_cost_paise: Mapped[int] = mapped_column(server_default=text("0"))


class SpareUsage(Base):
    __tablename__ = "spare_usage"
    id: Mapped[int] = pk()
    spare_part_id: Mapped[int] = mapped_column(ForeignKey("spare_parts.id"))
    repair_id: Mapped[int] = mapped_column(ForeignKey("repairs.id"))
    qty: Mapped[int]
    cost_paise: Mapped[int] = mapped_column(server_default=text("0"))


class DieselLog(Base):
    __tablename__ = "diesel_logs"
    id: Mapped[int] = pk()
    machine_id: Mapped[int] = mapped_column(ForeignKey("machines.id"))
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    litres: Mapped[Decimal]
    logged_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    logged_at: Mapped[datetime] = created()


class JobLog(Base):
    __tablename__ = "job_logs"
    id: Mapped[int] = pk()
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True)
    operator_id: Mapped[int] = mapped_column(ForeignKey("operators.id"))
    start_hours: Mapped[Decimal]
    end_hours: Mapped[Decimal | None]
    area_acres: Mapped[Decimal | None]
    photo_path: Mapped[str | None]
    logged_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    started_at: Mapped[datetime] = created()
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    farmer_confirmed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Tool(Base):
    __tablename__ = "tools"
    id: Mapped[int] = pk()
    name: Mapped[str] = mapped_column(unique=True)
    kind: Mapped[str]  # sprayer | pump
    condition: Mapped[str] = mapped_column(server_default=text("'good'"))
    status: Mapped[str] = mapped_column(server_default=text("'available'"))  # available | rented | repair
    created_at: Mapped[datetime] = created()


class ToolRental(Base):
    __tablename__ = "tool_rentals"
    id: Mapped[int] = pk()
    tool_id: Mapped[int] = mapped_column(ForeignKey("tools.id"))
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"))
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    deposit_paise: Mapped[int] = mapped_column(server_default=text("100000"))
    out_at: Mapped[datetime] = created()
    due_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    returned_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    damage_paise: Mapped[int] = mapped_column(server_default=text("0"))
    late_charge_paise: Mapped[int] = mapped_column(server_default=text("0"))
    refund_paise: Mapped[int] = mapped_column(server_default=text("0"))
    condition_out: Mapped[str | None]
    condition_in: Mapped[str | None]
    note: Mapped[str | None]


class Invoice(Base):
    __tablename__ = "invoices"
    id: Mapped[int] = pk()
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"))
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    tool_rental_id: Mapped[int | None] = mapped_column(ForeignKey("tool_rentals.id"))
    gross_paise: Mapped[int]
    discount_paise: Mapped[int] = mapped_column(server_default=text("0"))
    amount_paise: Mapped[int]
    description: Mapped[str | None]
    created_at: Mapped[datetime] = created()


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = pk()
    invoice_id: Mapped[int] = mapped_column(ForeignKey("invoices.id"))
    amount_paise: Mapped[int]
    method: Mapped[str]  # cash | upi
    recorded_by: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("profiles.id"))
    paid_at: Mapped[datetime] = created()


class Outbox(Base):
    __tablename__ = "outbox"
    id: Mapped[int] = pk()
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    phone: Mapped[str]
    message_hi: Mapped[str]
    # schema CHECK allows: booking | batch_suggest | breakdown | payment_due | weather_advisory
    category: Mapped[str] = mapped_column(server_default=text("'booking'"))
    status: Mapped[str] = mapped_column(server_default=text("'queued'"))  # queued | sent | failed
    created_at: Mapped[datetime] = created()
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
