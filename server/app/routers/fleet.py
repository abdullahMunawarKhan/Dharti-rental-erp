"""Fleet: the machine list, the operators, and fleet health (Abdullah's ops scope).

Staff-only. Reads and writes go through FastAPI, which connects as the table owner (bypasses RLS).
Fleet health covers breakdowns, repairs, spare parts, diesel and the Hindi outbox queue.
"""
import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, select
from sqlalchemy.orm import Session

from ..app_settings import setting
from ..db import get_db
from ..models import ACTIVE, Booking, Machine, Operator, Profile
from ..models_ops import Breakdown, DieselLog, JobLog, Outbox, Repair, SparePart, SpareUsage, Tool
from ..security import require
from .bookings import BookingOut

staff = require("owner", "staff")
router = APIRouter(tags=["fleet"], dependencies=[Depends(staff)])

SERVICE_SOON_HOURS = 20  # flag a machine when engine_hours is within this of its next service


class MachineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    type: str
    has_engine: bool
    engine_hours: Decimal
    next_service_hours: Decimal
    status: str  # available | under_repair
    created_at: datetime


class MachineStatusIn(BaseModel):
    status: str = Field(pattern="^(available|under_repair|allocated)$")


class MachineIn(BaseModel):
    name: str = Field(min_length=1)
    type: str = Field(pattern="^(tractor|rotavator|seed_drill|harvester|straw_reaper)$")
    has_engine: bool = False
    engine_hours: Decimal = Decimal(0)
    next_service_hours: Decimal = Decimal(250)
    status: str = Field(default="available", pattern="^(available|under_repair|allocated)$")


class OperatorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    phone: str
    status: str  # active | on_leave
    hourly_rate_paise: int
    profile_id: uuid.UUID | None


class OperatorStatusIn(BaseModel):
    status: str = Field(pattern="^(active|on_leave|on_duty)$")


class BreakdownIn(BaseModel):
    note: str
    booking_id: int | None = None


class BreakdownOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    machine_id: int
    booking_id: int | None
    reported_by: uuid.UUID | None
    note: str
    reported_at: datetime
    resolved_at: datetime | None


class BreakdownCreated(BaseModel):
    breakdown: BreakdownOut
    machine_status: str
    alerts_queued: int


class OpenBreakdownOut(BaseModel):
    id: int
    machine_id: int
    machine_name: str
    note: str
    reported_at: datetime
    waiting_bookings: int  # active bookings still holding this machine


class ServiceDueOut(BaseModel):
    id: int
    name: str
    type: str
    engine_hours: Decimal
    next_service_hours: Decimal
    hours_remaining: Decimal  # next_service_hours - engine_hours (<= 20 means due / overdue)


class SparePartOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    machine_type: str
    stock: int
    min_stock: int
    unit_cost_paise: int


class DieselLogOut(BaseModel):
    id: int
    machine_id: int
    booking_id: int | None
    litres: Decimal
    logged_at: datetime
    litres_per_hour: Decimal | None
    high_usage: bool  # litres_per_hour above anomaly_factor x the machine's average


class FleetHealthOut(BaseModel):
    open_breakdowns: list[OpenBreakdownOut]
    service_due: list[ServiceDueOut]
    low_stock_spares: list[SparePartOut]
    diesel_logs_recent: list[DieselLogOut]


class ReassignIn(BaseModel):
    booking_id: int
    new_machine_id: int


class RepairIn(BaseModel):
    machine_id: int | None = None
    tool_id: int | None = None
    breakdown_id: int | None = None
    cost_paise: int = Field(ge=0)
    note: str | None = None
    resolve_breakdown: bool = True


class RepairOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    machine_id: int | None
    tool_id: int | None
    breakdown_id: int | None
    cost_paise: int
    note: str | None
    repaired_at: datetime


class SpareUseIn(BaseModel):
    repair_id: int
    qty: int = Field(gt=0)


class SpareUsageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    spare_part_id: int
    repair_id: int
    qty: int
    cost_paise: int


class SpareUseResult(BaseModel):
    usage: SpareUsageOut
    stock: int


@router.get("/machines", response_model=list[MachineOut])
def list_machines(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Machine).order_by(Machine.name)
    if status:
        q = q.where(Machine.status == status)
    return db.scalars(q).all()


@router.post("/machines", response_model=MachineOut, status_code=201)
def create_machine(body: MachineIn, db: Session = Depends(get_db)):
    """Add a new machine to the fleet register."""
    machine = Machine(**body.model_dump())
    db.add(machine)
    db.commit()
    db.refresh(machine)
    return machine


@router.patch("/machines/{machine_id}/status", response_model=MachineOut)
def set_machine_status(machine_id: int, body: MachineStatusIn, db: Session = Depends(get_db)):
    machine = db.get(Machine, machine_id)
    if not machine:
        raise HTTPException(404, "No such machine")
    machine.status = body.status
    db.commit()
    db.refresh(machine)
    return machine


