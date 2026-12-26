import {
  BadgePercent,
  Banknote,
  CalendarClock,
  CircleDollarSign,
  HandCoins,
  LayoutDashboard,
  PhoneMissed,
  RefreshCw,
  Tractor,
  TrendingUp,
  Wallet,
  Wrench,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { LIVE_TABLES, useLiveApi } from '../../lib/realtime'
import RequestIntake from '../components/RequestIntake'
import { formatDate, paiseToRupees } from '../../lib/format'
import {
  Bar,
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
  TableShell,
  Td,
  Th,
} from '../../components/layouts/dashboard-ui'

export default function AdminDashboard() {
  const { data, loading, error, reload, live } = useLiveApi('/admin/dashboard', {
    tables: LIVE_TABLES,
    pollMs: 30000,
  })

  if (loading) return <PageSkeleton />
  if (error || !data) {
    return (
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Owner Console"
        title="Dashboard"
        subtitle="Could not reach the Dharti backend. Mock data is unavailable for this route."
      />
    )
  }

  const { owner, todayCounts, revenue, netProfit, netProfitPerMachine, khataDues, emis, subsidy } = data
  const khataTotal = khataDues.reduce((sum, v) => sum + v.amount, 0)
  const maxVillageDue = Math.max(...khataDues.map((v) => v.amount), 1)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        eyebrow="Owner Console"
        title={`Namaste, ${owner.name.split(' ')[0]}`}
        subtitle={`${owner.role} · ${owner.villages} villages · ${owner.farmers.toLocaleString('en-IN')} farmers served across the Indore cluster.`}
        actions={
          <>
            <StatusPill status={live ? 'available' : 'info'} label={live ? 'Live' : 'Polling'} live={live} />
            <Button variant="ghost" onClick={reload} aria-label="Refresh dashboard">
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Button as={Link} to="/admin/financials" variant="ghost">
              <CircleDollarSign className="h-4 w-4" /> Financials
            </Button>
            <Button as={Link} to="/admin/fleet-health" variant="primary">
              <Wrench className="h-4 w-4" /> Fleet Health
            </Button>
          </>
        }
      />

      {/* Today's counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label="Available" value={todayCounts.available} tone="available" live dotTone="available" />
        <Kpi label="In Progress" value={todayCounts.inProgress} tone="brand" live dotTone="info" />
        <Kpi label="Under Repair" value={todayCounts.underRepair} tone="repair" dotTone="repair" live />
        <Kpi label="Today's Bookings" value={todayCounts.bookings} tone="brand" icon={CalendarClock} />
        <Kpi label="Missed Calls" value={todayCounts.missedCalls} tone="pending" icon={PhoneMissed} />
        <Kpi label="Recovered" value={todayCounts.recovered} tone="available" icon={HandCoins} />
      </div>

      {/* Live request intake — manual, upload and scan all sync here instantly */}
      <RequestIntake onCreated={reload} />

      {/* Revenue + net profit */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Revenue"
          subtitle="Live billing across all machines"
          action={<StatusPill status="available" label="GST-exempt" />}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <MiniStat label="Today" value={paiseToRupees(revenue.today)} icon={Banknote} />
            <MiniStat label="This Week" value={paiseToRupees(revenue.week)} icon={Wallet} />
            <MiniStat label="This Month" value={paiseToRupees(revenue.month)} icon={CircleDollarSign} />
          </div>
        </Panel>

        <Panel title="Net Profit" subtitle="After diesel, repairs & spares">
          <p className="font-mono text-3xl font-extrabold text-slate-900">
            {paiseToRupees(netProfit.month)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <TrendingUp className="h-3.5 w-3.5" /> {netProfit.margin}% margin
          </p>
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <Row label="Today" value={paiseToRupees(netProfit.today)} />
            <Row label="This month" value={paiseToRupees(netProfit.month)} />
          </div>
        </Panel>
      </div>

      {/* Net profit per machine */}
      <Panel
        title="Net Profit per Machine"
        subtitle="Revenue minus diesel, repairs and spares — this month"
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Machine</Th>
              <Th>Type</Th>
              <Th className="text-right">Hours</Th>
              <Th className="text-right">Revenue</Th>
              <Th className="text-right">Diesel</Th>
              <Th className="text-right">Repairs</Th>
              <Th className="text-right">Spares</Th>
              <Th className="text-right">Net</Th>
            </>
          }
        >
          {netProfitPerMachine.map((m) => (
            <tr key={m.id} className="hover:bg-slate-50/70">
              <Td className="font-semibold text-slate-900">
                <span className="flex items-center gap-2">
                  <Tractor className="h-4 w-4 text-brand-500" />
                  {m.name}
                </span>
              </Td>
              <Td className="text-slate-500">{m.type}</Td>
              <Td className="text-right font-mono">{m.hours}</Td>
              <Td className="text-right font-mono">{paiseToRupees(m.revenue)}</Td>
              <Td className="text-right font-mono text-slate-500">{paiseToRupees(m.diesel)}</Td>
              <Td className="text-right font-mono text-slate-500">{paiseToRupees(m.repairs)}</Td>
              <Td className="text-right font-mono text-slate-500">{paiseToRupees(m.spares)}</Td>
              <Td className="text-right font-mono font-bold text-emerald-700">
                {paiseToRupees(m.net)}
              </Td>
            </tr>
          ))}
        </TableShell>
      </Panel>

      {/* Khata dues + EMIs */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Village Khata Dues"
          subtitle="Credit-book balances by village cluster"
          action={
            <span className="font-mono text-sm font-bold text-slate-900">
              {paiseToRupees(khataTotal)}
            </span>
          }
        >
          {khataDues.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No pending khata dues.</p>
          ) : (
            <ul className="space-y-3.5">
              {khataDues.map((v) => (
                <li key={v.village}>
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="font-semibold text-slate-700">{v.village}</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {paiseToRupees(v.amount)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <Bar pct={(v.amount / maxVillageDue) * 100} tone="pending" height="h-1.5" />
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {v.farmers} farmers · {v.ageDays}d
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Machine EMIs" subtitle="Loan schedule & payment status">
          {emis.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">No active machine EMIs.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {emis.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{e.name}</p>
                    <p className="text-xs text-slate-400">
                      Due {formatDate(e.dueAt)} · <span className="font-mono">{e.id}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {paiseToRupees(e.amount)}
                    </span>
                    <StatusPill status={e.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Subsidy */}
      <Panel
        title={`${subsidy.percent}% Harvester Subsidy`}
        subtitle={`${subsidy.scheme} — ${subsidy.machine}`}
        action={<StatusPill status={subsidy.percent > 0 ? 'ok' : 'info'} label={`${subsidy.percent}% sanctioned`} />}
      >
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div>
            <div className="mb-2 flex items-end justify-between">
              <span className="font-mono text-2xl font-extrabold text-slate-900">
                {subsidy.sanctioned > 0 ? paiseToRupees(subsidy.sanctioned) : `${subsidy.percent}%`}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {subsidy.total > 0 ? `of ${paiseToRupees(subsidy.total)} machine cost` : 'of machine cost'}
              </span>
            </div>
            <Bar pct={subsidy.percent} tone="brand" />
            <div className="mt-4 flex flex-wrap gap-2">
              {subsidy.stages.map((s) => (
                <span
                  key={s.name}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
                    s.done
                      ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                      : 'bg-amber-50 text-amber-700 ring-amber-200'
                  }`}
                >
                  {s.name}
                </span>
              ))}
            </div>
          </div>
          <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl bg-brand-50 ring-1 ring-brand-100">
            <BadgePercent className="h-8 w-8 text-brand-600" />
          </div>
        </div>
      </Panel>
    </div>
  )
}

function MiniStat({ label, value, icon: Icon }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </span>
        <Icon className="h-4 w-4 text-brand-500" />
      </div>
      <p className="mt-1.5 font-mono text-xl font-bold text-slate-900">{value}</p>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="font-mono font-semibold text-slate-900">{value}</span>
    </div>
  )
}

function PageSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
      <div className="h-64 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  )
}
