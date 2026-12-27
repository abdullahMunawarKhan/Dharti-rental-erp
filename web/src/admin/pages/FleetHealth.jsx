import {
  AlertTriangle,
  Droplet,
  Fuel,
  PackageCheck,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { paiseToRupees } from '../../lib/format'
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

export default function FleetHealth() {
  const { t } = useLang()
  const { data, loading, error } = useApi('/admin/fleet-health')

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={Wrench}
        eyebrow={t('console.owner')}
        title={t('fh.title')}
        subtitle={t('fh.error')}
      />
    )
  }

  const { breakdowns, serviceDue, spares, dieselAnomalies } = data
  const openBreakdowns = breakdowns.filter((b) => b.status !== 'resolved').length
  const overdueService = serviceDue.filter((s) => s.status === 'overdue').length
  const reorderSpares = spares.filter((s) => s.status === 'reorder')
  const beltAlert = spares.find((s) => s.stock === 0)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Wrench}
        eyebrow={t('console.owner')}
        title={t('fh.title')}
        subtitle={t('fh.subtitle')}
        actions={
          <Button variant="primary">
            <RefreshCw className="h-4 w-4" /> {t('fh.refresh')}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t('fh.kpi.openBreakdowns')} value={openBreakdowns} tone="repair" dotTone="repair" live />
        <Kpi label={t('fh.kpi.serviceOverdue')} value={overdueService} tone="pending" />
        <Kpi label={t('fh.kpi.sparesToReorder')} value={reorderSpares.length} tone="pending" icon={PackageCheck} />
        <Kpi label={t('fh.kpi.dieselAlerts')} value={dieselAnomalies.filter((d) => d.status === 'pending').length} tone="repair" icon={Fuel} />
      </div>

      {/* Belt stock 0 critical alert */}
      {beltAlert ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-red-200 bg-red-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-red-100 text-red-600">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold text-red-800">
                {t('fh.belt.title', { part: beltAlert.part })}
              </p>
              <p className="text-xs text-red-600">
                {t('fh.belt.sub')}
              </p>
            </div>
          </div>
          <Button variant="danger" className="shrink-0">
            {t('fh.raisePo')}
          </Button>
        </div>
      ) : null}

      {/* Service due */}
      <Panel
        title={t('fh.serviceDue.title')}
        subtitle={t('fh.serviceDue.sub')}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>{t('col.machine')}</Th>
              <Th className="text-right">{t('col.serviceAt')}</Th>
              <Th className="text-right">{t('col.current')}</Th>
              <Th>{t('col.usage')}</Th>
              <Th>{t('col.status')}</Th>
            </>
          }
        >
          {serviceDue.map((s) => {
            const pct = Math.min(100, (s.current / s.dueAt) * 100)
            const overdue = s.status === 'overdue'
            return (
              <tr key={s.id} className={overdue ? 'bg-red-50/60' : 'hover:bg-slate-50/70'}>
                <Td className="font-semibold text-slate-900">{s.machine}</Td>
                <Td className="text-right font-mono text-slate-500">{s.dueAt}</Td>
                <Td className="text-right font-mono font-semibold text-slate-900">{s.current}</Td>
                <Td>
                  <div className="flex items-center gap-2">
                    <Bar pct={pct} tone={overdue ? 'repair' : s.status === 'due' ? 'pending' : 'available'} height="h-1.5" />
                    {overdue ? (
                      <span className="shrink-0 text-xs font-bold text-red-600">
                        {t('fh.hoursOverdue', { count: s.overdueHrs })}
                      </span>
                    ) : null}
                  </div>
                </Td>
                <Td>
                  <StatusPill status={s.status} />
                </Td>
              </tr>
            )
          })}
        </TableShell>
      </Panel>

      {/* Spares + diesel */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title={t('fh.spares.title')}
          subtitle={t('fh.spares.sub')}
          bodyClass="!px-0 !py-0"
        >
          <TableShell
            head={
              <>
                <Th>{t('col.part')}</Th>
                <Th className="text-right">{t('col.stock')}</Th>
                <Th className="text-right">{t('col.min')}</Th>
                <Th>{t('col.status')}</Th>
              </>
            }
          >
            {spares.map((s) => (
              <tr key={s.id} className={s.stock === 0 ? 'bg-red-50/60' : 'hover:bg-slate-50/70'}>
                <Td className="font-semibold text-slate-900">{s.part}</Td>
                <Td className={`text-right font-mono font-bold ${s.status === 'reorder' ? 'text-red-600' : 'text-slate-900'}`}>
                  {s.stock}
                </Td>
                <Td className="text-right font-mono text-slate-500">{s.minStock}</Td>
                <Td>
                  <StatusPill status={s.status} />
                </Td>
              </tr>
            ))}
          </TableShell>
        </Panel>

        <Panel
          title={t('fh.diesel.title')}
          subtitle={t('fh.diesel.sub')}
          bodyClass="!px-0 !py-0"
        >
          <TableShell
            head={
              <>
                <Th>{t('col.machine')}</Th>
                <Th className="text-right">{t('col.expected')}</Th>
                <Th className="text-right">{t('col.actual')}</Th>
                <Th>{t('col.variance')}</Th>
                <Th>{t('col.status')}</Th>
              </>
            }
          >
            {dieselAnomalies.map((d) => (
              <tr key={d.id} className="hover:bg-slate-50/70">
                <Td className="font-semibold text-slate-900">
                  <span className="flex items-center gap-2">
                    <Droplet className="h-4 w-4 text-brand-500" />
                    {d.machine}
                  </span>
                </Td>
                <Td className="text-right font-mono text-slate-500">{d.expectedL} L</Td>
                <Td className="text-right font-mono text-slate-900">{d.actualL} L</Td>
                <Td>
                  <span
                    className={`font-mono text-sm font-bold ${
                      d.status === 'pending' ? 'text-red-600' : 'text-emerald-700'
                    }`}
                  >
                    {d.variance}
                  </span>
                </Td>
                <Td>
                  <StatusPill status={d.status} />
                </Td>
              </tr>
            ))}
          </TableShell>
          <p className="border-t border-slate-100 px-5 py-3 text-xs text-slate-400">
            {t('fh.dieselImpact')}{' '}
            <span className="font-mono font-semibold text-slate-600">
              {paiseToRupees(240000)} {t('fh.perAnomaly')}
            </span>
          </p>
        </Panel>
      </div>
    </div>
  )
}
