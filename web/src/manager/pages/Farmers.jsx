import { useMemo, useState } from 'react'
import {
  CalendarClock,
  ClipboardList,
  MapPin,
  Phone,
  Search,
  Sprout,
  UserRound,
  Users,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { Kpi, PageHeader, Panel, StatusPill } from '../../components/layouts/dashboard-ui'

const CROP_LABEL = { soybean: 'Soybean', wheat: 'Wheat', other: 'Other' }

export default function Farmers() {
  const { data, loading, error } = useApi('/farmers/booked')
  const [query, setQuery] = useState('')

  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((f) =>
      [f.name, f.village_name, f.phone]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    )
  }, [rows, query])

  const stats = useMemo(
    () => ({
      farmers: rows.length,
      villages: new Set(rows.map((f) => f.village_name).filter(Boolean)).size,
      bookings: rows.reduce((sum, f) => sum + (f.bookings || 0), 0),
      open: rows.reduce((sum, f) => sum + (f.open_bookings || 0), 0),
    }),
    [rows],
  )

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={Users}
        eyebrow="Dispatch Console"
        title="Farmers"
        subtitle={
          error ? `Could not load farmers — ${error.message}` : 'Could not reach the Dharti backend.'
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        eyebrow="Dispatch Console"
        title="Farmers"
        subtitle={`${stats.farmers} farmer${stats.farmers === 1 ? '' : 's'} who have booked with the agency, across ${stats.villages} village${stats.villages === 1 ? '' : 's'}.`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Farmers" value={stats.farmers} tone="brand" icon={UserRound} />
        <Kpi label="Villages" value={stats.villages} tone="neutral" icon={MapPin} />
        <Kpi label="Bookings" value={stats.bookings} tone="neutral" icon={ClipboardList} />
        <Kpi label="Open Bookings" value={stats.open} tone="pending" icon={CalendarClock} />
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, village or phone…"
          className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-700 placeholder:text-slate-400 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((f) => {
          const fields = f.fields ?? []
          const totalAcres = fields.reduce((sum, fld) => sum + Number(fld.area_acres || 0), 0)
          const totalBigha = fields.reduce((sum, fld) => sum + Number(fld.original_bigha || 0), 0)
          const open = f.open_bookings || 0
          return (
            <Panel
              key={f.id}
              title={f.name}
              subtitle={`${f.village_name ?? 'Village not set'} · joined ${formatDate(f.created_at)}`}
              action={
                <StatusPill
                  status={open > 0 ? 'pending' : 'idle'}
                  label={open > 0 ? `${open} open` : 'No open jobs'}
                />
              }
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Phone className="h-3.5 w-3.5 text-slate-400" /> +91 {f.phone}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <ClipboardList className="h-3.5 w-3.5 text-slate-400" /> {f.bookings || 0} booking
                  {(f.bookings || 0) === 1 ? '' : 's'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sprout className="h-3.5 w-3.5 text-slate-400" /> {fields.length} field
                  {fields.length === 1 ? '' : 's'}
                </span>
              </div>

              <ul className="mt-3 space-y-2">
                {fields.map((fld) => (
                  <li
                    key={fld.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{fld.label}</p>
                      <p className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Sprout className="h-3.5 w-3.5" /> {CROP_LABEL[fld.crop] ?? '—'}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-bold text-slate-900">
                        {Number(fld.area_acres).toFixed(2)} acres
                      </p>
                      {fld.original_bigha ? (
                        <p className="text-[11px] text-slate-400">
                          {Number(fld.original_bigha)} bigha
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
                {fields.length === 0 ? (
                  <li className="rounded-xl border border-dashed border-slate-200 px-3.5 py-3 text-center text-xs text-slate-400">
                    No fields on record.
                  </li>
                ) : null}
              </ul>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-500">
                  Total holding:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {totalAcres.toFixed(2)} acres
                  </span>
                  {totalBigha > 0 ? (
                    <span className="text-slate-400"> ({totalBigha.toFixed(1)} bigha)</span>
                  ) : null}
                </span>
                <span className="text-xs text-slate-400">
                  Last booking {f.last_booking_at ? formatDate(f.last_booking_at) : '—'}
                </span>
              </div>
            </Panel>
          )
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center text-sm text-slate-400">
          {rows.length === 0
            ? 'No farmers have booked yet.'
            : `No farmers match “${query}”.`}
        </p>
      ) : null}
    </div>
  )
}
