import { useEffect, useMemo, useState } from 'react'
import {
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Clock,
  Gauge,
  PhoneIncoming,
  ReceiptIndianRupee,
  Sprout,
  Tractor,
  UserRound,
  Wrench,
  X,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { api, useApi } from '../../lib/api'
import { getNowIST } from '../../lib/dateUtils'
import { formatDate } from '../../lib/format'
import { useLiveReload } from '../../lib/live'
import { Toggle } from '../../components/ui'
import TripBillingModal from '../../components/TripBillingModal'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
  TableShell,
  Td,
  Th,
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

/** service -> [main machine type, implement type or null] — mirrors the backend `NEEDS`. */
const NEEDS = {
  rotavator: ['tractor', 'rotavator'],
  seed_drill: ['tractor', 'seed_drill'],
  harvester: ['harvester', null],
  straw_reaper: ['tractor', 'straw_reaper'],
}

/** service -> billing unit label — mirrors the backend (hours for rotavator, acres otherwise). */
const BILLING_UNIT = {
  rotavator: 'hrs',
  seed_drill: 'acres',
  harvester: 'acres',
  straw_reaper: 'acres',
}

/** "4 hrs" / "12 acres" for a booking's requested billing quantity, or "—". */
function billingLabel(booking) {
  if (booking.billing_quantity == null) return '—'
  return `${Number(booking.billing_quantity)} ${BILLING_UNIT[booking.service] ?? ''}`.trim()
}

/** Field size: the confirmed acres, else what the farmer said on the phone ("3 bigha"), or "—". */
function fieldSizeLabel(booking) {
  if (booking.estimated_acres) return `${Number(booking.estimated_acres)}`
  const { field_size: size, field_unit: unit } = booking.details ?? {}
  if (!(Number(size) > 0)) return '—'
  return unit === 'acre' ? `${Number(size)}` : `${Number(size)} ${unit ?? ''}`.trim()
}

const FROM_PHONE = ['call', 'missed_call']

/** Booking status -> [label, pill tone]. Tones are ones StatusPill already resolves. */
const STATUS_META = {
  draft: ['Draft', 'pending'],
  awaiting_farmer: ['Awaiting Farmer', 'pending'],
  confirmed: ['Confirmed', 'scheduled'],
  in_progress: ['In Progress', 'in_progress'],
  done: ['Done', 'completed'],
  billed: ['Billed', 'paid'],
  cancelled: ['Cancelled', 'failed'],
}

const PENDING = ['draft', 'awaiting_farmer']
const ACTIVE = ['confirmed', 'in_progress']
const FINISHED = ['done', 'billed']

const TABS = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'active', label: 'Confirmed' },
  { value: 'finished', label: 'Completed' },
]
const GROUP = { pending: PENDING, active: ACTIVE, finished: FINISHED }

