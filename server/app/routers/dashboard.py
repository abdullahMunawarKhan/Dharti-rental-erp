"""Owner dashboard: one JSON snapshot of live numbers for the owner/staff home screen.

Staff-only. Everything is computed from the live Supabase tables (the `v_invoice_balances` view
gives the outstanding khata balance as `due_paise`). Reads go through FastAPI, which connects as the
table owner (bypasses RLS). This router is strictly additive: it only reads, and never changes the
schema in models.py or 001_schema.sql.
"""
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session, aliased

from ..app_settings import setting
from ..db import get_db
from ..models import ACTIVE, Booking, Machine, Operator, Village
from ..models_ops import Breakdown, DieselLog, Invoice, Payment, Repair, SparePart, ToolRental
from ..security import require

router = APIRouter(tags=["dashboard"], dependencies=[Depends(require("owner", "staff"))])

IST = timezone(timedelta(hours=5, minutes=30))  # the business runs on Indian Standard Time
DIESEL_PRICE_KEY = "diesel_price_per_litre_paise"
# Outstanding khata balance lives in the view, where the column is named `due_paise`.
BALANCES = "public.v_invoice_balances"


class TodayOut(BaseModel):
    date: str
    bookings_total: int
    bookings_confirmed: int
    open_breakdowns: int
    active_tool_rentals: int
    low_stock_spares: int


class TotalsOut(BaseModel):
    billed_paise: int
    collected_paise: int
    dues_paise: int
    diesel_cost_paise: int
    repair_cost_paise: int


class MachineStatOut(BaseModel):
    machine_id: int
    name: str
    type: str
    status: str
    income_paise: int
    dues_paise: int
    diesel_cost_paise: int
    repair_cost_paise: int
    net_profit_paise: int


class VillageStatOut(BaseModel):
    village_id: int
    name: str
    cluster: str
    income_paise: int
    dues_paise: int
    bookings_count: int


class DashboardOut(BaseModel):
    today: TodayOut
    totals: TotalsOut
    by_machine: list[MachineStatOut]
    by_village: list[VillageStatOut]


def _int(value) -> int:
    """Coalesce a possibly-None Decimal/int aggregate to a plain integer paise value."""
    return int(value or 0)


