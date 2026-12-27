"""Owner/Admin console endpoints (/admin/*).

Strictly additive and read-only for the dashboard, financials, fleet health, and reports screens.
All reads execute through FastAPI (table owner connection) and require owner or staff role.
Money is integer paise everywhere. Dates are evaluated in Asia/Kolkata (IST).
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import threading
import time

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, select, text
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import ACTIVE, Booking, Machine, Operator, Profile
from ..models_ops import Breakdown, DieselLog, Invoice, JobLog, Payment, SparePart
from ..security import require

router = APIRouter(prefix="/admin", tags=["admin"])

IST = timezone(timedelta(hours=5, minutes=30))
DIESEL_PRICE_KEY = "diesel_price_per_litre_paise"
BALANCES = "public.v_invoice_balances"

# Short in-process TTL cache for read-only aggregates (/admin/dashboard, /admin/reports).
# Prevents repeat loads from re-running multi-query aggregations against Supabase.
_CACHE_TTL_SECONDS = 15.0
_cache_lock = threading.Lock()
_response_cache: dict[str, tuple[float, object]] = {}


def _cache_get(key: str):
    now = time.monotonic()
    with _cache_lock:
        entry = _response_cache.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if now >= expires_at:
            _response_cache.pop(key, None)
            return None
        return value


def _cache_set(key: str, value: object, ttl: float = _CACHE_TTL_SECONDS) -> None:
    with _cache_lock:
        _response_cache[key] = (time.monotonic() + ttl, value)


def invalidate_admin_cache(key: str | None = None) -> None:
    """Drop one cached admin aggregate or clear the entire admin cache."""
    with _cache_lock:
        if key is None:
            _response_cache.clear()
        else:
            _response_cache.pop(key, None)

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
    operatorPayables: int    # outstanding (due) amount owed to operators, all-time
    operatorCostMonth: int   # operator wage cost accrued this month (already in `month`)


class ServiceRevenueOut(BaseModel):
    service: str
    unit: str        # hours | acres | days
    quantity: float  # billed quantity this month (bookings.billing_quantity)
    revenue: int     # invoiced amount this month


class OperatorPayableRowOut(BaseModel):
    id: str
    operator: str
    service: str
    basis: str       # e.g. "4 hrs" (hourly) or "2 days" (per-acre, 12 hrs = 1 day)
    amount: int
    status: str      # due | paid
    date: str


class OperatorPayablesOut(BaseModel):
    due: int
    paid: int
    count: int
    rows: list[OperatorPayableRowOut]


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
    operatorPayables: OperatorPayablesOut
    revenueByService: list[ServiceRevenueOut]


@router.get("/dashboard", response_model=AdminDashboardOut)
def admin_dashboard(
    user: Profile = Depends(require("owner", "staff")),
    db: Session = Depends(get_db),
):
    owner_name = user.name
    owner_role = "Owner / Admin" if user.role == "owner" else "Staff"

    cached = _cache_get("dashboard")
    if cached is not None:
        return cached.model_copy(
            update={"owner": cached.owner.model_copy(update={"name": owner_name, "role": owner_role})}
        )

    now_ist = datetime.now(IST)
    today, start_today, start_week, start_month = _ist_bounds(now_ist)

    # Headline counts + the diesel price, in a single round trip.
    head = db.execute(
        text(
            "SELECT "
            "(SELECT COUNT(*) FROM public.villages) AS villages, "
            "(SELECT COUNT(*) FROM public.farmers) AS farmers, "
            "(SELECT COUNT(*) FROM public.bookings "
            " WHERE preferred_date = :d "
            "    OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = :d) AS today_bookings, "
            "(SELECT COUNT(*) FROM public.calls WHERE status = 'callback_needed') AS missed_calls, "
            "(SELECT COUNT(*) FROM public.calls WHERE status = 'booked') AS recovered_calls, "
            "(SELECT value_num FROM public.app_settings WHERE key = :price_key) AS diesel_price"
        ),
        {"d": today, "price_key": DIESEL_PRICE_KEY},
    ).mappings().one()
    village_count = _int(head["villages"])
    farmer_count = _int(head["farmers"])
    today_bookings = _int(head["today_bookings"])
    missed_calls = _int(head["missed_calls"])
    recovered_calls = _int(head["recovered_calls"])
    price = Decimal(head["diesel_price"]) if head["diesel_price"] is not None else Decimal(0)

    # --- Revenue & expenses (IST today / 7-day / month), one statement -----
    money = db.execute(
        text(
            "SELECT "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.invoices WHERE created_at >= :start_today) AS rev_today, "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.invoices WHERE created_at >= :start_week) AS rev_week, "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.invoices WHERE created_at >= :start_month) AS rev_month, "
            "(SELECT COALESCE(SUM(litres), 0) FROM public.diesel_logs WHERE logged_at >= :start_today) AS diesel_today, "
            "(SELECT COALESCE(SUM(litres), 0) FROM public.diesel_logs WHERE logged_at >= :start_month) AS diesel_month, "
            "(SELECT COALESCE(SUM(cost_paise), 0) FROM public.repairs WHERE repaired_at >= :start_today) AS repairs_today, "
            "(SELECT COALESCE(SUM(cost_paise), 0) FROM public.repairs WHERE repaired_at >= :start_month) AS repairs_month, "
            "(SELECT COALESCE(SUM(su.cost_paise), 0) FROM public.spare_usage su "
            " JOIN public.repairs r ON r.id = su.repair_id WHERE r.repaired_at >= :start_today) AS spares_today, "
            "(SELECT COALESCE(SUM(su.cost_paise), 0) FROM public.spare_usage su "
            " JOIN public.repairs r ON r.id = su.repair_id WHERE r.repaired_at >= :start_month) AS spares_month, "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE created_at >= :start_today) AS op_today, "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE created_at >= :start_month) AS op_month"
        ),
        {"start_today": start_today, "start_week": start_week, "start_month": start_month},
    ).mappings().one()

    rev_today = _int(money["rev_today"])
    rev_week = _int(money["rev_week"])
    rev_month = _int(money["rev_month"])
    # Operator wage cost (from operator_billing): accrued when a trip is billed.
    operator_cost_today = _int(money["op_today"])
    operator_cost_month = _int(money["op_month"])

    cost_today = (
        _int(Decimal(money["diesel_today"] or 0) * price)
        + _int(money["repairs_today"])
        + _int(money["spares_today"])
        + operator_cost_today
    )
    cost_month = (
        _int(Decimal(money["diesel_month"] or 0) * price)
        + _int(money["repairs_month"])
        + _int(money["spares_month"])
        + operator_cost_month
    )
    net_today = rev_today - cost_today
    net_month = rev_month - cost_month
    margin = round((net_month / rev_month) * 100) if rev_month > 0 else 0

    # --- Machines + this-month rollups + live busy flag, one statement ----
    machine_rows = db.execute(
        text(
            "WITH "
            "rev AS (SELECT b.machine_id AS mid, COALESCE(SUM(i.amount_paise), 0) AS v "
            "  FROM public.invoices i JOIN public.bookings b ON b.id = i.booking_id "
            "  WHERE b.machine_id IS NOT NULL AND i.created_at >= :m GROUP BY b.machine_id), "
            "dsl AS (SELECT machine_id AS mid, COALESCE(SUM(litres), 0) AS l "
            "  FROM public.diesel_logs WHERE logged_at >= :m GROUP BY machine_id), "
            "rep AS (SELECT machine_id AS mid, COALESCE(SUM(cost_paise), 0) AS v "
            "  FROM public.repairs WHERE machine_id IS NOT NULL AND repaired_at >= :m GROUP BY machine_id), "
            "spr AS (SELECT r.machine_id AS mid, COALESCE(SUM(su.cost_paise), 0) AS v "
            "  FROM public.spare_usage su JOIN public.repairs r ON r.id = su.repair_id "
            "  WHERE r.machine_id IS NOT NULL AND r.repaired_at >= :m GROUP BY r.machine_id), "
            "hrs AS (SELECT b.machine_id AS mid, "
            "  COALESCE(SUM(CASE "
            "    WHEN j.end_hours IS NOT NULL AND j.end_hours > j.start_hours THEN j.end_hours - j.start_hours "
            "    WHEN b.status IN ('done', 'billed') AND b.estimated_hours IS NOT NULL THEN b.estimated_hours "
            "    ELSE 0 END), 0) AS h "
            "  FROM public.bookings b LEFT JOIN public.job_logs j ON j.booking_id = b.id "
            "  WHERE b.machine_id IS NOT NULL "
            "    AND COALESCE(j.started_at, b.updated_at, b.created_at) >= :m "
            "  GROUP BY b.machine_id) "
            "SELECT m.id, m.name, m.type, m.engine_hours, m.status, m.loan_emi_paise, "
            "  m.subsidy_percent, m.subsidy_status, "
            "  COALESCE(rev.v, 0) AS revenue, COALESCE(dsl.l, 0) AS litres, "
            "  COALESCE(rep.v, 0) AS repairs, COALESCE(spr.v, 0) AS spares, "
            "  COALESCE(hrs.h, 0) AS hours, "
            "  EXISTS (SELECT 1 FROM public.bookings b2 WHERE b2.status = 'in_progress' "
            "          AND (b2.machine_id = m.id OR b2.implement_id = m.id)) AS busy "
            "FROM public.machines m "
            "LEFT JOIN rev ON rev.mid = m.id "
            "LEFT JOIN dsl ON dsl.mid = m.id "
            "LEFT JOIN rep ON rep.mid = m.id "
            "LEFT JOIN spr ON spr.mid = m.id "
            "LEFT JOIN hrs ON hrs.mid = m.id "
            "ORDER BY m.id"
        ),
        {"m": start_month},
    ).mappings().all()

    busy_ids = {r["id"] for r in machine_rows if r["busy"]}
    under_repair_count = sum(1 for r in machine_rows if r["status"] == "under_repair")
    in_progress_count = sum(1 for r in machine_rows if r["id"] in busy_ids and r["status"] != "under_repair")
    available_count = sum(1 for r in machine_rows if r["status"] == "available" and r["id"] not in busy_ids)

    net_profit_per_machine = []
    for r in machine_rows:
        rev = _int(r["revenue"])
        dsl = _int(Decimal(r["litres"] or 0) * price)
        rep = _int(r["repairs"])
        spr = _int(r["spares"])
        logged_hrs = float(r["hours"] or 0)
        display_hrs = round(logged_hrs if logged_hrs > 0 else float(r["engine_hours"] or 0), 1)
        net_profit_per_machine.append(
            MachineProfitOut(
                id=f"M-{r['id']:02d}",
                name=r["name"],
                type=MACHINE_TYPE_LABELS.get(r["type"], (r["type"] or "").replace("_", " ").title()),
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
            id=f"EMI-{r['id']}",
            name=f"{r['name']} Loan",
            amount=_int(r["loan_emi_paise"]),
            dueAt=due_date,
            status="due",
        )
        for r in machine_rows
        if _int(r["loan_emi_paise"]) > 0
    ]

    # --- Subsidy (derived from machines.subsidy_percent / subsidy_status) -
    subsidy_machine = next((r for r in machine_rows if float(r["subsidy_percent"] or 0) > 0), None)
    if subsidy_machine:
        pct = round(float(subsidy_machine["subsidy_percent"] or 0))
        st = subsidy_machine["subsidy_status"] or "pending"
        # Schema does not store total machine cost; display sanctioned % cleanly.
        subsidy = SubsidyOut(
            machine=subsidy_machine["name"],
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

    # --- Operator payables (from operator_billing) ------------------------
    ob_tot = db.execute(
        text(
            "SELECT "
            "COALESCE(SUM(amount_paise) FILTER (WHERE status = 'due'), 0) AS due, "
            "COALESCE(SUM(amount_paise) FILTER (WHERE status = 'paid'), 0) AS paid, "
            "COUNT(*) AS cnt FROM public.operator_billing"
        )
    ).mappings().one()
    operator_due = _int(ob_tot["due"])
    operator_paid = _int(ob_tot["paid"])
    operator_count = _int(ob_tot["cnt"])

    ob_rows = db.execute(
        text(
            "SELECT ob.id, COALESCE(o.name, 'Operator') AS operator, ob.service, ob.unit, ob.quantity, "
            "ob.amount_paise, ob.status, ob.work_date "
            "FROM public.operator_billing ob "
            "LEFT JOIN public.operators o ON o.id = ob.operator_id "
            "ORDER BY (ob.status = 'due') DESC, ob.work_date DESC, ob.id DESC LIMIT 20"
        )
    ).mappings().all()
    operator_rows = []
    for r in ob_rows:
        qty = float(r["quantity"] or 0)
        unit = r["unit"] or "hours"
        basis = f"{qty:g} days" if unit == "days" else f"{qty:g} hrs"
        operator_rows.append(
            OperatorPayableRowOut(
                id=f"OB-{int(r['id']):03d}",
                operator=r["operator"],
                service=SERVICE_LABELS.get(r["service"], (r["service"] or "Service").replace("_", " ").title()),
                basis=basis,
                amount=_int(r["amount_paise"]),
                status=r["status"] or "due",
                date=r["work_date"].isoformat() if r["work_date"] else "",
            )
        )
    operator_payables = OperatorPayablesOut(
        due=operator_due, paid=operator_paid, count=operator_count, rows=operator_rows
    )

    # --- Revenue by service (bookings.billing_quantity) -------------------
    svc_rows = db.execute(
        text(
            "SELECT COALESCE(b.service, CASE WHEN i.tool_rental_id IS NOT NULL THEN 'small_tool' END) AS service, "
            "COALESCE(SUM(b.billing_quantity), 0) AS quantity, "
            "COALESCE(SUM(i.amount_paise), 0) AS revenue "
            "FROM public.invoices i "
            "LEFT JOIN public.bookings b ON b.id = i.booking_id "
            "WHERE i.created_at >= :since "
            "GROUP BY 1 ORDER BY revenue DESC"
        ),
        {"since": start_month},
    ).mappings().all()
    revenue_by_service = []
    for r in svc_rows:
        svc = r["service"] or "service"
        unit = "hours" if svc == "rotavator" else ("days" if svc == "small_tool" else "acres")
        revenue_by_service.append(
            ServiceRevenueOut(
                service=SERVICE_LABELS.get(svc, svc.replace("_", " ").title()),
                unit=unit,
                quantity=round(float(r["quantity"] or 0), 2),
                revenue=_int(r["revenue"]),
            )
        )

    result = AdminDashboardOut(
        owner=OwnerOut(
            name=owner_name,
            role=owner_role,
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
        netProfit=NetProfitOut(
            today=net_today,
            month=net_month,
            margin=margin,
            operatorPayables=operator_due,
            operatorCostMonth=operator_cost_month,
        ),
        netProfitPerMachine=net_profit_per_machine,
        khataDues=khata_dues,
        emis=emis,
        subsidy=subsidy,
        operatorPayables=operator_payables,
        revenueByService=revenue_by_service,
    )
    _cache_set("dashboard", result)
    return result


# ---------------------------------------------------------------------------
# Phase 3: GET /admin/financials
# ---------------------------------------------------------------------------

SERVICE_LABELS = {
    "rotavator": "Tractor + Rotavator",
    "seed_drill": "Seed Drill",
    "harvester": "Combine Harvester",
    "straw_reaper": "Straw Reaper",
    "small_tool": "Small Tools",
}


class FinancialSummaryOut(BaseModel):
    invoiced: int
    collected: int
    outstanding: int
    payroll: int


class FinancialInvoiceOut(BaseModel):
    id: str
    farmer: str
    village: str
    service: str
    basis: str
    amount: int
    mode: str
    status: str
    date: str


class PaymentModeOut(BaseModel):
    mode: str
    count: int
    amount: int


class PayrollOut(BaseModel):
    id: str
    name: str
    role: str
    shift: str
    jobs: int
    rate: int
    overtime: int
    net: int
    status: str


class AdminFinancialsOut(BaseModel):
    summary: FinancialSummaryOut
    invoices: list[FinancialInvoiceOut]
    modes: list[PaymentModeOut]
    payroll: list[PayrollOut]


def _basis(service, *, hours, acres, tool_days) -> str:
    """The 'what the bill is for' cell: hours, acres or rental days, whichever the service uses."""
    if service == "small_tool":
        if not tool_days:
            return "—"
        return "1 day" if round(tool_days) == 1 else f"{tool_days:g} days"
    if service == "rotavator" and hours is not None:
        return f"{hours:g} hrs"
    if acres is not None:
        return f"{acres:g} acres"
    if hours is not None:
        return f"{hours:g} hrs"
    return "—"


@router.get("/financials", response_model=AdminFinancialsOut)
def admin_financials(
    user: Profile = Depends(require("owner", "staff")),
    db: Session = Depends(get_db),
):
    now_ist = datetime.now(IST)
    _today, _start_today, _start_week, start_month = _ist_bounds(now_ist)

    invoiced = _int(
        db.scalar(
            select(func.coalesce(func.sum(Invoice.amount_paise), 0)).where(Invoice.created_at >= start_month)
        )
    )
    collected = _int(
        db.scalar(
            select(func.coalesce(func.sum(Payment.amount_paise), 0)).where(Payment.paid_at >= start_month)
        )
    )
    outstanding = _int(db.scalar(text(f"SELECT COALESCE(SUM(due_paise), 0) FROM {BALANCES}")))

    # Payroll: operator hours logged this month x their hourly rate (there is no payroll table).
    payroll_rows = db.execute(
        select(
            Operator.id,
            Operator.name,
            Operator.hourly_rate_paise,
            func.count(JobLog.id),
            func.coalesce(
                func.sum(func.coalesce(JobLog.end_hours, JobLog.start_hours) - JobLog.start_hours), 0
            ),
        )
        .select_from(Operator)
        .outerjoin(JobLog, and_(JobLog.operator_id == Operator.id, JobLog.started_at >= start_month))
        .group_by(Operator.id)
        .order_by(Operator.name)
    ).all()
    payroll = []
    payroll_total = 0
    for oid, name, rate, jobs, hours in payroll_rows:
        net = int(round(float(hours or 0) * _int(rate)))
        payroll_total += net
        payroll.append(
            PayrollOut(
                id=f"OP-{oid:02d}",
                name=name,
                role="Operator",
                shift="Day",
                jobs=_int(jobs),
                rate=_int(rate),
                overtime=0,
                net=net,
                status="due",
            )
        )

    # Invoices with the farmer, village, service, billed basis and paid-to-date.
    inv_rows = db.execute(
        text(
            "SELECT i.id AS inv_id, f.name AS farmer, COALESCE(vl.name, '—') AS village, "
            "b.service AS service, b.estimated_hours, b.estimated_acres, "
            "j.start_hours, j.end_hours, j.area_acres, "
            "i.amount_paise, i.created_at, i.tool_rental_id, "
            "tr.out_at, tr.due_at, COALESCE(pay.paid, 0) AS paid "
            "FROM public.invoices i "
            "JOIN public.farmers f ON f.id = i.farmer_id "
            "LEFT JOIN public.bookings b ON b.id = i.booking_id "
            "LEFT JOIN public.villages vl ON vl.id = COALESCE(b.village_id, f.village_id) "
            "LEFT JOIN public.job_logs j ON j.booking_id = i.booking_id "
            "LEFT JOIN public.tool_rentals tr ON tr.id = i.tool_rental_id "
            "LEFT JOIN (SELECT invoice_id, SUM(amount_paise) AS paid FROM public.payments "
            "           GROUP BY invoice_id) pay ON pay.invoice_id = i.id "
            "ORDER BY i.created_at DESC LIMIT 50"
        )
    ).mappings().all()

    dominant: dict[int, tuple[str, int]] = {}
    for inv_id, method, amount in db.execute(
        select(Payment.invoice_id, Payment.method, func.sum(Payment.amount_paise))
        .group_by(Payment.invoice_id, Payment.method)
    ).all():
        if inv_id not in dominant or _int(amount) > dominant[inv_id][1]:
            dominant[inv_id] = (method, _int(amount))

    invoices = []
    khata_count = 0
    khata_amount = 0
    for r in inv_rows:
        amount = _int(r["amount_paise"])
        paid = _int(r["paid"])
        due = amount - paid
        status = "paid" if due <= 0 else ("partial" if paid > 0 else "unpaid")
        method = dominant.get(r["inv_id"])
        mode = "UPI" if (method and method[0] == "upi") else ("Cash" if method else "Khata")

        service = r["service"] or ("small_tool" if r["tool_rental_id"] is not None else None)
        hours = None
        if r["start_hours"] is not None and r["end_hours"] is not None:
            hours = float(r["end_hours"]) - float(r["start_hours"])
        elif r["estimated_hours"] is not None:
            hours = float(r["estimated_hours"])
        acres = r["area_acres"] if r["area_acres"] is not None else r["estimated_acres"]
        acres = float(acres) if acres is not None else None
        tool_days = None
        if r["out_at"] is not None and r["due_at"] is not None:
            tool_days = max(1, (r["due_at"] - r["out_at"]).days)

        invoices.append(
            FinancialInvoiceOut(
                id=f"INV-{r['created_at'].astimezone(IST):%y%m}-{r['inv_id']:03d}",
                farmer=r["farmer"],
                village=r["village"],
                service=SERVICE_LABELS.get(service, (service or "Service").replace("_", " ").title()),
                basis=_basis(service, hours=hours, acres=acres, tool_days=tool_days),
                amount=amount,
                mode=mode,
                status=status,
                date=r["created_at"].astimezone(IST).date().isoformat(),
            )
        )
        if due > 0:
            khata_count += 1
            khata_amount += due

    # Cash / UPI / Khata split this month.
    def _mode_total(method: str) -> tuple[int, int]:
        count, amount = db.execute(
            select(func.count(), func.coalesce(func.sum(Payment.amount_paise), 0))
            .where(Payment.method == method, Payment.paid_at >= start_month)
        ).one()
        return _int(count), _int(amount)

    upi_count, upi_amount = _mode_total("upi")
    cash_count, cash_amount = _mode_total("cash")
    modes = [
        PaymentModeOut(mode="UPI", count=upi_count, amount=upi_amount),
        PaymentModeOut(mode="Cash", count=cash_count, amount=cash_amount),
        PaymentModeOut(mode="Khata", count=khata_count, amount=khata_amount),
    ]

    return AdminFinancialsOut(
        summary=FinancialSummaryOut(
            invoiced=invoiced, collected=collected, outstanding=outstanding, payroll=payroll_total
        ),
        invoices=invoices,
        modes=modes,
        payroll=payroll,
    )


# ---------------------------------------------------------------------------
# Phase 3: GET /admin/fleet-health
# ---------------------------------------------------------------------------

SERVICE_SOON_HOURS = 20  # flag a machine within this many engine hours of its next service


class BreakdownRowOut(BaseModel):
    id: str
    machine: str
    issue: str
    reportedBy: str
    at: str
    priority: str
    status: str
    queuedFarmers: int


class ServiceRowOut(BaseModel):
    id: str
    machine: str
    dueAt: float
    current: float
    overdueHrs: float
    status: str


class SpareRowOut(BaseModel):
    id: str
    part: str
    stock: int
    minStock: int
    status: str


class DieselAnomalyOut(BaseModel):
    id: str
    machine: str
    expectedL: float
    actualL: float
    variance: str
    at: str
    status: str


class ReassignOut(BaseModel):
    model_config = ConfigDict(populate_by_name=True)
    from_: str = Field(alias="from")  # "from" is a Python keyword; serialised back to "from"
    to: str
    queuedFarmers: int


class AdminFleetHealthOut(BaseModel):
    breakdowns: list[BreakdownRowOut]
    serviceDue: list[ServiceRowOut]
    spares: list[SpareRowOut]
    dieselAnomalies: list[DieselAnomalyOut]
    reassign: ReassignOut


def _priority(queued: int) -> str:
    if queued >= 2:
        return "high"
    return "medium" if queued == 1 else "low"


@router.get("/fleet-health", response_model=AdminFleetHealthOut)
def admin_fleet_health(
    user: Profile = Depends(require("owner", "staff")),
    db: Session = Depends(get_db),
):
    active_by_machine = dict(
        db.execute(
            select(Booking.machine_id, func.count())
            .where(Booking.status.in_(ACTIVE), Booking.machine_id.is_not(None))
            .group_by(Booking.machine_id)
        ).all()
    )

    # Open breakdowns first (most recent on top), then recently resolved ones.
    bd_rows = db.execute(
        select(Breakdown, Machine)
        .join(Machine, Machine.id == Breakdown.machine_id)
        .order_by(Breakdown.resolved_at.is_(None).desc(), Breakdown.reported_at.desc())
        .limit(20)
    ).all()

    reporter_ids = [bd.reported_by for bd, _machine in bd_rows if bd.reported_by is not None]
    reporters = (
        {p.id: p for p in db.scalars(select(Profile).where(Profile.id.in_(reporter_ids))).all()}
        if reporter_ids
        else {}
    )

    breakdowns = []
    for bd, machine in bd_rows:
        if bd.resolved_at is not None:
            status, queued = "resolved", 0
        else:
            status = "under_repair" if machine.status == "under_repair" else "breakdown"
            queued = _int(active_by_machine.get(machine.id, 0))
        reporter = reporters.get(bd.reported_by)
        reported_by = "Staff"
        if reporter is not None:
            reported_by = f"Operator — {reporter.name}" if reporter.role == "operator" else reporter.name
        breakdowns.append(
            BreakdownRowOut(
                id=f"BR-{bd.id:02d}",
                machine=machine.name,
                issue=bd.note,
                reportedBy=reported_by,
                at=bd.reported_at.astimezone(IST).isoformat(),
                priority=_priority(queued),
                status=status,
                queuedFarmers=queued,
            )
        )

    service_due = []
    for m in db.scalars(
        select(Machine)
        .where(Machine.has_engine.is_(True))
        .order_by(Machine.engine_hours - Machine.next_service_hours)
    ).all():
        current = float(m.engine_hours or 0)
        due_at = float(m.next_service_hours or 0)
        remaining = due_at - current
        status = "overdue" if remaining <= 0 else ("due" if remaining <= SERVICE_SOON_HOURS else "ok")
        service_due.append(
            ServiceRowOut(
                id=f"SD-{m.id:02d}",
                machine=m.name,
                dueAt=due_at,
                current=current,
                overdueHrs=round(max(0.0, current - due_at), 1),
                status=status,
            )
        )

    spares = [
        SpareRowOut(
            id=f"SP-{s.id:02d}",
            part=s.name,
            stock=s.stock,
            minStock=s.min_stock,
            status="reorder" if s.stock <= s.min_stock else "ok",
        )
        for s in db.scalars(select(SparePart).order_by(SparePart.name)).all()
    ]

    # Diesel anomalies: recent logs vs the machine's usual litres/hour.
    hours_expr = JobLog.end_hours - JobLog.start_hours
    avg_by_machine = {
        machine_id: float(avg)
        for machine_id, avg in db.execute(
            select(DieselLog.machine_id, func.avg(DieselLog.litres / hours_expr))
            .join(JobLog, JobLog.booking_id == DieselLog.booking_id)
            .where(JobLog.end_hours.is_not(None), hours_expr > 0)
            .group_by(DieselLog.machine_id)
        ).all()
        if avg is not None
    }
    try:
        anomaly_factor = float(setting(db, "diesel_anomaly_factor"))
    except KeyError:
        anomaly_factor = 1.5
    machine_names = {m.id: m.name for m in db.scalars(select(Machine)).all()}

    recent_logs = db.scalars(select(DieselLog).order_by(DieselLog.logged_at.desc()).limit(20)).all()
    log_booking_ids = [log.booking_id for log in recent_logs if log.booking_id is not None]
    log_jobs = (
        {j.booking_id: j for j in db.scalars(select(JobLog).where(JobLog.booking_id.in_(log_booking_ids))).all()}
        if log_booking_ids
        else {}
    )

    diesel_anomalies = []
    for log in recent_logs:
        avg = avg_by_machine.get(log.machine_id)
        job = log_jobs.get(log.booking_id)
        if avg is None or job is None or job.end_hours is None:
            continue
        hours = float(job.end_hours - job.start_hours)
        expected = avg * hours
        if hours <= 0 or expected <= 0:
            continue
        actual = float(log.litres)
        pct = round((actual - expected) / expected * 100)
        diesel_anomalies.append(
            DieselAnomalyOut(
                id=f"DA-{log.id:02d}",
                machine=machine_names.get(log.machine_id, f"Machine {log.machine_id}"),
                expectedL=round(expected, 1),
                actualL=round(actual, 1),
                variance=f"{'+' if pct >= 0 else '-'}{abs(pct)}%",
                at=log.logged_at.astimezone(IST).date().isoformat(),
                status="pending" if actual > anomaly_factor * expected else "ok",
            )
        )

    # Bulk reassign cue: the open breakdown with the most farmers queued behind it.
    open_rows = [(m, _int(active_by_machine.get(m.id, 0))) for bd, m in bd_rows if bd.resolved_at is None]
    if open_rows:
        machine, queued = max(open_rows, key=lambda pair: pair[1])
        alt = db.scalars(
            select(Machine)
            .where(Machine.type == machine.type, Machine.id != machine.id, Machine.status == "available")
            .order_by(Machine.id)
        ).first()
        reassign = ReassignOut(from_=machine.name, to=alt.name if alt else "—", queuedFarmers=queued)
    else:
        reassign = ReassignOut(from_="—", to="—", queuedFarmers=0)

    return AdminFleetHealthOut(
        breakdowns=breakdowns,
        serviceDue=service_due,
        spares=spares,
        dieselAnomalies=diesel_anomalies,
        reassign=reassign,
    )


# ---------------------------------------------------------------------------
# Phase 4: GET /admin/reports
# ---------------------------------------------------------------------------

SEASON_MONSOON = "Monsoon (Soybean)"
SEASON_WINTER = "Winter (Wheat)"


class ReportDailyOut(BaseModel):
    revenue: int
    jobs: int
    diesel: int
    breakdowns: int
    uptime: int
    utilisation: int


class ReportDayOut(BaseModel):
    day: str
    revenue: int


class ReportSeasonOut(BaseModel):
    season: str
    share: int
    revenue: int


class ReportVillageOut(BaseModel):
    village: str
    share: int


class AdminReportsOut(BaseModel):
    generatedAt: str
    daily: ReportDailyOut
    weekly: list[ReportDayOut]
    seasonal: list[ReportSeasonOut]
    villageShare: list[ReportVillageOut]
    highlights: list[str]


@router.get("/reports", response_model=AdminReportsOut)
def admin_reports(
    user: Profile = Depends(require("owner", "staff")),
    db: Session = Depends(get_db),
):
    cached = _cache_get("reports")
    if cached is not None:
        return cached

    now_ist = datetime.now(IST)
    today, start_today, start_week, start_month = _ist_bounds(now_ist)

    # --- Daily KPIs + uptime/utilisation + dues, one statement -----------
    kpi = db.execute(
        text(
            "SELECT "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.invoices WHERE created_at >= :start_today) AS rev_today, "
            "(SELECT COUNT(*) FROM public.job_logs WHERE started_at >= :start_today) AS jobs_today, "
            "(SELECT COALESCE(SUM(litres), 0) FROM public.diesel_logs WHERE logged_at >= :start_today) AS litres_today, "
            "(SELECT COUNT(*) FROM public.breakdowns WHERE reported_at >= :start_today) AS breakdowns_today, "
            "(SELECT COUNT(*) FROM public.machines) AS total_machines, "
            "(SELECT COUNT(*) FROM public.machines WHERE status = 'under_repair') AS under_repair, "
            "(SELECT COUNT(DISTINCT b.machine_id) FROM public.job_logs j "
            " JOIN public.bookings b ON b.id = j.booking_id "
            " WHERE j.started_at >= :start_today AND b.machine_id IS NOT NULL) AS used_today, "
            "(SELECT value_num FROM public.app_settings WHERE key = :price_key) AS diesel_price, "
            "(SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE status = 'due') AS operator_due, "
            f"(SELECT COALESCE(SUM(due_paise), 0) FROM {BALANCES}) AS khata_due"
        ),
        {"start_today": start_today, "price_key": DIESEL_PRICE_KEY},
    ).mappings().one()

    price = Decimal(kpi["diesel_price"]) if kpi["diesel_price"] is not None else Decimal(0)
    rev_today = _int(kpi["rev_today"])
    jobs_today = _int(kpi["jobs_today"])
    diesel_today = _int(Decimal(kpi["litres_today"] or 0) * price)
    breakdowns_today = _int(kpi["breakdowns_today"])
    total_machines = _int(kpi["total_machines"])
    under_repair = _int(kpi["under_repair"])
    uptime = round((total_machines - under_repair) / total_machines * 100) if total_machines else 0
    used_today = _int(kpi["used_today"])
    utilisation = round(used_today / total_machines * 100) if total_machines else 0
    operator_due = _int(kpi["operator_due"])
    khata_due = _int(kpi["khata_due"])

    # --- Weekly revenue (last 7 days incl. today) -------------------------
    week_rows = {
        row["d"]: _int(row["revenue"])
        for row in db.execute(
            text(
                "SELECT (created_at AT TIME ZONE 'Asia/Kolkata')::date AS d, "
                "COALESCE(SUM(amount_paise), 0) AS revenue "
                "FROM public.invoices WHERE created_at >= :since GROUP BY 1"
            ),
            {"since": start_week},
        ).mappings().all()
    }
    weekly = []
    for offset in range(7):
        day = (start_week + timedelta(days=offset)).date()
        weekly.append(ReportDayOut(day=day.strftime("%a"), revenue=week_rows.get(day, 0)))

    # --- Seasonal split (Monsoon Jun–Oct vs Winter) -----------------------
    season_totals = {
        row["season"]: _int(row["revenue"])
        for row in db.execute(
            text(
                "SELECT CASE WHEN EXTRACT(MONTH FROM created_at AT TIME ZONE 'Asia/Kolkata') BETWEEN 6 AND 10 "
                "THEN :monsoon ELSE :winter END AS season, "
                "COALESCE(SUM(amount_paise), 0) AS revenue "
                "FROM public.invoices GROUP BY 1"
            ),
            {"monsoon": SEASON_MONSOON, "winter": SEASON_WINTER},
        ).mappings().all()
    }
    season_grand = sum(season_totals.values())
    seasonal = [
        ReportSeasonOut(
            season=name,
            share=round(season_totals.get(name, 0) / season_grand * 100) if season_grand else 0,
            revenue=season_totals.get(name, 0),
        )
        for name in (SEASON_MONSOON, SEASON_WINTER)
    ]

    # --- Village share ----------------------------------------------------
    village_rows = db.execute(
        text(
            "SELECT COALESCE(vl.name, '—') AS village, COALESCE(SUM(i.amount_paise), 0) AS revenue "
            "FROM public.invoices i "
            "JOIN public.farmers f ON f.id = i.farmer_id "
            "LEFT JOIN public.bookings b ON b.id = i.booking_id "
            "LEFT JOIN public.villages vl ON vl.id = COALESCE(b.village_id, f.village_id) "
            "GROUP BY 1 ORDER BY revenue DESC LIMIT 6"
        )
    ).mappings().all()
    # Total paid across all invoices = the seasonal grand total computed above.
    village_grand = season_grand or 1
    village_share = [
        ReportVillageOut(village=r["village"], share=round(_int(r["revenue"]) / village_grand * 100))
        for r in village_rows
    ]

    # --- Highlights (live talking points) ---------------------------------
    top_machine = db.execute(
        text(
            "SELECT m.name AS name, COALESCE(SUM(i.amount_paise), 0) AS revenue "
            "FROM public.invoices i "
            "JOIN public.bookings b ON b.id = i.booking_id "
            "JOIN public.machines m ON m.id = b.machine_id "
            "WHERE i.created_at >= :since GROUP BY m.id, m.name ORDER BY revenue DESC LIMIT 1"
        ),
        {"since": start_month},
    ).mappings().first()

    highlights = []
    if top_machine and _int(top_machine["revenue"]) > 0:
        highlights.append(
            f"{top_machine['name']} leads revenue this month at Rs {_int(top_machine['revenue']) // 100:,}."
        )
    if village_rows and _int(village_rows[0]["revenue"]) > 0:
        highlights.append(f"{village_rows[0]['village']} is the top village by billed revenue.")
    if operator_due > 0:
        highlights.append(f"Operator payables outstanding: Rs {operator_due // 100:,} (Rs 150/hr basis).")
    if khata_due > 0:
        highlights.append(f"Khata dues to collect: Rs {khata_due // 100:,}.")
    if not highlights:
        highlights.append("No billing activity yet this period.")

    result = AdminReportsOut(
        generatedAt=now_ist.isoformat(),
        daily=ReportDailyOut(
            revenue=rev_today,
            jobs=jobs_today,
            diesel=diesel_today,
            breakdowns=breakdowns_today,
            uptime=uptime,
            utilisation=utilisation,
        ),
        weekly=weekly,
        seasonal=seasonal,
        villageShare=village_share,
        highlights=highlights,
    )
    _cache_set("reports", result)
    return result
