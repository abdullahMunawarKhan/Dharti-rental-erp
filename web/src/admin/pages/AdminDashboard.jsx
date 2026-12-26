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
import { PageLoader } from '../../components/Loader'
import { Link } from 'react-router-dom'
import { LIVE_TABLES, useLiveApi } from '../../lib/realtime'
import { useLang } from '../../lib/i18n'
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
  const { t } = useLang()
  const { data, loading, error, reload, live } = useLiveApi('/admin/dashboard', {
    tables: LIVE_TABLES,
    pollMs: 30000,
  })

  if (loading) return <PageSkeleton />
  if (error || !data) {
    return (
      <PageHeader
        icon={LayoutDashboard}
        eyebrow={t('console.owner')}
        title={t('nav.dashboard')}
        subtitle={t('dash.error')}
      />
    )
  }

  const {
    owner,
    todayCounts,
    revenue,
    netProfit,
    netProfitPerMachine,
    khataDues,
    emis,
    subsidy,
    operatorPayables,
    revenueByService,
  } = data
  const khataTotal = khataDues.reduce((sum, v) => sum + v.amount, 0)
  const maxVillageDue = Math.max(...khataDues.map((v) => v.amount), 1)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={LayoutDashboard}
        eyebrow={t('console.owner')}
        title={t('dash.greeting', { name: owner.name.split(' ')[0] })}
        subtitle={t('dash.subtitle', {
          role: owner.role,
          villages: owner.villages,
          farmers: owner.farmers.toLocaleString('en-IN'),
        })}
        actions={
          <>
            <StatusPill status={live ? 'available' : 'info'} label={live ? t('common.live') : t('common.polling')} live={live} />
            <Button variant="ghost" onClick={reload} aria-label={t('common.refresh')}>
              <RefreshCw className="h-4 w-4" /> {t('common.refresh')}
            </Button>
            <Button as={Link} to="/admin/financials" variant="ghost">
              <CircleDollarSign className="h-4 w-4" /> {t('nav.financials')}
            </Button>
            <Button as={Link} to="/admin/fleet-health" variant="primary">
              <Wrench className="h-4 w-4" /> {t('nav.fleetHealth')}
            </Button>
          </>
        }
      />

      {/* Today's counts */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label={t('status.available')} value={todayCounts.available} tone="available" live dotTone="available" />
        <Kpi label={t('status.inProgress')} value={todayCounts.inProgress} tone="brand" live dotTone="info" />
        <Kpi label={t('status.underRepair')} value={todayCounts.underRepair} tone="repair" dotTone="repair" live />
        <Kpi label={t('dash.kpi.todayBookings')} value={todayCounts.bookings} tone="brand" icon={CalendarClock} />
        <Kpi label={t('dash.kpi.missedCalls')} value={todayCounts.missedCalls} tone="pending" icon={PhoneMissed} />
        <Kpi label={t('dash.kpi.recovered')} value={todayCounts.recovered} tone="available" icon={HandCoins} />
      </div>

      {/* Revenue + net profit */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('dash.revenue')}
          subtitle={t('dash.revenue.sub')}
          action={<StatusPill status="available" label={t('fin.gstExempt')} />}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <MiniStat label={t('common.today')} value={paiseToRupees(revenue.today)} icon={Banknote} />
            <MiniStat label={t('common.week')} value={paiseToRupees(revenue.week)} icon={Wallet} />
            <MiniStat label={t('common.month')} value={paiseToRupees(revenue.month)} icon={CircleDollarSign} />
          </div>
        </Panel>

        <Panel title={t('dash.netProfit')} subtitle={t('dash.netProfit.sub')}>
          <p className="font-mono text-3xl font-extrabold text-slate-900">
            {paiseToRupees(netProfit.month)}
          </p>
          <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <TrendingUp className="h-3.5 w-3.5" /> {t('dash.margin', { pct: netProfit.margin })}
          </p>
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <Row label={t('common.today')} value={paiseToRupees(netProfit.today)} />
            <Row label={t('common.month')} value={paiseToRupees(netProfit.month)} />
            <Row label={t('dash.opCost')} value={paiseToRupees(netProfit.operatorCostMonth)} />
          </div>
        </Panel>
      </div>

      {/* Net profit per machine */}
      <Panel
        title={t('dash.perMachine')}
        subtitle={t('dash.perMachine.sub')}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>{t('col.machine')}</Th>
              <Th>{t('col.type')}</Th>
              <Th className="text-right">{t('col.hours')}</Th>
              <Th className="text-right">{t('col.revenue')}</Th>
              <Th className="text-right">{t('col.diesel')}</Th>
              <Th className="text-right">{t('col.repairs')}</Th>
              <Th className="text-right">{t('col.spares')}</Th>
              <Th className="text-right">{t('col.net')}</Th>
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
          title={t('dash.khata')}
          subtitle={t('dash.khata.sub')}
          action={
            <span className="font-mono text-sm font-bold text-slate-900">
              {paiseToRupees(khataTotal)}
            </span>
          }
        >
          {khataDues.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t('dash.khata.empty')}</p>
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
                      {t('dash.khata.meta', { farmers: v.farmers, days: v.ageDays })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title={t('dash.emis')} subtitle={t('dash.emis.sub')}>
          {emis.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t('dash.emis.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {emis.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{e.name}</p>
                    <p className="text-xs text-slate-400">
                      {t('dash.emis.due', { date: formatDate(e.dueAt) })} · <span className="font-mono">{e.id}</span>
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

      {/* Revenue by service + operator payables */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={t('dash.revService')}
          subtitle={t('dash.revService.sub')}
          bodyClass="!px-0 !py-0"
        >
          {revenueByService.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t('dash.revService.empty')}</p>
          ) : (
            <TableShell
              head={
                <>
                  <Th>{t('col.service')}</Th>
                  <Th>{t('col.basis')}</Th>
                  <Th className="text-right">{t('col.revenue')}</Th>
                </>
              }
            >
              {revenueByService.map((s) => (
                <tr key={s.service} className="hover:bg-slate-50/70">
                  <Td className="font-semibold text-slate-900">{s.service}</Td>
                  <Td className="text-slate-500">
                    {s.quantity} {s.unit}
                  </Td>
                  <Td className="text-right font-mono font-semibold text-slate-900">
                    {paiseToRupees(s.revenue)}
                  </Td>
                </tr>
              ))}
            </TableShell>
          )}
        </Panel>

        <Panel
          title={t('dash.opPayables')}
          subtitle={t('dash.opPayables.sub')}
          action={
            <span className="font-mono text-sm font-bold text-slate-900">
              {paiseToRupees(operatorPayables.due)}
            </span>
          }
        >
          {operatorPayables.rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">{t('dash.opPayables.empty')}</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {operatorPayables.rows.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">
                      {o.operator} · <span className="font-normal text-slate-500">{o.service}</span>
                    </p>
                    <p className="text-xs text-slate-400">
                      {o.basis} · <span className="font-mono">{o.id}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {paiseToRupees(o.amount)}
                    </span>
                    <StatusPill status={o.status} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      {/* Subsidy */}
      <Panel
        title={t('dash.subsidy.title', { percent: subsidy.percent })}
        subtitle={`${subsidy.scheme} — ${subsidy.machine}`}
        action={<StatusPill status={subsidy.percent > 0 ? 'ok' : 'info'} label={t('dash.subsidy.sanctioned', { percent: subsidy.percent })} />}
      >
        <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div>
            <div className="mb-2 flex items-end justify-between">
              <span className="font-mono text-2xl font-extrabold text-slate-900">
                {subsidy.sanctioned > 0 ? paiseToRupees(subsidy.sanctioned) : `${subsidy.percent}%`}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                {subsidy.total > 0
                  ? t('dash.subsidy.ofCost', { amount: paiseToRupees(subsidy.total) })
                  : t('dash.subsidy.ofCostOnly')}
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
  return <PageLoader className="min-h-[32rem]" />
}
