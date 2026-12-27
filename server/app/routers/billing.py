"""Billing (the khata): invoices, the balance view, and payments.

Staff-only. Reads/writes go through FastAPI, which connects as the table owner (bypasses RLS).
The live paid/due figures come from the `v_invoice_balances` view; note the view names the outstanding
amount `due_paise`, which this API exposes as `balance_paise`.
"""
import math
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import Booking, Machine, Operator, Profile
from ..models_ops import Invoice, JobLog, OperatorBilling, Payment
from ..security import require
from .admin import invalidate_admin_cache

router = APIRouter(tags=["billing"], dependencies=[Depends(require("owner", "staff"))])
staff = require("owner", "staff")

# service -> (app_settings rate key, quantity measured from the job log)
RATES = {
    "rotavator": ("rotavator_rate_paise", "hours"),
    "seed_drill": ("seed_drill_rate_paise", "acres"),
    "harvester": ("harvester_rate_paise", "acres"),
    "straw_reaper": ("straw_reaper_rate_paise", "acres"),
}

# Operator pay: Rs 150/hour (operators.hourly_rate_paise). Per-acre services are paid by the day,
# where one working day counts as 12 hours of work.
HOURS_PER_DAY = 12
# The khata list: invoice figures + the live paid/due balance from the view, with the farmer's name
# and phone joined in so the Billing page can search by farmer without extra calls.
BALANCES = """
SELECT i.id, i.farmer_id, i.booking_id, i.tool_rental_id,
       i.gross_paise, i.discount_paise, i.amount_paise, i.description, i.created_at,
       f.name  AS farmer_name,
       f.phone AS farmer_phone,
       COALESCE(v.paid_paise, 0)::INTEGER AS paid_paise,
       COALESCE(v.due_paise, 0)::INTEGER  AS balance_paise
FROM public.invoices i
LEFT JOIN public.farmers f ON f.id = i.farmer_id
LEFT JOIN public.v_invoice_balances v ON v.id = i.id
"""


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    farmer_id: int
    booking_id: int | None
    tool_rental_id: int | None
    gross_paise: int
    discount_paise: int
    amount_paise: int
    description: str | None
    created_at: datetime


class InvoiceBalanceOut(BaseModel):
    id: int
    farmer_id: int
    farmer_name: str | None
    farmer_phone: str | None
    booking_id: int | None
    tool_rental_id: int | None
    gross_paise: int
    discount_paise: int
    amount_paise: int
    description: str | None
    paid_paise: int
    balance_paise: int  # the view's due_paise
    created_at: datetime


class FromJobIn(BaseModel):
    gross_paise: int | None = Field(default=None, ge=0)
    discount_paise: int | None = Field(default=None, ge=0)
    description: str | None = None


class InvoiceIn(BaseModel):
    """Bill a completed trip. Closes the booking and frees its machine, implement and operator."""
    booking_id: int
    gross_paise: int = Field(ge=0)
    discount_paise: int = Field(default=0, ge=0)
    description: str | None = None
    complete_booking: bool = True
    collect_now: bool = False
    method: str | None = Field(default=None, pattern="^(cash|upi|bank)$")


class InvoiceCreateResult(BaseModel):
    invoice: InvoiceOut
    balance_paise: int
    collected_paise: int
    booking_status: str | None


class PaymentIn(BaseModel):
    invoice_id: int
    amount_paise: int = Field(gt=0)
    method: str = Field(pattern="^(cash|upi|bank)$")


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    invoice_id: int
    amount_paise: int
    method: str
    recorded_by: uuid.UUID | None
    paid_at: datetime


class PaymentResult(BaseModel):
    payment: PaymentOut
    balance_paise: int


