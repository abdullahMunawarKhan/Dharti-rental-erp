import { useMemo, useState } from 'react'
import {
  CalendarClock,
  MapPin,
  Phone,
  Search,
  Sprout,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import { useApi } from '../../lib/api'
import { bighaToAcres, formatDate, paiseToRupees } from '../../lib/format'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

export default function Farmers() {
  const { data, loading, error } = useApi('/manager/farmers')
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    if (!data) return []
    const q = query.trim().toLowerCase()
    if (!q) return data.list
    return data.list.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.village.toLowerCase().includes(q) ||
        f.phone.includes(q),
    )
  }, [data, query])

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
  if (error || !data) {
    return (
      <PageHeader
        icon={Users}
        eyebrow="Dispatch Console"
        title="Farmers"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Users}
        eyebrow="Dispatch Console"
        title="Farmers"
        subtitle={`${data.total.toLocaleString('en-IN')} farmer profiles across ${data.villages} villages — with multiple fields in acres.`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Farmers" value={data.total.toLocaleString('en-IN')} tone="brand" icon={UserRound} />
        <Kpi label="Villages" value={data.villages} tone="neutral" icon={MapPin} />
        <Kpi
          label="Active"
          value={data.list.filter((f) => f.status === 'active').length}
          tone="available"
        />
        <Kpi
          label="Total Dues"
          value={paiseToRupees(data.list.reduce((sum, f) => sum + f.dues, 0))}
          tone="pending"
          icon={Wallet}
        />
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
          const totalAcres = f.fields.reduce((sum, fld) => sum + bighaToAcres(fld.bigha), 0)
          const totalBigha = f.fields.reduce((sum, fld) => sum + fld.bigha, 0)
          return (
            <Panel
              key={f.id}
              title={f.name}
              subtitle={`${f.village} · joined ${formatDate(f.joined)}`}
              action={<StatusPill status={f.status} />}
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5 font-mono">
                  <Phone className="h-3.5 w-3.5 text-slate-400" /> {f.phone}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-400" /> {f.fields.length} field
                  {f.fields.length > 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Wallet className="h-3.5 w-3.5 text-slate-400" /> Dues{' '}
                  <span className={`font-mono font-semibold ${f.dues > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                    {paiseToRupees(f.dues)}
                  </span>
                </span>
              </div>

              <ul className="mt-3 space-y-2">
                {f.fields.map((fld) => (
                  <li
                    key={fld.khasra}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-800">{fld.khasra}</p>
                      <p className="flex items-center gap-1.5 text-xs text-slate-400">
                        <Sprout className="h-3.5 w-3.5" /> {fld.crop}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-mono text-sm font-bold text-slate-900">
                        {bighaToAcres(fld.bigha)} acres
                      </p>
                      <p className="text-[11px] text-slate-400">{fld.bigha} bigha</p>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                <span className="text-xs text-slate-500">
                  Total holding:{' '}
                  <span className="font-mono font-semibold text-slate-700">
                    {totalAcres.toFixed(1)} acres
                  </span>{' '}
                  <span className="text-slate-400">({totalBigha.toFixed(1)} bigha)</span>
                </span>
                <Button variant="soft" size="sm">
                  View profile
                </Button>
              </div>
            </Panel>
          )
        })}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center text-sm text-slate-400">
          No farmers match “{query}”.
        </p>
      ) : null}
    </div>
  )
}
