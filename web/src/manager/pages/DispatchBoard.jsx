import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  CalendarClock,
  ClipboardList,
  Clock,
  LayoutDashboard,
  MapPin,
  Plus,
  ReceiptIndianRupee,
  Tractor,
  UserRound,
  Wrench,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
import TripBillingModal from '../../components/TripBillingModal'
import {
  Button,
  EmptyState,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

/** Booking service key -> label (mirrors the backend `bookings.service`). */
const SERVICE_LABEL = {
  rotavator: 'Tractor + Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Combine Harvester',
  straw_reaper: 'Straw Reaper',
  small_tool: 'Small Tool',
}

/** Machine type key -> label (mirrors the backend `machines.type`). */
const TYPE_LABEL = {
  tractor: 'Tractor',
  rotavator: 'Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Combine Harvester',
  straw_reaper: 'Straw Reaper',
}

/** service -> billing unit (hours for rotavator, acres otherwise). */
const BILLING_UNIT = {
  rotavator: 'hrs',
  seed_drill: 'acres',
  harvester: 'acres',
  straw_reaper: 'acres',
}

/** Trip status -> [label, StatusPill tone]. */
const TRIP_STATUS = {
  in_progress: ['In Progress', 'in_progress'],
  confirmed: ['Confirmed', 'scheduled'],
}

/** Auto-refresh cadence so the board reflects live activity without a manual reload. */
const REFRESH_MS = 20000

/** Time-of-day only, e.g. "7:00 am" — a trip card already shows the date separately. */
function timeOf(value) {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
}

/** "4 hrs" / "12 acres" for a booking's requested billing quantity, or null. */
function billingLabel(booking) {
  if (booking.billing_quantity == null) return null
  return `${Number(booking.billing_quantity)} ${BILLING_UNIT[booking.service] ?? ''}`.trim()
}

export default function DispatchBoard() {
  const { data, loading, error, reload } = useApi('/dispatch')
  const [billingBooking, setBillingBooking] = useState(null) // trip whose billing modal is open

  // Keep the board live: poll the dispatch snapshot on a short interval.
  useEffect(() => {
    const id = setInterval(reload, REFRESH_MS)
    return () => clearInterval(id)
  }, [reload])

  if (loading && !data) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Dispatch Console"
        title="Dispatch Board"
        subtitle={
          error ? `Could not load the dispatch board — ${error.message}` : 'Could not reach the Dharti backend.'
        }
      />
    )
  }

  const { kpis, trips, available_resources: available, under_repair: repair, pending } = data

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Dispatch Console"
        title="Dispatch Board"
        subtitle="Live trips on the road, resource status and the requests still waiting for a machine."
        actions={
          <Button variant="primary">
            <Plus className="h-4 w-4" /> New booking
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Available Resources" value={kpis.available} tone="available" live dotTone="available" />
        <Kpi label="On Job" value={kpis.on_job} tone="brand" live dotTone="info" />
        <Kpi label="Under Repair" value={kpis.under_repair} tone="repair" dotTone="repair" live />
        <Kpi label="Unassigned Jobs" value={kpis.unassigned} tone="pending" />
      </div>

      {/* Live trips */}
      <Panel
        title="Active Trips"
        subtitle="Every booking currently holding a machine — confirmed or out running"
        action={<StatusPill status="info" label="Live" live />}
      >
        {trips.length === 0 ? (
          <EmptyState
            icon={Tractor}
            title="No active trips"
            hint="Confirmed bookings will appear here once a machine and operator are allocated."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {trips.map((t) => {
              const [label, tone] = TRIP_STATUS[t.status] ?? [t.status, 'neutral']
              const billing = billingLabel(t)
              return (
                <div
                  key={t.booking_id}
                  className="flex flex-col rounded-xl border border-slate-200 p-4 transition-shadow hover:shadow-[0_8px_24px_-16px_rgba(15,23,42,0.3)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
                        <Tractor className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{t.machine_name ?? 'Unassigned'}</p>
                        <p className="text-xs text-slate-400">
                          {SERVICE_LABEL[t.service] ?? t.service}
                          {t.implement_name ? ` · ${t.implement_name}` : ''}
                        </p>
                      </div>
                    </div>
                    <StatusPill status={tone} label={label} live={t.status === 'in_progress'} />
                  </div>

                  <dl className="mt-3 space-y-1.5 text-xs">
                    <Row icon={UserRound} value={t.farmer_name ?? '—'} strong />
                    <Row icon={Wrench} value={t.operator_name ?? 'No operator'} muted={!t.operator_name} />
                    <Row icon={MapPin} value={t.village_name ?? '—'} strong />
                    <Row
                      icon={CalendarClock}
                      value={
                        t.scheduled_start
                          ? `${timeOf(t.scheduled_start)} – ${timeOf(t.scheduled_end)}`
                          : 'Not scheduled'
                      }
                      muted={!t.scheduled_start}
                    />
                  </dl>

                  <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <Clock className="h-3.5 w-3.5 text-slate-400" />
                      <span className="font-mono text-slate-600">
                        {t.scheduled_start ? formatDate(t.scheduled_start) : '—'}
                      </span>
                    </span>
                    <span className="font-mono text-slate-400">BK-{t.booking_id}</span>
                  </div>

                  {billing ? (
                    <div className="mt-2 flex items-center justify-between rounded-lg bg-brand-50/70 px-3 py-1.5 text-xs">
                      <span className="font-semibold text-slate-500">Billed quantity</span>
                      <span className="font-mono font-bold text-brand-700">{billing}</span>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setBillingBooking(t)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 transition hover:bg-brand-100"
                  >
                    <ReceiptIndianRupee className="h-3.5 w-3.5" /> Complete &amp; bill
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </Panel>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Available resources */}
        <Panel
          title="Available Resources"
          subtitle="Ready to dispatch — machines and implements currently free"
          action={<StatusPill status="available" label={`${available.length} ready`} />}
        >
          {available.length === 0 ? (
            <EmptyState icon={Tractor} title="Nothing free" hint="Every resource is allocated or in the workshop." />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {available.map((m) => (
                <li
                  key={m.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-emerald-100 bg-emerald-50/40 px-3 py-2.5"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white text-emerald-600">
                      <Tractor className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-slate-900">{m.name}</span>
                      <span className="text-xs text-slate-400">{TYPE_LABEL[m.type] ?? m.type}</span>
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-xs text-slate-500">{Number(m.engine_hours)} hrs</span>
                </li>
              ))}
            </ul>
          )}
          {repair.length > 0 ? (
            <p className="mt-3 flex items-center gap-1.5 border-t border-slate-100 pt-3 text-xs text-amber-700">
              <AlertTriangle className="h-3.5 w-3.5" />
              {repair.length} resource{repair.length === 1 ? '' : 's'} in the workshop:{' '}
              <span className="font-semibold">{repair.map((m) => m.name).join(', ')}</span>
            </p>
          ) : null}
        </Panel>

        {/* Unassigned requests */}
        <Panel
          title="Pending Allocation"
          subtitle="Requests waiting for a machine and operator — oldest first"
          action={<StatusPill status="pending" label={`${pending.length} waiting`} />}
        >
          {pending.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="Queue is clear"
              hint="New requests will show up here for allocation."
            />
          ) : (
            <ul className="divide-y divide-slate-100">
              {pending.map((p) => {
                const billing = billingLabel(p)
                return (
                  <li key={p.booking_id} className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700">
                        <ClipboardList className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900">
                          {p.farmer_name ?? `Farmer #${p.booking_id}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          {SERVICE_LABEL[p.service] ?? p.service}
                          {p.village_name ? ` · ${p.village_name}` : ''}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 font-mono text-xs text-slate-400">
                          <CalendarClock className="h-3.5 w-3.5" />
                          {p.preferred_date ? formatDate(p.preferred_date) : 'No date set'}
                          {billing ? ` · ${billing}` : ''}
                          {` · BK-${p.booking_id}`}
                        </p>
                      </div>
                    </div>
                    <StatusPill status={p.status === 'awaiting_farmer' ? 'pending' : 'draft'} />
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>

      {billingBooking ? (
        <TripBillingModal
          booking={billingBooking}
          onClose={() => setBillingBooking(null)}
          onDone={() => {
            setBillingBooking(null)
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

function Row({ icon: Icon, value, strong = false, muted = false }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 text-slate-400" />
      <span
        className={
          muted ? 'text-slate-400' : strong ? 'font-semibold text-slate-700' : 'font-medium text-slate-600'
        }
      >
        {value}
      </span>
    </div>
  )
}
