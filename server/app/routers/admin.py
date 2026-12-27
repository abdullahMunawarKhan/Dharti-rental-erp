"""Owner/Admin console endpoints (/admin/*).

Strictly additive and read-only for the dashboard, financials, fleet health, and reports screens.
All reads execute through FastAPI (table owner connection) and require owner or staff role.
Money is integer paise everywhere. Dates are evaluated in Asia/Kolkata (IST).
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import ACTIVE, Booking, Call, Farmer, Machine, Profile, Village
from ..models_ops import Breakdown, DieselLog, Invoice, JobLog, Payment, Repair, SparePart, SpareUsage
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

    # Operator wage cost (from operator_billing): accrued when a trip is billed.
    operator_cost_month = _int(
        db.scalar(
            text(
                "SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing "
                "WHERE created_at >= :since"
            ),
            {"since": start_month},
        )
    )
    operator_cost_today = _int(
        db.scalar(
            text(
                "SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing "
                "WHERE created_at >= :since"
            ),
            {"since": start_today},
        )
    )

    cost_today = (
        _sum_diesel(start_today) + _sum_repairs(start_today) + _sum_spares(start_today) + operator_cost_today
    )
    cost_month = (
        _sum_diesel(start_month) + _sum_repairs(start_month) + _sum_spares(start_month) + operator_cost_month
    )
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

    # --- Operator payables (from operator_billing) ------------------------
    operator_due = _int(
        db.scalar(
            text("SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE status = 'due'")
        )
    )
    operator_paid = _int(
        db.scalar(
            text("SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE status = 'paid'")
        )
    )
    operator_count = _int(db.scalar(text("SELECT COUNT(*) FROM public.operator_billing")))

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

    # Payroll: what each operator is owed this month, read straight from operator_billing — the same
    # rows the Operator Billing screen lists. That way a trip billed to an operator shows up here the
    # moment it is recorded, instead of only when a job log happens to exist.
    payroll_rows = db.execute(
        text(
            "SELECT o.id, o.name, o.hourly_rate_paise, "
            "COUNT(ob.id) AS jobs, "
            "COALESCE(SUM(ob.amount_paise), 0) AS net, "
            "COALESCE(BOOL_OR(ob.status = 'due'), false) AS has_due "
            "FROM public.operators o "
            "LEFT JOIN public.operator_billing ob "
            "  ON ob.operator_id = o.id AND ob.created_at >= :since "
            "GROUP BY o.id, o.name, o.hourly_rate_paise "
            "ORDER BY o.name"
        ),
        {"since": start_month},
    ).all()
    payroll = []
    payroll_total = 0
    for oid, name, rate, jobs, net, has_due in payroll_rows:
        net = _int(net)
        jobs = _int(jobs)
        payroll_total += net
        payroll.append(
            PayrollOut(
                id=f"OP-{oid:02d}",
                name=name,
                role="Operator",
                shift="Day",
                jobs=jobs,
                rate=_int(rate),
                overtime=0,
                net=net,
                status="due" if has_due or jobs == 0 else "paid",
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

    # Accumulated usage for the hour-meter. `machines.engine_hours` is the running meter (fed as jobs
    # are finished/billed), but for any machine whose meter was never fed we also derive usage from
    # its completed jobs — a finished job log's hours, or the planned job hours when no log was kept.
    # Taking the larger of the two never double-counts a trip, and still lights up Service Due for jobs
    # completed before the meter started recording.
    derived_hours = {
        mid: float(hrs or 0)
        for mid, hrs in db.execute(
            text(
                "SELECT b.machine_id, "
                "COALESCE(SUM(COALESCE(j.end_hours - j.start_hours, b.estimated_hours)), 0) "
                "FROM public.bookings b "
                "LEFT JOIN public.job_logs j ON j.booking_id = b.id AND j.end_hours IS NOT NULL "
                "WHERE b.machine_id IS NOT NULL AND b.status IN ('done', 'billed') "
                "GROUP BY b.machine_id"
            )
        ).all()
    }

    service_due = []
    for m in db.scalars(select(Machine).where(Machine.has_engine.is_(True))).all():
        current = round(max(derived_hours.get(m.id, 0.0), float(m.engine_hours or 0)), 1)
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
    # Most urgent first: the machine closest to (or past) its next service.
    service_due.sort(key=lambda r: r.dueAt - r.current)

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
    now_ist = datetime.now(IST)
    today, start_today, start_week, start_month = _ist_bounds(now_ist)
    price = _diesel_price(db)

    # --- Daily KPIs (IST today) -------------------------------------------
    rev_today = _int(
        db.scalar(
            select(func.coalesce(func.sum(Invoice.amount_paise), 0)).where(Invoice.created_at >= start_today)
        )
    )
    jobs_today = _int(
        db.scalar(select(func.count()).select_from(JobLog).where(JobLog.started_at >= start_today))
    )
    litres_today = db.scalar(
        select(func.coalesce(func.sum(DieselLog.litres), 0)).where(DieselLog.logged_at >= start_today)
    ) or Decimal(0)
    diesel_today = _int(Decimal(litres_today) * price)
    breakdowns_today = _int(
        db.scalar(select(func.count()).select_from(Breakdown).where(Breakdown.reported_at >= start_today))
    )

    total_machines = _int(db.scalar(select(func.count()).select_from(Machine)))
    under_repair = _int(
        db.scalar(select(func.count()).select_from(Machine).where(Machine.status == "under_repair"))
    )
    uptime = round((total_machines - under_repair) / total_machines * 100) if total_machines else 0
    used_today = _int(
        db.scalar(
            text(
                "SELECT COUNT(DISTINCT b.machine_id) FROM public.job_logs j "
                "JOIN public.bookings b ON b.id = j.booking_id "
                "WHERE j.started_at >= :since AND b.machine_id IS NOT NULL"
            ),
            {"since": start_today},
        )
    )
    utilisation = round(used_today / total_machines * 100) if total_machines else 0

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
    village_grand = _int(
        db.scalar(select(func.coalesce(func.sum(Invoice.amount_paise), 0)))
    ) or 1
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
    operator_due = _int(
        db.scalar(
            text("SELECT COALESCE(SUM(amount_paise), 0) FROM public.operator_billing WHERE status = 'due'")
        )
    )
    khata_due = _int(db.scalar(text(f"SELECT COALESCE(SUM(due_paise), 0) FROM {BALANCES}")))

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

    return AdminReportsOut(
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