def diesel_price(db: Session) -> Decimal:
    try:
        return setting(db, DIESEL_PRICE_KEY)
    except KeyError:
        return Decimal(0)


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db)):
    today_ist = datetime.now(IST)

    # --- today -----------------------------------------------------------------
    bookings_total = db.scalar(
        text(
            "SELECT COUNT(*) FROM public.bookings "
            "WHERE preferred_date = :d OR (created_at AT TIME ZONE 'Asia/Kolkata')::date = :d"
        ),
        {"d": today_ist.date()},
    )
    bookings_confirmed = db.scalar(
        select(func.count()).select_from(Booking).where(Booking.status.in_(ACTIVE))
    )
    open_breakdowns = db.scalar(
        select(func.count()).select_from(Breakdown).where(Breakdown.resolved_at.is_(None))
    )
    active_tool_rentals = db.scalar(
        select(func.count()).select_from(ToolRental).where(ToolRental.returned_at.is_(None))
    )
    low_stock_spares = db.scalar(
        select(func.count()).select_from(SparePart).where(SparePart.stock <= SparePart.min_stock)
    )

    # --- totals ----------------------------------------------------------------
    price = diesel_price(db)
    billed = _int(db.scalar(select(func.coalesce(func.sum(Invoice.amount_paise), 0))))
    collected = _int(db.scalar(select(func.coalesce(func.sum(Payment.amount_paise), 0))))
    dues = _int(db.scalar(text(f"SELECT COALESCE(SUM(due_paise), 0) FROM {BALANCES}")))
    litres_total = db.scalar(select(func.coalesce(func.sum(DieselLog.litres), 0))) or Decimal(0)
    diesel_cost = _int(litres_total * price)
    repair_cost = _int(db.scalar(select(func.coalesce(func.sum(Repair.cost_paise), 0))))

    # --- by machine ------------------------------------------------------------
    # Income and dues follow the invoice's booking to that booking's machine.
    income_rows = db.execute(
        text(
            "SELECT b.machine_id, COALESCE(SUM(i.amount_paise), 0) "
            "FROM public.invoices i JOIN public.bookings b ON b.id = i.booking_id "
            "WHERE b.machine_id IS NOT NULL GROUP BY b.machine_id"
        )
    ).all()
    income_by_machine = {machine_id: _int(total) for machine_id, total in income_rows}

    dues_rows = db.execute(
        text(
            "SELECT b.machine_id, COALESCE(SUM(v.due_paise), 0) "
            f"FROM {BALANCES} v JOIN public.bookings b ON b.id = v.booking_id "
            "WHERE b.machine_id IS NOT NULL GROUP BY b.machine_id"
        )
    ).all()
    dues_by_machine = {machine_id: _int(total) for machine_id, total in dues_rows}

    litres_rows = db.execute(
        select(DieselLog.machine_id, func.coalesce(func.sum(DieselLog.litres), 0))
        .group_by(DieselLog.machine_id)
    ).all()
    diesel_by_machine = {machine_id: Decimal(litres) * price for machine_id, litres in litres_rows}

    repair_rows = db.execute(
        select(Repair.machine_id, func.coalesce(func.sum(Repair.cost_paise), 0))
        .where(Repair.machine_id.is_not(None))
        .group_by(Repair.machine_id)
    ).all()
    repair_by_machine = {machine_id: _int(total) for machine_id, total in repair_rows}

    by_machine = [
        MachineStatOut(
            machine_id=m.id,
            name=m.name,
            type=m.type,
            status=m.status,
            income_paise=income_by_machine.get(m.id, 0),
            dues_paise=dues_by_machine.get(m.id, 0),
            diesel_cost_paise=_int(diesel_by_machine.get(m.id, 0)),
            repair_cost_paise=repair_by_machine.get(m.id, 0),
            net_profit_paise=(
                income_by_machine.get(m.id, 0)
                - _int(diesel_by_machine.get(m.id, 0))
                - repair_by_machine.get(m.id, 0)
            ),
        )
        for m in db.scalars(select(Machine).order_by(Machine.name)).all()
    ]

    # --- by village ------------------------------------------------------------
    # A booking's village wins; tool-rental invoices (no booking) fall back to the farmer's village.
    income_rows = db.execute(
        text(
            "SELECT COALESCE(b.village_id, f.village_id) AS village_id, "
            "COALESCE(SUM(i.amount_paise), 0) FROM public.invoices i "
            "LEFT JOIN public.bookings b ON b.id = i.booking_id "
            "JOIN public.farmers f ON f.id = i.farmer_id "
            "GROUP BY village_id"
        )
    ).all()
    income_by_village = {village_id: _int(total) for village_id, total in income_rows if village_id}

    dues_rows = db.execute(
        text(
            "SELECT COALESCE(b.village_id, f.village_id) AS village_id, "
            f"COALESCE(SUM(v.due_paise), 0) FROM {BALANCES} v "
            "LEFT JOIN public.bookings b ON b.id = v.booking_id "
            "JOIN public.farmers f ON f.id = v.farmer_id "
            "GROUP BY village_id"
        )
    ).all()
    dues_by_village = {village_id: _int(total) for village_id, total in dues_rows if village_id}

    count_rows = db.execute(
        text(
            "SELECT COALESCE(b.village_id, f.village_id) AS village_id, COUNT(*) "
            "FROM public.bookings b JOIN public.farmers f ON f.id = b.farmer_id "
            "GROUP BY village_id"
        )
    ).all()
    count_by_village = {village_id: _int(total) for village_id, total in count_rows if village_id}

    by_village = [
        VillageStatOut(
            village_id=v.id,
            name=v.name,
            cluster=v.cluster,
            income_paise=income_by_village.get(v.id, 0),
            dues_paise=dues_by_village.get(v.id, 0),
            bookings_count=count_by_village.get(v.id, 0),
        )
        for v in db.scalars(select(Village).order_by(Village.name)).all()
    ]

    return DashboardOut(
        today=TodayOut(
            date=today_ist.date().isoformat(),
            bookings_total=_int(bookings_total),
            bookings_confirmed=_int(bookings_confirmed),
            open_breakdowns=_int(open_breakdowns),
            active_tool_rentals=_int(active_tool_rentals),
            low_stock_spares=_int(low_stock_spares),
        ),
        totals=TotalsOut(
            billed_paise=billed,
            collected_paise=collected,
            dues_paise=dues,
            diesel_cost_paise=diesel_cost,
            repair_cost_paise=repair_cost,
        ),
        by_machine=by_machine,
        by_village=by_village,
    )