class OperatorBillOut(BaseModel):
    id: int
    booking_id: int | None
    operator_id: int | None
    operator_name: str | None
    operator_phone: str | None
    farmer_name: str | None
    service: str | None
    unit: str  # hours | days
    quantity: float  # hours, or days for per-acre
    hours: float  # hours basis actually paid (days x 12)
    rate_paise: int
    amount_paise: int
    status: str  # due | paid
    work_date: date
    note: str | None
    paid_at: datetime | None
    created_at: datetime


def balance_of(db: Session, invoice_id: int) -> int | None:
    """Outstanding amount from the view, or None if the invoice does not exist."""
    row = db.execute(
        text("SELECT due_paise FROM public.v_invoice_balances WHERE id = :id"), {"id": invoice_id}
    ).mappings().first()
    return None if row is None else row["due_paise"]


def gross_from_job(db: Session, job: JobLog, booking: Booking) -> int:
    """Compute gross_paise from the app_settings rate × the quantity recorded on the job log."""
    if booking.service not in RATES:
        raise HTTPException(422, "Small tools are billed from tool rentals, not job logs")
    rate_key, measure = RATES[booking.service]
    if measure == "hours":
        qty = (job.end_hours - job.start_hours) if job.end_hours is not None else None
    else:
        qty = job.area_acres
    if qty is None:
        raise HTTPException(422, f"This job log has no {measure} to bill '{booking.service}'")
    return int(round(qty * setting(db, rate_key)))


# Operator payables: the operator's name/phone and the farmer's name are joined in for the console.
OPERATOR_BILLS = """
SELECT ob.id, ob.booking_id, ob.operator_id, ob.service, ob.unit, ob.quantity, ob.hours,
       ob.rate_paise, ob.amount_paise, ob.status, ob.work_date, ob.note, ob.paid_at, ob.created_at,
       o.name  AS operator_name,
       o.phone AS operator_phone,
       f.name  AS farmer_name
FROM public.operator_billing ob
LEFT JOIN public.operators o ON o.id = ob.operator_id
LEFT JOIN public.bookings  b ON b.id = ob.booking_id
LEFT JOIN public.farmers   f ON f.id = b.farmer_id
"""


def operator_bill_for(db: Session, booking: Booking, job: JobLog | None) -> OperatorBilling | None:
    """Build (do not add) the payable for a just-billed trip, or None if there is nothing to pay.

    Hourly services (rotavator) are paid straight off the trip hours. Per-acre services are paid by
    the day, where one working day counts as 12 hours, so `hours` is always the hours being paid for.
    """
    if booking.operator_id is None:
        return None
    if db.scalar(select(OperatorBilling.id).where(OperatorBilling.booking_id == booking.id)):
        return None  # already recorded for this trip
    operator = db.get(Operator, booking.operator_id)
    rate = operator.hourly_rate_paise if operator else 15000

    hours = None
    if job is not None and job.end_hours is not None:
        hours = float(job.end_hours) - float(job.start_hours)
    if not hours or hours <= 0:
        hours = float(booking.estimated_hours or 0)
    if hours <= 0:
        hours = HOURS_PER_DAY  # nothing logged: fall back to one working day

    if booking.service == "rotavator":
        unit, quantity, paid_hours = "hours", round(hours, 2), round(hours, 2)
    else:
        days = max(1, math.ceil(hours / HOURS_PER_DAY))
        unit, quantity, paid_hours = "days", float(days), float(days * HOURS_PER_DAY)

    work_day = job.finished_at.date() if (job is not None and job.finished_at) else date.today()
    return OperatorBilling(
        booking_id=booking.id, operator_id=booking.operator_id, service=booking.service,
        unit=unit, quantity=quantity, hours=paid_hours, rate_paise=rate,
        amount_paise=int(round(paid_hours * rate)), status="due", work_date=work_day,
    )


def fetch_operator_bill(db: Session, bill_id: int) -> OperatorBillOut | None:
    row = db.execute(
        text(OPERATOR_BILLS + " WHERE ob.id = :id"), {"id": bill_id}
    ).mappings().first()
    return None if row is None else OperatorBillOut(**row)


