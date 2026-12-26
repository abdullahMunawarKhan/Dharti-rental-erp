"""Billing (the khata): invoices, the balance view, and payments.

Staff-only. Reads/writes go through FastAPI, which connects as the table owner (bypasses RLS).
The live paid/due figures come from the `v_invoice_balances` view; note the view names the outstanding
amount `due_paise`, which this API exposes as `balance_paise`.
"""
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import Booking, Profile
from ..models_ops import Invoice, JobLog, Payment
from ..security import require

router = APIRouter(tags=["billing"], dependencies=[Depends(require("owner", "staff"))])
staff = require("owner", "staff")

# service -> (app_settings rate key, quantity measured from the job log)
RATES = {
    "rotavator": ("rotavator_rate_paise", "hours"),
    "seed_drill": ("seed_drill_rate_paise", "acres"),
    "harvester": ("harvester_rate_paise", "acres"),
    "straw_reaper": ("straw_reaper_rate_paise", "acres"),
}
BALANCES = "SELECT id, farmer_id, booking_id, tool_rental_id, amount_paise, paid_paise, due_paise, created_at FROM public.v_invoice_balances"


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
    booking_id: int | None
    tool_rental_id: int | None
    amount_paise: int
    paid_paise: int
    balance_paise: int  # the view's due_paise
    created_at: datetime


class FromJobIn(BaseModel):
    gross_paise: int | None = Field(default=None, ge=0)
    discount_paise: int | None = Field(default=None, ge=0)
    description: str | None = None


class PaymentIn(BaseModel):
    invoice_id: int
    amount_paise: int = Field(gt=0)
    method: str = Field(pattern="^(cash|upi)$")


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


def balance_of(db: Session, invoice_id: int) -> int | None:
    """Outstanding amount from the view, or None if the invoice does not exist."""
    row = db.execute(text(f"{BALANCES} WHERE id = :id"), {"id": invoice_id}).mappings().first()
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


@router.get("/invoices", response_model=list[InvoiceBalanceOut])
def list_invoices(farmer_id: int | None = None, unpaid: bool = False, db: Session = Depends(get_db)):
    sql, params = BALANCES, {}
    clauses = []
    if farmer_id is not None:
        clauses.append("farmer_id = :farmer_id")
        params["farmer_id"] = farmer_id
    if unpaid:
        clauses.append("due_paise > 0")
    if clauses:
        sql += " WHERE " + " AND ".join(clauses)
    sql += " ORDER BY created_at DESC"
    rows = db.execute(text(sql), params).mappings().all()
    return [InvoiceBalanceOut(**{**r, "balance_paise": r["due_paise"]}) for r in rows]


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
