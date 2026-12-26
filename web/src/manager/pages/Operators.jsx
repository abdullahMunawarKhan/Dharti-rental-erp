import { useMemo, useState } from 'react'
import { BadgeCheck, Clock, Phone, Search, UserRound, UserRoundX, X } from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { api, useApi } from '../../lib/api'
import { paiseToRupees } from '../../lib/format'
import { Button, Kpi, PageHeader, StatusPill } from '../../components/layouts/dashboard-ui'

/** Operator statuses — must match `operators.status` in the database. */
const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'on_duty', label: 'On Duty' },
  { value: 'on_leave', label: 'On Leave' },
]

export default function Operators() {
  const { data, loading, error, reload } = useApi('/operators')
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // operator whose status modal is open

  const stats = useMemo(() => {
    const total = rows.length
    const active = rows.filter((r) => r.status === 'active').length
    const onDuty = rows.filter((r) => r.status === 'on_duty').length
    const onLeave = rows.filter((r) => r.status === 'on_leave').length
    return { total, active, onDuty, onLeave }
  }, [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) =>
      [r.id, r.name, r.phone, r.status].filter(Boolean).some((v) =>
        String(v).toLowerCase().includes(q),
      ),
    )
  }, [rows, query])

  async function saveStatus(operatorId, status) {
    await api.patch(`/operators/${operatorId}/status`, { status })
    reload()
  }

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={UserRound}
        eyebrow="Dispatch Console"
        title="Operators"
        subtitle={error ? `Could not load operators — ${error.message}` : 'Could not reach the Dharti backend.'}
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={UserRound}
        eyebrow="Dispatch Console"
        title="Operators"
        subtitle="Every field operator on the roster — availability and hourly rate at a glance."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Total Operators" value={stats.total} tone="brand" icon={UserRound} />
        <Kpi label="Active" value={stats.active} tone="available" icon={BadgeCheck} />
        <Kpi label="On Duty" value={stats.onDuty} tone="neutral" icon={Clock} />
        <Kpi label="On Leave" value={stats.onLeave} tone="pending" icon={UserRoundX} />
      </div>

      <div className="relative w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search operators…"
          className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-400">
          No operators match your search.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((op) => (
            <OperatorCard key={op.id} op={op} onEditStatus={() => setEditing(op)} />
          ))}
        </div>
      )}

      {editing ? (
        <StatusModal
          op={editing}
          onClose={() => setEditing(null)}
          onSubmit={saveStatus}
        />
      ) : null}
    </div>
  )
}

function OperatorCard({ op, onEditStatus }) {
  const initials = (op.name || '?')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-brand-200 hover:shadow-[0_4px_16px_rgba(37,99,235,0.08)]">
      <div className="flex items-start gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-600 ring-1 ring-brand-100">
          {initials || <UserRound className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-bold tracking-tight text-slate-900">{op.name}</h3>
          <p className="font-mono text-xs text-slate-400">OP-{String(op.id).padStart(3, '0')}</p>
        </div>
        <button
          type="button"
          onClick={onEditStatus}
          title="Change status"
          className="rounded-full transition hover:opacity-80 focus:outline-none focus:ring-2 focus:ring-brand-200"
        >
          <StatusPill status={op.status} />
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Phone</dt>
          <dd className="mt-0.5 flex items-center gap-1.5 font-mono text-sm text-slate-700">
            <Phone className="h-3.5 w-3.5 text-slate-400" />
            {op.phone || '—'}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Rate</dt>
          <dd className="mt-0.5 font-mono text-sm text-slate-700">
            {paiseToRupees(op.hourly_rate_paise)}
            <span className="text-xs text-slate-400">/hr</span>
          </dd>
        </div>
      </dl>
    </article>
  )
}

function StatusModal({ op, onClose, onSubmit }) {
  const [status, setStatus] = useState(op.status)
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
              <UserRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Change status</h2>
              <p className="text-xs text-slate-400">{op.name}</p>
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
                key={s.value}
                type="button"
                onClick={() => setStatus(s.value)}
                className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                  status === s.value
                    ? 'border-brand-300 bg-brand-50 text-brand-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {s.label}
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