# ---------------------------------------------------------------------------
# Dispatch board — live trips, resource stats and the allocation queue.
# ---------------------------------------------------------------------------

class DispatchTripOut(BaseModel):
    """A booking currently holding a machine (confirmed = scheduled, in_progress = running)."""
    booking_id: int
    service: str
    status: str
    farmer_id: int | None
    farmer_name: str | None
    village_name: str | None
    machine_name: str | None
    implement_name: str | None
    operator_name: str | None
    dispatch_at: datetime | None
    scheduled_start: datetime | None
    scheduled_end: datetime | None
    estimated_acres: Decimal | None
    estimated_hours: Decimal | None
    billing_quantity: Decimal | None


class DispatchMachineOut(BaseModel):
    id: int
    name: str
    type: str
    status: str
    engine_hours: Decimal


class DispatchPendingOut(BaseModel):
    """A booking still waiting for a machine + operator."""
    booking_id: int
    service: str
    status: str
    farmer_name: str | None
    village_name: str | None
    preferred_date: date | None
    billing_quantity: Decimal | None
    created_at: datetime


class DispatchKpisOut(BaseModel):
    available: int
    on_job: int
    under_repair: int
    unassigned: int


class DispatchOut(BaseModel):
    generated_at: datetime
    kpis: DispatchKpisOut
    trips: list[DispatchTripOut]
    available_resources: list[DispatchMachineOut]
    under_repair: list[DispatchMachineOut]
    pending: list[DispatchPendingOut]


def _machine(m: Machine) -> DispatchMachineOut:
    return DispatchMachineOut(id=m.id, name=m.name, type=m.type, status=m.status, engine_hours=m.engine_hours)


@router.get("/dispatch", response_model=DispatchOut)
def dispatch(db: Session = Depends(get_db)):
    """Real-time dispatch board: running/confirmed trips, live resource stats, available
    resources and the unassigned request queue. Everything is read straight from the tables."""
    implement = aliased(Machine)
    operator = aliased(Operator)
    machine = aliased(Machine)

    trip_rows = db.execute(
        select(Booking, machine.name, implement.name, operator.name)
        .outerjoin(machine, machine.id == Booking.machine_id)
        .outerjoin(implement, implement.id == Booking.implement_id)
        .outerjoin(operator, operator.id == Booking.operator_id)
        .where(Booking.status.in_(ACTIVE))
        .order_by(Booking.scheduled_start, Booking.id)
    ).all()
    trips = [
        DispatchTripOut(
            booking_id=b.id,
            service=b.service,
            status=b.status,
            farmer_id=b.farmer_id,
            farmer_name=b.farmer.name if b.farmer else None,
            village_name=b.village.name if b.village else None,
            machine_name=machine_name,
            implement_name=implement_name,
            operator_name=operator_name,
            dispatch_at=b.dispatch_at,
            scheduled_start=b.scheduled_start,
            scheduled_end=b.scheduled_end,
            estimated_acres=b.estimated_acres,
            estimated_hours=b.estimated_hours,
            billing_quantity=b.billing_quantity,
        )
        for b, machine_name, implement_name, operator_name in trip_rows
    ]

    # Resources: everything registered in the fleet, split by status.
    machines = db.scalars(select(Machine).order_by(Machine.type, Machine.name)).all()
    available = [_machine(m) for m in machines if m.status == "available"]
    under_repair = [_machine(m) for m in machines if m.status == "under_repair"]

    # Unassigned: requests still waiting for a machine + operator, oldest first.
    pending_rows = db.scalars(
        select(Booking).where(Booking.status.in_(("draft", "awaiting_farmer"))).order_by(Booking.created_at)
    ).all()
    pending = [
        DispatchPendingOut(
            booking_id=b.id,
            service=b.service,
            status=b.status,
            farmer_name=b.farmer.name if b.farmer else None,
            village_name=b.village.name if b.village else None,
            preferred_date=b.preferred_date,
            billing_quantity=b.billing_quantity,
            created_at=b.created_at,
        )
        for b in pending_rows
    ]

    return DispatchOut(
        generated_at=datetime.now(timezone.utc),
        kpis=DispatchKpisOut(
            available=len(available),
            on_job=len(trips),
            under_repair=len(under_repair),
            unassigned=len(pending),
        ),
        trips=trips,
        available_resources=available,
        under_repair=under_repair,
        pending=pending,
    )