@router.get("/invoices", response_model=list[InvoiceBalanceOut])
def list_invoices(farmer_id: int | None = None, unpaid: bool = False, db: Session = Depends(get_db)):
    sql, params = BALANCES, {}
    clauses = []
    if farmer_id is not None:
        clauses.append("i.farmer_id = :farmer_id")
        params["farmer_id"] = farmer_id
    if unpaid:
        clauses.append("COALESCE(v.due_paise, 0) > 0")
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY i.created_at DESC"
    rows = db.execute(text(sql), params).mappings().all()
    return [InvoiceBalanceOut(**r) for r in rows]


def worked_hours_for(booking: Booking, job: JobLog | None) -> Decimal:
    """Hours worked on this trip: job meter delta, else confirmed estimated_hours, else hourly request."""
    if job is not None and job.end_hours is not None and job.end_hours > job.start_hours:
        return Decimal(job.end_hours) - Decimal(job.start_hours)
    if booking.estimated_hours is not None and booking.estimated_hours > 0:
        return Decimal(booking.estimated_hours)
    if booking.service == "rotavator" and booking.billing_quantity is not None and booking.billing_quantity > 0:
        return Decimal(booking.billing_quantity)
    return Decimal(0)


def release_booking(db: Session, booking: Booking, job: JobLog | None = None) -> None:
    """Mark the trip billed, record engine hours on powered machines, and free its resources."""
    already_billed = booking.status == "billed"
    booking.status = "billed"
    hours = Decimal(0) if already_billed else worked_hours_for(booking, job)
    for machine_id in {booking.machine_id, booking.implement_id} - {None}:
        machine = db.get(Machine, machine_id)
        if machine:
            machine.status = "available"
            if machine.has_engine and hours > 0:
                machine.engine_hours = Decimal(machine.engine_hours or 0) + hours
    if booking.operator_id:
        operator = db.get(Operator, booking.operator_id)
        if operator:
            operator.status = "active"


