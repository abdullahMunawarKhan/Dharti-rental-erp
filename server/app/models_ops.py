"""Ops tables (Abdullah's scope): fleet health, spares, job logs, small tools, billing and the outbox.

Additive only — the schema itself lives in server/sql/*.sql. These classes just MAP the tables that
models.py does not already cover (Operator is defined there). Never call create_all.
"""
import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import Date, DateTime, ForeignKey, func, text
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


class SmallTool(Base):
    """Small-tools register: one row per physical tool. Staff allocate by hand (no farmer signup),
    which flips status to 'rented' and fills the holder columns; returning it clears them."""
    __tablename__ = "small_tools"
    id: Mapped[int] = pk()
    code: Mapped[str] = mapped_column(unique=True)  # the tool's own id, e.g. "ST-SP-01"
    name: Mapped[str]
    kind: Mapped[str]  # sprayer | pump
    status: Mapped[str] = mapped_column(server_default=text("'available'"))  # available | rented
    booking_code: Mapped[str | None] = mapped_column(unique=True)
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    farmer_name: Mapped[str | None]
    mobile_no: Mapped[str | None]
    rented_on: Mapped[date | None]
    return_due: Mapped[date | None]
    deposit_paise: Mapped[int] = mapped_column(server_default=text("100000"))
    deposit_submitted: Mapped[bool] = mapped_column(server_default=text("false"))
    extra_days: Mapped[int] = mapped_column(server_default=text("0"))
    note: Mapped[str | None]
    created_at: Mapped[datetime] = created()
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now())


class SmallToolRental(Base):
    """Permanent rent-history / bill for a completed small-tool rental. Written when a rented tool
    is handed back; the register row is wiped, so this is the only record for earnings totals."""
    __tablename__ = "small_tool_rentals"
    id: Mapped[int] = pk()
    booking_code: Mapped[str]  # renting id, e.g. "ST-20261227-3F9A"
    tool_id: Mapped[int | None] = mapped_column(ForeignKey("small_tools.id"))
    tool_code: Mapped[str]
    tool_name: Mapped[str]
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    farmer_name: Mapped[str]
    mobile_no: Mapped[str | None]
    rented_on: Mapped[date]
    return_due: Mapped[date | None]
    returned_on: Mapped[date]
    billed_days: Mapped[int]
    extra_days: Mapped[int] = mapped_column(server_default=text("0"))
    daily_rate_paise: Mapped[int]
    bill_paise: Mapped[int]
    deposit_paise: Mapped[int] = mapped_column(server_default=text("100000"))
    deposit_submitted: Mapped[bool] = mapped_column(server_default=text("false"))
    note: Mapped[str | None]
    created_at: Mapped[datetime] = created()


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


class OperatorBilling(Base):
    """What the agency owes an operator for a billed trip (one row per trip).

    Pay basis: rate = operators.hourly_rate_paise (Rs 150/hr). Hourly services store the trip
    hours directly; per-acre services store days where 1 working day = 12 hours, so `hours`
    is always the hours actually paid for (days x 12). `amount_paise = hours x rate_paise`.
    """
    __tablename__ = "operator_billing"
    id: Mapped[int] = pk()
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    operator_id: Mapped[int | None] = mapped_column(ForeignKey("operators.id"))
    service: Mapped[str | None]
    unit: Mapped[str] = mapped_column(server_default=text("'hours'"))  # hours | days
    quantity: Mapped[Decimal] = mapped_column(server_default=text("0"))  # hours, or days
    hours: Mapped[Decimal] = mapped_column(server_default=text("0"))  # hours basis (days x 12)
    rate_paise: Mapped[int] = mapped_column(server_default=text("15000"))
    amount_paise: Mapped[int] = mapped_column(server_default=text("0"))
    status: Mapped[str] = mapped_column(server_default=text("'due'"))  # due | paid
    work_date: Mapped[date] = mapped_column(Date, server_default=func.current_date())
    note: Mapped[str | None]
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = created()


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
