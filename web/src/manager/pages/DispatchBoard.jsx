import { useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  LayoutDashboard,
  Lock,
  MapPin,
  Plus,
  Tractor,
  UserRound,
} from 'lucide-react'
import { useApi } from '../../lib/api'
import { paiseToRupees } from '../../lib/format'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

export default function DispatchBoard() {
  const { data, loading, error } = useApi('/manager/dispatch')
  const [assigned, setAssigned] = useState({})

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
  if (error || !data) {
    return (
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Dispatch Console"
        title="Dispatch Board"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { kpis, machines, locks } = data

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Dispatch Console"
        title="Dispatch Board"
        subtitle="Live machine inventory, today's schedule and double-booking locks."
        actions={
          <Button variant="primary">
            <Plus className="h-4 w-4" /> New booking
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Available" value={kpis.available} tone="available" live dotTone="available" />
        <Kpi label="On Job" value={kpis.onJob} tone="brand" live dotTone="info" />
        <Kpi label="Under Repair" value={kpis.underRepair} tone="repair" dotTone="repair" live />
        <Kpi label="Unassigned" value={kpis.unassigned} tone="pending" />
      </div>

      {/* Live inventory */}
      <Panel
        title="Live Inventory Showcase"
        subtitle="All machines with operator, village and today's time window"
        action={<StatusPill status="info" label="Realtime" live />}
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {machines.map((m) => {
            const isAssigned = assigned[m.id]
            const canAssign = m.status !== 'under_repair'
            return (
              <div
                key={m.id}
                className="flex flex-col rounded-xl border border-slate-200 p-4 transition-shadow hover:shadow-[0_8px_24px_-16px_rgba(15,23,42,0.3)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
                      <Tractor className="h-4.5 w-4.5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{m.name}</p>
                      <p className="text-xs text-slate-400">{m.type}</p>
                    </div>
                  </div>
                  <StatusPill status={m.status} live={m.status === 'in_progress'} />
                </div>

                <dl className="mt-3 space-y-1.5 text-xs">
                  <div className="flex items-center gap-2 text-slate-500">
                    <UserRound className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-semibold text-slate-700">{m.operator}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-semibold text-slate-700">{m.village}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-500">
                    <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                    <span className="font-mono font-semibold text-slate-700">{m.window}</span>
                  </div>
                </dl>

                <div className="mt-4 border-t border-slate-100 pt-3">
                  <Button
                    variant={isAssigned ? 'soft' : 'ghost'}
                    size="sm"
                    className="w-full"
                    disabled={!canAssign || isAssigned}
                    onClick={() => setAssigned((prev) => ({ ...prev, [m.id]: true }))}
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    {isAssigned ? 'Assigned' : canAssign ? 'Assign / Reassign' : 'Under repair'}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      {/* Double-booking locks */}
      <Panel
        title="Scheduling & Double-Booking Lock"
        subtitle="Conflicting requests blocked until a machine is freed"
        action={<StatusPill status="pending" label={`${locks.length} locks`} />}
      >
        <ul className="space-y-3">
          {locks.map((l) => (
            <li
              key={l.id}
              className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700">
                  <Lock className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold text-slate-900">{l.machine}</p>
                  <p className="text-xs text-slate-600">{l.conflict}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5" /> Held by {l.heldBy}
                  </p>
                </div>
              </div>
              <Button variant="ghost" size="sm" className="shrink-0">
                Review lock
              </Button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-400">
          Estimated saving when Smart-Batching resolves this lock:{' '}
          <span className="font-mono font-semibold text-slate-600">{paiseToRupees(240000)}</span>
        </p>
      </Panel>
    </div>
  )
}
