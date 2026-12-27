import { useMemo, useState } from 'react'
import { Fuel, Gauge, PackageCheck, Plus, Search, Tractor, Wrench, X } from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { api, useApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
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

/** Machine types — must match the `machines.type` CHECK constraint in the database. */
const TYPES = [
  { value: 'tractor', label: 'Tractor' },
  { value: 'rotavator', label: 'Rotavator' },
  { value: 'seed_drill', label: 'Seed Drill' },
  { value: 'harvester', label: 'Combine Harvester' },
  { value: 'straw_reaper', label: 'Straw Reaper' },
]
const TYPE_LABEL = Object.fromEntries(TYPES.map((t) => [t.value, t.label]))

const STATUSES = ['available', 'allocated', 'under_repair']

/** Booking statuses that still hold a machine (mirrors the backend ACTIVE). */
const ACTIVE = ['confirmed', 'in_progress']

const EMPTY_DRAFT = {
  name: '',
  type: 'tractor',
  has_engine: true,
  engine_hours: '',
  next_service_hours: '',
  status: 'available',
}

export default function Resources() {
  const { data, loading, error, reload } = useApi('/machines')
  const bookings = useApi('/bookings')
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const bookingRows = useMemo(
    () => (Array.isArray(bookings.data) ? bookings.data : []),
    [bookings.data],
  )
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState(null) // null = add modal closed
  const [editing, setEditing] = useState(null) // machine whose status modal is open
  const [billing, setBilling] = useState(null) // trip whose billing & release modal is open

  const stats = useMemo(() => {
    const total = rows.length
    const available = rows.filter((r) => r.status === 'available').length
    const allocated = rows.filter((r) => r.status === 'allocated').length
    const repair = rows.filter((r) => r.status === 'under_repair').length
    const engine = rows.filter((r) => r.has_engine).length
    return { total, available, allocated, repair, engine }
  }, [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) =>
      [r.id, r.name, r.type, TYPE_LABEL[r.type], r.status, r.created_at]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    )
  }, [rows, query])

  async function saveResource(payload) {
    await api.post('/machines', payload)
    reload()
  }

  async function saveStatus(machineId, status) {
    // Freeing an allocated machine means the trip is over: settle its bill first, which
    // releases the machine (and its implement + operator) as part of billing.
    if (status === 'available') {
      const trip = bookingRows.find(
        (b) => (b.machine_id === machineId || b.implement_id === machineId) && ACTIVE.includes(b.status),
      )
      if (trip) {
        setEditing(null)
        setBilling(trip)
        return
      }
    }
    await api.patch(`/machines/${machineId}/status`, { status })
    reload()
  }

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={Tractor}
        eyebrow="Dispatch Console"
        title="Resources"
        subtitle={error ? `Could not load machines — ${error.message}` : 'Could not reach the Dharti backend.'}
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Tractor}
        eyebrow="Dispatch Console"
        title="Resources"
        subtitle="Every machine and asset in the fleet — engine hours and service due in one place."
        actions={
          <Button onClick={() => setDraft({ ...EMPTY_DRAFT })}>
            <Plus className="h-4 w-4" /> Add new resource
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Total Resources" value={stats.total} tone="brand" icon={Tractor} />
        <Kpi label="Available" value={stats.available} tone="available" icon={Gauge} />
        <Kpi label="Allocated" value={stats.allocated} tone="neutral" icon={PackageCheck} />
        <Kpi label="Under Repair" value={stats.repair} tone="repair" icon={Wrench} />
        <Kpi label="Engine-driven" value={stats.engine} tone="neutral" icon={Fuel} />
      </div>

      <Panel
        title="Resource Register"
        subtitle="All machines and assets"
        action={
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search resources…"
              className="w-56 rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
            />
          </div>
        }
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Resource</Th>
              <Th>Type</Th>
              <Th>Engine</Th>
              <Th className="text-right">Service Due</Th>
              <Th>Status</Th>
              <Th>Created</Th>
            </>
          }
        >

          {filtered.map((r) => {
            const dueIn = r.has_engine ? Number(r.next_service_hours) - Number(r.engine_hours) : null
            const serviceSoon = dueIn !== null && dueIn <= 20
            return (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <Td>
                  <span className="block font-semibold text-slate-900">{r.name}</span>
                  <span className="text-xs text-slate-400">RS-{r.id}</span>
                </Td>
                <Td className="text-slate-600">{TYPE_LABEL[r.type] ?? r.type}</Td>
                <Td className="font-mono text-xs text-slate-500">
                  {r.has_engine ? `${Number(r.engine_hours)} hrs` : '—'}
                </Td>
                <Td className={`text-right font-mono ${serviceSoon ? 'text-amber-700' : 'text-slate-600'}`}>
                  {r.has_engine ? `${Number(r.next_service_hours)} hrs` : '—'}
                </Td>
                <Td>
                  <button
                    type="button"
                    onClick={() => setEditing(r)}
                    title="Change status"
                    className="rounded-full transition hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-brand-200"
                  >
                    <StatusPill status={r.status} />
                  </button>
                </Td>
                <Td className="font-mono text-xs text-slate-500">{formatDate(r.created_at)}</Td>
              </tr>
            )
          })}
          {filtered.length === 0 ? (
            <tr>
              <Td className="py-8 text-center text-slate-400">No resources match your search.</Td>
            </tr>
          ) : null}
        </TableShell>
      </Panel>

      {draft ? (
        <AddResourceModal
          draft={draft}
          setDraft={setDraft}
          onClose={() => setDraft(null)}
          onSubmit={saveResource}
        />
      ) : null}

      {editing ? (
        <StatusModal op={editing} onClose={() => setEditing(null)} onSubmit={saveStatus} />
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

function AddResourceModal({ draft, setDraft, onClose, onSubmit }) {
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const set = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }))

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      await onSubmit({
        name: draft.name.trim(),
        type: draft.type,
        has_engine: draft.has_engine,
        engine_hours: Number(draft.engine_hours) || 0,
        next_service_hours: Number(draft.next_service_hours) || 0,
        status: draft.status,
      })
      onClose()
    } catch (e2) {
      setErr(e2?.message || 'Could not save resource')
    } finally {
      setSaving(false)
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
            <h2 className="text-sm font-bold text-slate-900">Add new resource</h2>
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

        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2">
            <input
              required
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Mahindra 575 DI"
              className={inputClass}
            />
          </Field>

          <Field label="Type">
            <select value={draft.type} onChange={(e) => set('type', e.target.value)} className={inputClass}>
              {TYPES.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Status">
            <select value={draft.status} onChange={(e) => set('status', e.target.value)} className={inputClass}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s.replace('_', ' ')}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Has engine" className="sm:col-span-2">
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={draft.has_engine}
                onChange={(e) => set('has_engine', e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-300"
              />
              Engine-driven machine (track engine &amp; service hours)
            </label>
          </Field>

          {draft.has_engine ? (
            <>
              <Field label="Engine hours">
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={draft.engine_hours}
                  onChange={(e) => set('engine_hours', e.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </Field>
              <Field label="Next service (hrs)">
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={draft.next_service_hours}
                  onChange={(e) => set('next_service_hours', e.target.value)}
                  placeholder="250"
                  className={inputClass}
                />
              </Field>
            </>
          ) : null}

          {err ? (
            <p className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              {err}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            <Plus className="h-4 w-4" /> {saving ? 'Saving…' : 'Save resource'}
          </Button>
        </div>
      </form>
    </div>
  )
}

function StatusModal({ op, onClose, onSubmit }) {
  const [status, setStatus] = useState(
    op.status === 'available' ? 'under_repair' : 'available',
  )
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      await onSubmit(op.id, status)
      onClose()
    } catch (e2) {
      setErr(e2?.message || 'Could not update status')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <Tractor className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Change status</h2>
              <p className="text-xs text-slate-400">
                {op.name} · RS-{op.id}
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

        <div className="space-y-2 px-5 py-5">
          <p className="text-xs text-slate-500">
            Current status: <StatusPill status={op.status} />
          </p>
          <div className="grid grid-cols-3 gap-2">
            {STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium capitalize transition ${
                  status === s
                    ? 'border-brand-300 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {s.replace('_', ' ')}
              </button>
            ))}
          </div>
          {err ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || status === op.status}>
            {saving ? 'Saving…' : 'Save status'}
          </Button>
        </div>
      </form>
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200'

function Field({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
    </label>
  )
}