@router.post("/invoices", response_model=InvoiceCreateResult, status_code=201)
def create_invoice(body: InvoiceIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    """Create an invoice for a trip, optionally closing the booking (releasing its resources)
    and recording an immediate cash/UPI/bank payment."""
    booking = db.get(Booking, body.booking_id)
    if not booking:
        raise HTTPException(404, "No such booking")
    if booking.farmer_id is None:
        raise HTTPException(422, "This booking has no farmer attached")
    if db.scalar(select(Invoice.id).where(Invoice.booking_id == booking.id)):
        raise HTTPException(409, "An invoice already exists for this booking")
    if body.discount_paise > body.gross_paise:
        raise HTTPException(422, "discount_paise cannot be more than gross_paise")

    amount = body.gross_paise - body.discount_paise
    invoice = Invoice(farmer_id=booking.farmer_id, booking_id=booking.id, gross_paise=body.gross_paise,
                      discount_paise=body.discount_paise, amount_paise=amount, description=body.description)
    db.add(invoice)
    db.flush()  # assign invoice.id so the payment (if any) can reference it

    # Alongside the farmer's bill, record what the operator is owed for this trip.
    job = db.scalar(select(JobLog).where(JobLog.booking_id == booking.id))
    operator_bill = operator_bill_for(db, booking, job)
    if operator_bill is not None:
        db.add(operator_bill)

    collected = 0
    if body.collect_now and amount > 0:
        db.add(Payment(invoice_id=invoice.id, amount_paise=amount, method=body.method or "cash",
                       recorded_by=user.id))
        collected = amount

    if body.complete_booking:
        release_booking(db, booking, job)

    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        constraint = getattr(getattr(e.orig, "diag", None), "constraint_name", "") or ""
        raise HTTPException(409, f"Invoice rejected by the database ({constraint or 'constraint'})")
    invalidate_admin_cache()
    db.refresh(invoice)
    return InvoiceCreateResult(invoice=InvoiceOut.model_validate(invoice), balance_paise=amount - collected,
                               collected_paise=collected, booking_status=booking.status)


@router.post("/invoices/from-job/{job_id}", response_model=InvoiceOut, status_code=201)
def invoice_from_job(job_id: int, body: FromJobIn | None = None, db: Session = Depends(get_db)):
    job = db.get(JobLog, job_id)
    if not job:
        raise HTTPException(404, "No such job log")
    booking = db.get(Booking, job.booking_id)
    if not booking:
        raise HTTPException(404, "No such booking")
    if job.finished_at is None:
        raise HTTPException(409, "The job is not finished yet")
    if db.scalar(select(Invoice.id).where(Invoice.booking_id == booking.id)):
        raise HTTPException(409, "An invoice already exists for this booking")

    gross = body.gross_paise if body and body.gross_paise is not None else gross_from_job(db, job, booking)
    discount = body.discount_paise if body and body.discount_paise is not None else 0
    if discount > gross:
        raise HTTPException(422, "discount_paise cannot be more than gross_paise")
    invoice = Invoice(farmer_id=booking.farmer_id, booking_id=booking.id, gross_paise=gross,
                      discount_paise=discount, amount_paise=gross - discount,
                      description=body.description if body else None)
    db.add(invoice)

    # Alongside the farmer's bill, record what the operator is owed for this trip.
    operator_bill = operator_bill_for(db, booking, job)
    if operator_bill is not None:
        db.add(operator_bill)

    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        constraint = getattr(getattr(e.orig, "diag", None), "constraint_name", "") or ""
        raise HTTPException(409, f"Invoice rejected by the database ({constraint or 'constraint'})")
    db.refresh(invoice)
    return invoice


@router.post("/payments", response_model=PaymentResult, status_code=201)
def add_payment(body: PaymentIn, user: Profile = Depends(staff), db: Session = Depends(get_db)):
    balance = balance_of(db, body.invoice_id)
    if balance is None:
        raise HTTPException(404, "No such invoice")
    if body.amount_paise > balance:
        raise HTTPException(409, f"Payment exceeds the balance of {balance} paise")
    payment = Payment(invoice_id=body.invoice_id, amount_paise=body.amount_paise, method=body.method,
                      recorded_by=user.id)
    db.add(payment)
    db.commit()
    db.refresh(payment)
    return PaymentResult(payment=PaymentOut.model_validate(payment),
                         balance_paise=balance_of(db, body.invoice_id) or 0)


@router.get("/operator-bills", response_model=list[OperatorBillOut])
def list_operator_bills(
    operator_id: int | None = None,
    status: str | None = None,
    db: Session = Depends(get_db),
):
    """Operator payables — what the agency owes each operator per billed trip, newest first."""
    sql, params = OPERATOR_BILLS, {}
    clauses = []
    if operator_id is not None:
        clauses.append("ob.operator_id = :operator_id")
        params["operator_id"] = operator_id
    if status is not None:
        clauses.append("ob.status = :status")
        params["status"] = status
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY ob.created_at DESC"
    rows = db.execute(text(sql), params).mappings().all()
    return [OperatorBillOut(**r) for r in rows]


@router.post("/operator-bills/{bill_id}/pay", response_model=OperatorBillOut)
def pay_operator_bill(bill_id: int, db: Session = Depends(get_db)):
    """Settle an operator payable (mark it paid)."""
    bill = db.get(OperatorBilling, bill_id)
    if bill is None:
        raise HTTPException(404, "No such operator bill")
    if bill.status == "paid":
        raise HTTPException(409, "This operator bill is already paid")
    bill.status = "paid"
    bill.paid_at = datetime.now(timezone.utc)
    db.commit()
    result = fetch_operator_bill(db, bill_id)
    if result is None:
        raise HTTPException(404, "No such operator bill")
    return result
