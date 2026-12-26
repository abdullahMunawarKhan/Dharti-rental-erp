"""Owner/Admin console endpoints (/admin/*).

Strictly additive and read-only for the dashboard, financials, fleet health, and reports screens.
All reads execute through FastAPI (table owner connection) and require owner or staff role.
Money is integer paise everywhere. Dates are evaluated in Asia/Kolkata (IST).
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import Booking, Call, Farmer, Machine, Profile, Village
from ..models_ops import DieselLog, Invoice, Repair, SpareUsage
from ..security import require

router = APIRouter(prefix="/admin", tags=["admin"])

IST = timezone(timedelta(hours=5, minutes=30))
DIESEL_PRICE_KEY = "diesel_price_per_litre_paise"
BALANCES = "public.v_invoice_balances"

MACHINE_TYPE_LABELS = {
    "tractor": "Tractor + Rotavator",
    "rotavator": "Rotavator",
    "seed_drill": "Seed Drill",
    "harvester": "Combine Harvester",
    "straw_reaper": "Straw Reaper",
}


def _int(value) -> int:
    return int(value or 0)


def _diesel_price(db: Session) -> Decimal:
    try:
        return setting(db, DIESEL_PRICE_KEY)
    except KeyError:
        return Decimal(0)


def _ist_bounds(now_ist: datetime):
    today = now_ist.date()
    start_today = datetime(today.year, today.month, today.day, tzinfo=IST)
    start_week = start_today - timedelta(days=6)
    start_month = datetime(today.year, today.month, 1, tzinfo=IST)
    return today, start_today, start_week, start_month


def _next_emi_date(today: date) -> str:
    if today.day <= 5:
        return date(today.year, today.month, 5).isoformat()
    if today.month == 12:
        return date(today.year + 1, 1, 5).isoformat()
    return date(today.year, today.month + 1, 5).isoformat()


# ---------------------------------------------------------------------------
# Phase 2: GET /admin/dashboard
# ---------------------------------------------------------------------------

class OwnerOut(BaseModel):
    name: str
    role: str
    villages: int
    farmers: int


class TodayCountsOut(BaseModel):
    available: int
    inProgress: int
    underRepair: int
    bookings: int
    missedCalls: int
    recovered: int


class RevenueOut(BaseModel):
    today: int
    week: int
    month: int


class NetProfitOut(BaseModel):
    today: int
    month: int
    margin: int


class MachineProfitOut(BaseModel):
    id: str
    name: str
    type: str
    hours: float
    revenue: int
    diesel: int
    repairs: int
    spares: int
    net: int


class KhataDueOut(BaseModel):
    village: str
    farmers: int
    amount: int
    ageDays: int


class EmiOut(BaseModel):
    id: str
    name: str
    amount: int
    dueAt: str
    status: str


class SubsidyStageOut(BaseModel):
    name: str
    done: bool


class SubsidyOut(BaseModel):
    machine: str
    scheme: str
    total: int
    sanctioned: int
    percent: int
    stages: list[SubsidyStageOut]


class AdminDashboardOut(BaseModel):
    owner: OwnerOut
    todayCounts: TodayCountsOut
    revenue: RevenueOut
    netProfit: NetProfitOut
    netProfitPerMachine: list[MachineProfitOut]
    khataDues: list[KhataDueOut]
    emis: list[EmiOut]
    subsidy: SubsidyOut


@router.get("/dashboard", response_model=AdminDashboardOut)
def admin_dashboard(
    user: Profile = Depends(require("owner", "staff")),
    db: Session = Depends(get_db),
):
    now_ist = datetime.now(IST)
    today, start_today, start_week, start_month = _ist_bounds(now_ist)
    price = _diesel_price(db)

    # --- Owner & headline counts ------------------------------------------
    village_count = _int(db.scalar(select(func.count()).select_from(Village)))
    farmer_count = _int(db.scalar(select(func.count()).select_from(Farmer)))

    machines = db.scalars(select(Machine).order_by(Machine.id)).all()
    in_progress_rows = db.execute(
        select(Booking.machine_id, Booking.implement_id).where(Booking.status == "in_progress")
    ).all()
    busy_ids = {mid for pair in in_progress_rows for mid in pair if mid is not None}

    under_repair_count = sum(1 for m in machines if m.status == "under_repair")
    in_progress_count = len([m for m in machines if m.id in busy_ids and m.status != "under_repair"])
    available_count = sum(1 for m in machines if m.status == "available" and m.id not in busy_ids)

    today_bookings = _int(
        db.scalar(
            text(
                "SELECT COUNT(*) FROM public.bookings "
                "WHERE preferred_date = :d OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = :d"
            ),
            {"d": today},
        )
    )
    missed_calls = _int(
        db.scalar(select(func.count()).select_from(Call).where(Call.status == "callback_needed"))
    )
    recovered_calls = _int(
        db.scalar(select(func.count()).select_from(Call).where(Call.status == "booked"))
    )

    # --- Revenue & expenses (IST today / 7-day / month) -------------------
    def _sum_invoices(since: datetime) -> int:
        return _int(
            db.scalar(
                select(func.coalesce(func.sum(Invoice.amount_paise), 0)).where(Invoice.created_at >= since)
            )
        )

    def _sum_diesel(since: datetime) -> int:
        litres = db.scalar(
            select(func.coalesce(func.sum(DieselLog.litres), 0)).where(DieselLog.logged_at >= since)
        ) or Decimal(0)
        return _int(Decimal(litres) * price)

    def _sum_repairs(since: datetime) -> int:
        return _int(
            db.scalar(
                select(func.coalesce(func.sum(Repair.cost_paise), 0)).where(Repair.repaired_at >= since)
            )
        )

    def _sum_spares(since: datetime) -> int:
        return _int(
            db.scalar(
                select(func.coalesce(func.sum(SpareUsage.cost_paise), 0))
                .join(Repair, Repair.id == SpareUsage.repair_id)
                .where(Repair.repaired_at >= since)
            )
        )

    rev_today = _sum_invoices(start_today)
    rev_week = _sum_invoices(start_week)
    rev_month = _sum_invoices(start_month)

    cost_today = _sum_diesel(start_today) + _sum_repairs(start_today) + _sum_spares(start_today)
    cost_month = _sum_diesel(start_month) + _sum_repairs(start_month) + _sum_spares(start_month)
    net_today = rev_today - cost_today
    net_month = rev_month - cost_month
    margin = round((net_month / rev_month) * 100) if rev_month > 0 else 0

    # --- Net profit per machine (this month) ------------------------------
    rev_by_machine = {
        mid: _int(total)
        for mid, total in db.execute(
            text(
                "SELECT b.machine_id, COALESCE(SUM(i.amount_paise), 0) "
                "FROM public.invoices i JOIN public.bookings b ON b.id = i.booking_id "
                "WHERE b.machine_id IS NOT NULL AND i.created_at >= :since "
                "GROUP BY b.machine_id"
            ),
            {"since": start_month},
        ).all()
    }
    diesel_by_machine = {
        mid: _int(Decimal(litres) * price)
        for mid, litres in db.execute(
            select(DieselLog.machine_id, func.coalesce(func.sum(DieselLog.litres), 0))
            .where(DieselLog.logged_at >= start_month)
            .group_by(DieselLog.machine_id)
        ).all()
    }
    repair_by_machine = {
        mid: _int(total)
        for mid, total in db.execute(
            select(Repair.machine_id, func.coalesce(func.sum(Repair.cost_paise), 0))
            .where(Repair.machine_id.is_not(None), Repair.repaired_at >= start_month)
            .group_by(Repair.machine_id)
        ).all()
    }
    spares_by_machine = {
        mid: _int(total)
        for mid, total in db.execute(
            select(Repair.machine_id, func.coalesce(func.sum(SpareUsage.cost_paise), 0))
            .join(SpareUsage, SpareUsage.repair_id == Repair.id)
            .where(Repair.machine_id.is_not(None), Repair.repaired_at >= start_month)
            .group_by(Repair.machine_id)
        ).all()
    }
    hours_by_machine = {
        mid: float(hrs or 0)
        for mid, hrs in db.execute(
            text(
                "SELECT b.machine_id, COALESCE(SUM(j.end_hours - j.start_hours), 0) "
                "FROM public.job_logs j JOIN public.bookings b ON b.id = j.booking_id "
                "WHERE b.machine_id IS NOT NULL AND j.end_hours IS NOT NULL "
                "AND j.started_at >= :since "
                "GROUP BY b.machine_id"
            ),
            {"since": start_month},
        ).all()
    }

    net_profit_per_machine = []
    for m in machines:
        rev = rev_by_machine.get(m.id, 0)
        dsl = diesel_by_machine.get(m.id, 0)
        rep = repair_by_machine.get(m.id, 0)
        spr = spares_by_machine.get(m.id, 0)
        logged_hrs = hours_by_machine.get(m.id, 0.0)
        display_hrs = round(logged_hrs if logged_hrs > 0 else float(m.engine_hours or 0), 1)
        net_profit_per_machine.append(
            MachineProfitOut(
                id=f"M-{m.id:02d}",
                name=m.name,
                type=MACHINE_TYPE_LABELS.get(m.type, m.type.replace("_", " ").title()),
                hours=display_hrs,
                revenue=rev,
                diesel=dsl,
                repairs=rep,
                spares=spr,
                net=rev - dsl - rep - spr,
            )
        )

    # --- Khata dues by village --------------------------------------------
    khata_rows = db.execute(
        text(
            "SELECT COALESCE(vl.name, 'Unassigned') AS village, "
            "COUNT(DISTINCT v.farmer_id) AS farmers, "
            "COALESCE(SUM(v.due_paise), 0) AS amount, "
            "COALESCE(MAX(GREATEST(0, EXTRACT(DAY FROM (NOW() - v.created_at))::int)), 0) AS age_days "
            f"FROM {BALANCES} v "
            "LEFT JOIN public.bookings b ON b.id = v.booking_id "
            "JOIN public.farmers f ON f.id = v.farmer_id "
            "LEFT JOIN public.villages vl ON vl.id = COALESCE(b.village_id, f.village_id) "
            "WHERE v.due_paise > 0 "
            "GROUP BY COALESCE(vl.name, 'Unassigned') "
            "ORDER BY amount DESC"
        )
    ).all()
    khata_dues = [
        KhataDueOut(
            village=row.village,
            farmers=_int(row.farmers),
            amount=_int(row.amount),
            ageDays=_int(row.age_days),
        )
        for row in khata_rows
    ]

    # --- EMIs (derived from machines.loan_emi_paise) ----------------------
    due_date = _next_emi_date(today)
    emis = [
        EmiOut(
            id=f"EMI-{m.id}",
            name=f"{m.name} Loan",
            amount=_int(m.loan_emi_paise),
            dueAt=due_date,
            status="due",
        )
        for m in machines
        if _int(m.loan_emi_paise) > 0
    ]

    # --- Subsidy (derived from machines.subsidy_percent / subsidy_status) -
    subsidy_machine = next((m for m in machines if float(m.subsidy_percent or 0) > 0), None)
    if subsidy_machine:
        pct = round(float(subsidy_machine.subsidy_percent or 0))
        st = subsidy_machine.subsidy_status or "pending"
        # Schema does not store total machine cost; display sanctioned % cleanly.
        subsidy = SubsidyOut(
            machine=subsidy_machine.name,
            scheme="State Farm Mechanisation Scheme",
            total=0,
            sanctioned=0,
            percent=pct,
            stages=[
                SubsidyStageOut(name="Applied", done=st in ("pending", "approved", "received")),
                SubsidyStageOut(name="Verified", done=st in ("approved", "received")),
                SubsidyStageOut(name="Credited", done=st == "received"),
            ],
        )
    else:
        subsidy = SubsidyOut(
            machine="No active subsidy",
            scheme="State Farm Mechanisation Scheme",
            total=0,
            sanctioned=0,
            percent=0,
            stages=[
                SubsidyStageOut(name="Applied", done=False),
                SubsidyStageOut(name="Verified", done=False),
                SubsidyStageOut(name="Credited", done=False),
            ],
        )

    return AdminDashboardOut(
        owner=OwnerOut(
            name=user.name,
            role="Owner / Admin" if user.role == "owner" else "Staff",
            villages=village_count,
            farmers=farmer_count,
        ),
        todayCounts=TodayCountsOut(
            available=available_count,
            inProgress=in_progress_count,
            underRepair=under_repair_count,
            bookings=today_bookings,
            missedCalls=missed_calls,
            recovered=recovered_calls,
        ),
        revenue=RevenueOut(today=rev_today, week=rev_week, month=rev_month),
        netProfit=NetProfitOut(today=net_today, month=net_month, margin=margin),
        netProfitPerMachine=net_profit_per_machine,
        khataDues=khata_dues,
        emis=emis,
        subsidy=subsidy,
    )