@router.post("/machines/{machine_id}/breakdown", response_model=BreakdownCreated)
def report_breakdown(machine_id: int, body: BreakdownIn, user: Profile = Depends(staff),
                     db: Session = Depends(get_db)):
    """Log a breakdown, take the machine off the road and tell every farmer holding it."""
    machine = db.get(Machine, machine_id)
    if not machine:
        raise HTTPException(404, "No such machine")

    breakdown = Breakdown(machine_id=machine_id, booking_id=body.booking_id,
                          reported_by=user.id, note=body.note)
    db.add(breakdown)
    machine.status = "under_repair"

    affected = db.scalars(
        select(Booking).where(Booking.machine_id == machine_id, Booking.status.in_(ACTIVE))
    ).all()
    queued = 0
    for booking in affected:
        if booking.farmer is None:
            continue
        db.add(Outbox(
            farmer_id=booking.farmer_id,
            phone=booking.farmer.phone,
            message_hi=f"आपकी बुकिंग के लिए {machine.name} में खराबी आ गई है। "
                       "हम शीघ्र दूसरी मशीन भेज रहे हैं।",
            category="breakdown",
            status="queued",
        ))
        queued += 1

    db.commit()
    db.refresh(breakdown)
    return BreakdownCreated(breakdown=BreakdownOut.model_validate(breakdown),
                            machine_status=machine.status, alerts_queued=queued)


@router.get("/fleet/health", response_model=FleetHealthOut)
def fleet_health(db: Session = Depends(get_db)):
    """One snapshot for the dashboard: open breakdowns, service due, low spares, recent diesel."""
    rows = db.execute(
        select(Breakdown, Machine, func.count(Booking.id))
        .join(Machine, Machine.id == Breakdown.machine_id)
        .outerjoin(Booking, and_(Booking.machine_id == Breakdown.machine_id,
                                 Booking.status.in_(ACTIVE)))
        .where(Breakdown.resolved_at.is_(None))
        .group_by(Breakdown.id, Machine.id)
        .order_by(Breakdown.reported_at)
    ).all()
    open_breakdowns = [
        OpenBreakdownOut(id=bd.id, machine_id=bd.machine_id, machine_name=machine.name,
                         note=bd.note, reported_at=bd.reported_at, waiting_bookings=waiting)
        for bd, machine, waiting in rows
    ]

    due = db.scalars(
        select(Machine)
        .where(Machine.has_engine.is_(True),
               Machine.engine_hours >= Machine.next_service_hours - SERVICE_SOON_HOURS)
        .order_by(Machine.engine_hours.desc())
    ).all()
    service_due = [
        ServiceDueOut(id=m.id, name=m.name, type=m.type, engine_hours=m.engine_hours,
                      next_service_hours=m.next_service_hours,
                      hours_remaining=m.next_service_hours - m.engine_hours)
        for m in due
    ]

    low_stock_spares = db.scalars(
        select(SparePart).where(SparePart.stock <= SparePart.min_stock).order_by(SparePart.name)
    ).all()

    # Recent diesel, flagged when a log burns more litres/hour than the machine's usual rate.
    hours_expr = JobLog.end_hours - JobLog.start_hours
    avg_rows = db.execute(
        select(DieselLog.machine_id, func.avg(DieselLog.litres / hours_expr))
        .join(JobLog, JobLog.booking_id == DieselLog.booking_id)
        .where(JobLog.end_hours.is_not(None), hours_expr > 0)
        .group_by(DieselLog.machine_id)
    ).all()
    avg_by_machine = {machine_id: avg for machine_id, avg in avg_rows}
    try:
        anomaly_factor = setting(db, "diesel_anomaly_factor")
    except KeyError:
        anomaly_factor = Decimal("1.5")

    recent = db.scalars(
        select(DieselLog).order_by(DieselLog.logged_at.desc()).limit(20)
    ).all()
    booking_ids = [log.booking_id for log in recent if log.booking_id is not None]
    jobs: dict[int, JobLog] = {}
    if booking_ids:
        jobs = {j.booking_id: j for j in
                db.scalars(select(JobLog).where(JobLog.booking_id.in_(booking_ids))).all()}

    diesel_logs_recent = []
    for log in recent:
        job = jobs.get(log.booking_id)
        lph = None
        if job is not None and job.end_hours is not None:
            hrs = job.end_hours - job.start_hours
            if hrs and hrs > 0:
                lph = log.litres / hrs
        avg = avg_by_machine.get(log.machine_id)
        high = lph is not None and avg is not None and lph > anomaly_factor * avg
        diesel_logs_recent.append(DieselLogOut(
            id=log.id, machine_id=log.machine_id, booking_id=log.booking_id,
            litres=log.litres, logged_at=log.logged_at,
            litres_per_hour=lph, high_usage=bool(high)))

    return FleetHealthOut(open_breakdowns=open_breakdowns, service_due=service_due,
                          low_stock_spares=low_stock_spares,
                          diesel_logs_recent=diesel_logs_recent)