export default function Bookings() {
  const { data, loading, error, reload } = useApi('/bookings')
  useLiveReload('bookings', reload)
  const [tab, setTab] = useState('all')
  const [allocating, setAllocating] = useState(null) // booking whose allocate modal is open
  const [viewing, setViewing] = useState(null) // confirmed booking whose details modal is open
  const [billing, setBilling] = useState(null) // booking whose billing & release modal is open
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data])

  const stats = useMemo(
    () => ({
      total: rows.length,
      pending: rows.filter((b) => PENDING.includes(b.status)).length,
      active: rows.filter((b) => ACTIVE.includes(b.status)).length,
      finished: rows.filter((b) => FINISHED.includes(b.status)).length,
    }),
    [rows],
  )

  const filtered = useMemo(
    () => (tab === 'all' ? rows : rows.filter((b) => (GROUP[tab] ?? []).includes(b.status))),
    [rows, tab],
  )

  async function allocate(bookingId, payload) {
    await api.post(`/bookings/${bookingId}/confirm`, payload)
    reload()
  }

  async function propose(bookingId, payload) {
    await api.post(`/bookings/${bookingId}/propose`, payload)
    reload()
  }

  // Keep the list (and any open window) on screen during a live reload.
  if (loading && !data) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={PhoneIncoming}
        eyebrow="Dispatch Console"
        title="Bookings"
        subtitle={
          error ? `Could not load bookings — ${error.message}` : 'Could not reach the Dharti backend.'
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={PhoneIncoming}
        eyebrow="Dispatch Console"
        title="Bookings"
        subtitle="Every service booking in the queue, straight from the database."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total Bookings" value={stats.total} tone="brand" icon={ClipboardList} />
        <Kpi label="Pending" value={stats.pending} tone="pending" icon={CalendarDays} />
        <Kpi label="Confirmed" value={stats.active} tone="neutral" icon={Gauge} />
        <Kpi label="Completed" value={stats.finished} tone="available" icon={Sprout} />
      </div>

      <Panel
        title="Booking Queue"
        subtitle="Oldest request first"
        action={<Toggle options={TABS} value={tab} onChange={setTab} size="sm" />}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Farmer</Th>
              <Th>Service</Th>
              <Th>Village</Th>
              <Th>Preferred</Th>
              <Th className="text-right">Acres</Th>
              <Th className="text-right">Billing</Th>
              <Th>Status</Th>
              <Th>Requested</Th>
            </>
          }
        >
          {filtered.map((b) => {
            const [statusLabel, tone] = STATUS_META[b.status] ?? [b.status, 'neutral']
            // A draft can be allocated; an active booking (confirmed / running) opens its details,
            // from where staff can complete the trip and generate the bill.
            const active = ACTIVE.includes(b.status)
            return (
              <tr
                key={b.id}
                onClick={active ? () => setViewing(b) : undefined}
                className={`hover:bg-slate-50/70 ${active ? 'cursor-pointer' : ''}`}
              >
                <Td>
                  <span className="flex items-center gap-2 font-semibold text-slate-900">
                    <UserRound className="h-3.5 w-3.5 text-slate-400" />
                    {b.farmer_name ?? `Farmer #${b.farmer_id ?? '—'}`}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-slate-400">
                    BK-{b.id}
                    {FROM_PHONE.includes(b.source) ? (
                      <span className="inline-flex items-center gap-1 rounded bg-brand-50 px-1.5 py-0.5 font-semibold text-brand-700">
                        <PhoneIncoming className="h-3 w-3" /> Phone call
                      </span>
                    ) : null}
                  </span>
                </Td>
                <Td className="text-slate-600">
                  {SERVICE_LABEL[b.service] ?? b.service}
                  {b.details?.crop ? (
                    <span className="block text-xs capitalize text-slate-400">{b.details.crop}</span>
                  ) : null}
                </Td>
                <Td className="text-slate-600">{b.village_name ?? '—'}</Td>
                <Td className="font-mono text-xs text-slate-500">
                  {b.preferred_date ? formatDate(b.preferred_date) : '—'}
                </Td>
                <Td className="text-right font-mono text-slate-700">
                  {fieldSizeLabel(b)}
                </Td>
                <Td className="text-right font-mono text-slate-700">{billingLabel(b)}</Td>
                <Td>
                  {PENDING.includes(b.status) ? (
                    <button
                      type="button"
                      onClick={() => setAllocating(b)}
                      title="Allocate resources"
                      className="rounded-full transition hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-brand-200"
                    >
                      <StatusPill status={tone} label={statusLabel} />
                    </button>
                  ) : (
                    <StatusPill status={tone} label={statusLabel} />
                  )}
                </Td>
                <Td className="font-mono text-xs text-slate-500">
                  {formatDate(b.created_at, { withTime: true })}
                </Td>
              </tr>
            )
          })}
          {filtered.length === 0 ? (
            <tr>
              <Td className="py-8 text-center text-slate-400">No bookings in this view.</Td>
            </tr>
          ) : null}
        </TableShell>
      </Panel>

      {allocating ? (
        <AllocateModal
          booking={allocating}
          onClose={() => setAllocating(null)}
          onSubmit={allocate}
          onPropose={propose}
        />
      ) : null}

      {viewing ? (
        <BookingDetailsModal
          booking={viewing}
          onClose={() => setViewing(null)}
          onBill={(b) => {
            setViewing(null)
            setBilling(b)
          }}
        />
      ) : null}

      {billing ? (
        <TripBillingModal
          booking={billing}
          onClose={() => setBilling(null)}
          onDone={() => {
            setBilling(null)
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

/** Turn a Date into the `YYYY-MM-DDTHH:mm` shape a datetime-local input wants. */
function toLocalInput(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

/** Read-only view of a confirmed booking's allocated resources, operator and schedule. */
function BookingDetailsModal({ booking, onClose, onBill }) {
  const machines = useApi('/machines')
  const operators = useApi('/operators')
  const [statusLabel, tone] = STATUS_META[booking.status] ?? [booking.status, 'neutral']
  const canBill = ACTIVE.includes(booking.status)

  const machine = (machines.data ?? []).find((m) => m.id === booking.machine_id)
  const implement = (machines.data ?? []).find((m) => m.id === booking.implement_id)
  const operator = (operators.data ?? []).find((o) => o.id === booking.operator_id)

  const machineLabel = machine ? `${machine.name} · RS-${machine.id}` : booking.machine_id ? `RS-${booking.machine_id}` : '—'
  const implementLabel = implement
    ? `${implement.name} · RS-${implement.id}`
    : booking.implement_id
      ? `RS-${booking.implement_id}`
      : 'Not used'
  const operatorLabel = operator
    ? `${operator.name} · OP-${String(operator.id).padStart(3, '0')}`
    : booking.operator_id
      ? `OP-${String(booking.operator_id).padStart(3, '0')}`
      : '—'

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <ClipboardList className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Booking details</h2>
              <p className="text-xs text-slate-400">
                BK-{booking.id} · {booking.farmer_name ?? 'Farmer'} ·{' '}
                {SERVICE_LABEL[booking.service] ?? booking.service}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Status
            </span>
            <StatusPill status={tone} label={statusLabel} />
          </div>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Allocated resources
            </h3>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              <DetailRow icon={Tractor} label="Main machine" value={machineLabel} />
              <DetailRow icon={Wrench} label="Implement" value={implementLabel} />
              <DetailRow icon={UserRound} label="Operator" value={operatorLabel} />
            </dl>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Schedule
            </h3>
            <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              <DetailRow
                icon={CalendarClock}
                label="Dispatch"
                value={booking.dispatch_at ? formatDate(booking.dispatch_at, { withTime: true }) : '—'}
              />
              <DetailRow
                icon={CalendarDays}
                label="Start"
                value={booking.scheduled_start ? formatDate(booking.scheduled_start, { withTime: true }) : '—'}
              />
              <DetailRow
                icon={CalendarDays}
                label="End"
                value={booking.scheduled_end ? formatDate(booking.scheduled_end, { withTime: true }) : '—'}
              />
              <DetailRow
                icon={Clock}
                label="Duration"
                value={
                  booking.estimated_hours
                    ? `${Number(booking.estimated_hours)} hrs · ${booking.estimated_acres ? `${Number(booking.estimated_acres)} acres` : '—'}`
                    : '—'
                }
              />
              <DetailRow
                icon={Clock}
                label="Billed quantity"
                value={billingLabel(booking)}
              />
              <DetailRow
                icon={Clock}
                label="Delivery ETA"
                value={booking.delivery_eta_mins != null ? `${booking.delivery_eta_mins} mins` : '—'}
              />
              <DetailRow
                icon={Clock}
                label="Free from"
                value={booking.scheduled_end ? formatDate(booking.scheduled_end, { withTime: true }) : '—'}
              />
            </dl>
          </section>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          {canBill ? (
            <p className="mr-auto text-xs text-slate-400">
              Completing closes the booking and frees its resources.
            </p>
          ) : null}
          <Button type="button" variant="ghost" onClick={onClose}>
            Close
          </Button>
          {canBill ? (
            <Button type="button" variant="primary" onClick={() => onBill(booking)}>
              <ReceiptIndianRupee className="h-4 w-4" /> Complete &amp; bill
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function DetailRow({ icon: Icon, label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
      <dt className="flex items-center gap-2 text-xs font-medium text-slate-500">
        <Icon className="h-3.5 w-3.5 text-slate-400" />
        {label}
      </dt>
      <dd className="text-right font-mono text-xs text-slate-800">{value}</dd>
    </div>
  )
}

function AllocateModal({ booking, onClose, onSubmit, onPropose }) {
  const machines = useApi('/machines')
  const operators = useApi('/operators')

  const [machineType, implementType] = NEEDS[booking.service] ?? [null, null]
  const [machineId, setMachineId] = useState('')
  const [implementId, setImplementId] = useState('')
  const [operatorId, setOperatorId] = useState('')
  const [start, setStart] = useState(() => {
    const base = booking.preferred_date ? new Date(`${booking.preferred_date}T08:00`) : getNowIST()
    return toLocalInput(base)
  })
  const [hours, setHours] = useState(() => {
    if (booking.estimated_hours != null && Number(booking.estimated_hours) > 0) {
      return Number(booking.estimated_hours)
    }
    if (
      BILLING_UNIT[booking.service] === 'hrs' &&
      booking.billing_quantity != null &&
      Number(booking.billing_quantity) > 0
    ) {
      return Number(booking.billing_quantity)
    }
    return 2
  })
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(null) // 'confirm' | 'propose' while sending
  const [err, setErr] = useState(null)

  // Available machines of a given type, most engine hours first.
  const optionsFor = useMemo(() => {
    const all = Array.isArray(machines.data) ? machines.data : []
    return (type) =>
      all
        .filter((m) => m.type === type && m.status === 'available')
        .sort((a, b) => Number(b.engine_hours) - Number(a.engine_hours))
  }, [machines.data])

  const machineOptions = machineType ? optionsFor(machineType) : []
  const implementOptions = implementType ? optionsFor(implementType) : []
  const operatorOptions = useMemo(() => {
    const all = Array.isArray(operators.data) ? operators.data : []
    return all
      .filter((o) => o.status === 'active')
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [operators.data])

  // Default each dropdown to the first available option once data lands.
  useEffect(() => {
    if (!machineId && machineOptions.length) setMachineId(String(machineOptions[0].id))
  }, [machineOptions, machineId])
  useEffect(() => {
    if (implementType && !implementId && implementOptions.length) {
      setImplementId(String(implementOptions[0].id))
    }
  }, [implementType, implementOptions, implementId])
  useEffect(() => {
    if (!operatorId && operatorOptions.length) setOperatorId(String(operatorOptions[0].id))
  }, [operatorOptions, operatorId])

  const loadingLists = machines.loading || operators.loading
  const serviceUnsupported = booking.service === 'small_tool'

  async function handleSubmit(e) {
    e.preventDefault()
    // The button that was pressed: confirm now, or send this plan to the farmer's app as an offer.
    const action = e.nativeEvent.submitter?.value === 'propose' ? 'propose' : 'confirm'
    setSaving(action)
    setErr(null)
    try {
      const plan = {
        start: new Date(start).toISOString(),
        hours: Number(hours),
        operator_id: Number(operatorId),
        machine_id: Number(machineId),
        implement_id: implementType ? Number(implementId) : null,
      }
      if (action === 'propose') await onPropose(booking.id, { ...plan, reason: reason.trim() || null })
      else await onSubmit(booking.id, plan)
      onClose()
    } catch (e2) {
      setErr(e2?.message || 'Could not allocate resources')
      setSaving(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <Tractor className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Allocate resources</h2>
              <p className="text-xs text-slate-400">
                BK-{booking.id} · {booking.farmer_name ?? 'Farmer'} ·{' '}
                {SERVICE_LABEL[booking.service] ?? booking.service}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-4 px-5 py-5">
          {booking.billing_quantity != null ? (
            <div className="flex items-center justify-between rounded-lg bg-brand-50/70 px-3 py-2 text-xs">
              <span className="font-semibold text-slate-600">Requested quantity</span>
              <span className="font-mono font-bold text-brand-700">{billingLabel(booking)}</span>
            </div>
          ) : null}

          {serviceUnsupported ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              Small tools are allocated on the Small Tools screen.
            </p>
          ) : null}

          {machineType ? (
            <Field
              label={`${TYPE_LABEL[machineType] ?? machineType} (main machine)`}
              icon={Tractor}
            >
              <Select
                value={machineId}
                onChange={setMachineId}
                disabled={loadingLists || machineOptions.length === 0}
                options={machineOptions}
                placeholder={loadingLists ? 'Loading…' : 'No available machines'}
              />
            </Field>
          ) : null}

          {implementType ? (
            <Field label={`${TYPE_LABEL[implementType] ?? implementType} (implement)`} icon={Wrench}>
              <Select
                value={implementId}
                onChange={setImplementId}
                disabled={loadingLists || implementOptions.length === 0}
                options={implementOptions}
                placeholder={loadingLists ? 'Loading…' : 'No available implements'}
              />
            </Field>
          ) : null}

          <Field label="Operator" icon={UserRound}>
            <select
              value={operatorId}
              onChange={(e) => setOperatorId(e.target.value)}
              disabled={loadingLists || operatorOptions.length === 0}
              className={inputClass}
            >
              <option value="">
                {loadingLists ? 'Loading…' : operatorOptions.length ? 'Select operator' : 'No active operators'}
              </option>
              {operatorOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name} · OP-{String(o.id).padStart(3, '0')}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Start" icon={CalendarClock}>
              <input
                type="datetime-local"
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Hours">
              <input
                type="number"
                min="0.5"
                max="14"
                step="0.5"
                required
                value={hours}
                onChange={(e) => setHours(e.target.value)}
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Message to the farmer (if you send it as an offer)">
            <input
              type="text"
              maxLength={200}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why the day, time or machine is different"
              className={inputClass}
            />
          </Field>

          {booking.status === 'awaiting_farmer' ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
              An offer is waiting for the farmer&apos;s answer. Confirm only if they agreed on the phone.
            </p>
          ) : null}

          {err ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={Boolean(saving)}>
            Cancel
          </Button>
          <Button
            type="submit"
            value="propose"
            variant="ghost"
            disabled={Boolean(saving) || serviceUnsupported || loadingLists}
          >
            {saving === 'propose' ? 'Sending…' : 'Send to farmer'}
          </Button>
          <Button type="submit" disabled={Boolean(saving) || serviceUnsupported || loadingLists}>
            {saving === 'confirm' ? 'Allocating…' : 'Confirm allocation'}
          </Button>
        </div>
      </form>
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200 disabled:bg-slate-50 disabled:text-slate-400'

function Field({ label, icon: Icon, children }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
        {Icon ? <Icon className="h-3.5 w-3.5 text-slate-400" /> : null}
        {label}
      </span>
      {children}
    </label>
  )
}

function Select({ value, onChange, options, disabled, placeholder }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={disabled}
      className={inputClass}
    >
      <option value="">{options.length ? placeholder ?? 'Select' : placeholder}</option>
      {options.map((m) => (
        <option key={m.id} value={m.id}>
          {m.name} · {Number(m.engine_hours)} hrs · RS-{m.id}
        </option>
      ))}
    </select>
  )
}