@router.post("/breakdowns/{breakdown_id}/reassign", response_model=BookingOut)
def reassign_breakdown(breakdown_id: int, body: ReassignIn, db: Session = Depends(get_db)):
    """Move a booking off a broken machine onto a healthy one and tell the farmer."""
    breakdown = db.get(Breakdown, breakdown_id)
    if not breakdown:
        raise HTTPException(404, "No such breakdown")
    booking = db.get(Booking, body.booking_id)
    if not booking:
        raise HTTPException(404, "No such booking")
    new_machine = db.get(Machine, body.new_machine_id)
    if not new_machine:
        raise HTTPException(404, "No such machine")
    if new_machine.status != "available":
        raise HTTPException(409, "Machine is under repair")

    booking.machine_id = body.new_machine_id
    if booking.farmer is not None:
        db.add(Outbox(
            farmer_id=booking.farmer_id,
            phone=booking.farmer.phone,
            message_hi=f"आपकी बुकिंग के लिए नई मशीन {new_machine.name} भेजी जा रही है।",
            category="breakdown",
            status="queued",
        ))
    db.commit()
    db.refresh(booking)
    return booking


@router.post("/repairs", response_model=RepairOut)
def add_repair(body: RepairIn, db: Session = Depends(get_db)):
    """Record a repair on a machine or a tool; optionally close the breakdown and free the machine."""
    if (body.machine_id is None) == (body.tool_id is None):
        raise HTTPException(400, "Provide exactly one of machine_id or tool_id")
    if body.machine_id is not None and db.get(Machine, body.machine_id) is None:
        raise HTTPException(404, "No such machine")

    tool = None
    if body.tool_id is not None:
        tool = db.get(Tool, body.tool_id)
        if tool is None:
            raise HTTPException(404, "No such tool")

    breakdown = None
    if body.breakdown_id is not None:
        breakdown = db.get(Breakdown, body.breakdown_id)
        if breakdown is None:
            raise HTTPException(404, "No such breakdown")

    repair = Repair(machine_id=body.machine_id, tool_id=body.tool_id,
                    breakdown_id=body.breakdown_id, cost_paise=body.cost_paise, note=body.note)
    db.add(repair)

    if breakdown is not None and body.resolve_breakdown:
        breakdown.resolved_at = datetime.now(timezone.utc)
        machine = db.get(Machine, breakdown.machine_id)
        if machine is not None:
            machine.status = "available"
    if tool is not None:
        tool.status = "available"

    db.commit()
    db.refresh(repair)
    return repair


@router.get("/spares", response_model=list[SparePartOut])
def list_spares(low_stock: bool = False, db: Session = Depends(get_db)):
    q = select(SparePart).order_by(SparePart.name)
    if low_stock:
        q = q.where(SparePart.stock <= SparePart.min_stock)
    return db.scalars(q).all()


@router.post("/spares/{spare_id}/use", response_model=SpareUseResult)
def use_spare(spare_id: int, body: SpareUseIn, db: Session = Depends(get_db)):
    """Consume spare parts on a repair: decrement stock and log the usage cost."""
    spare = db.get(SparePart, spare_id)
    if not spare:
        raise HTTPException(404, "No such spare part")
    if db.get(Repair, body.repair_id) is None:
        raise HTTPException(404, "No such repair")
    if body.qty > spare.stock:
        raise HTTPException(409, "Not enough stock")

    spare.stock -= body.qty
    usage = SpareUsage(spare_part_id=spare_id, repair_id=body.repair_id, qty=body.qty,
                       cost_paise=body.qty * spare.unit_cost_paise)
    db.add(usage)
    db.commit()
    db.refresh(usage)
    return SpareUseResult(usage=SpareUsageOut.model_validate(usage), stock=spare.stock)


@router.get("/operators", response_model=list[OperatorOut])
def list_operators(status: str | None = None, db: Session = Depends(get_db)):
    q = select(Operator).order_by(Operator.name)
    if status:
        q = q.where(Operator.status == status)
    return db.scalars(q).all()


@router.patch("/operators/{operator_id}/status", response_model=OperatorOut)
def set_operator_status(operator_id: int, body: OperatorStatusIn, db: Session = Depends(get_db)):
    operator = db.get(Operator, operator_id)
    if not operator:
        raise HTTPException(404, "No such operator")
    operator.status = body.status
    db.commit()
    db.refresh(operator)
    return operator
