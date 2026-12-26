import { useState } from 'react'
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Droplet,
  Fuel,
  PackageCheck,
  RefreshCw,
  Wrench,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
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

const PRIORITY_PILL = { high: 'repair', medium: 'pending', low: 'info' }

export default function FleetHealth() {
  const { data, loading, error } = useApi('/admin/fleet-health')
  const [reassigned, setReassigned] = useState(false)

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={Wrench}
        eyebrow="Owner Console"
        title="Fleet Health & Spares"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { breakdowns, serviceDue, spares, dieselAnomalies, reassign } = data
  const openBreakdowns = breakdowns.filter((b) => b.status !== 'resolved').length
  const overdueService = serviceDue.filter((s) => s.status === 'overdue').length
  const reorderSpares = spares.filter((s) => s.status === 'reorder')
  const beltAlert = spares.find((s) => s.stock === 0)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Wrench}
        eyebrow="Owner Console"
        title="Fleet Health & Spares"
        subtitle="Breakdown queue, service scheduling, spares stock and diesel anomalies — one screen."
        actions={
          <Button variant="primary">
            <RefreshCw className="h-4 w-4" /> Refresh telemetry
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open Breakdowns" value={openBreakdowns} tone="repair" dotTone="repair" live />
        <Kpi label="Service Overdue" value={overdueService} tone="pending" />
        <Kpi label="Spares to Reorder" value={reorderSpares.length} tone="pending" icon={PackageCheck} />
        <Kpi label="Diesel Alerts" value={dieselAnomalies.filter((d) => d.status === 'pending').length} tone="repair" icon={Fuel} />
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
                {beltAlert.part} is out of stock (0 left)
              </p>
              <p className="text-xs text-red-600">
                Combine Harvester #1 is down on a snapped belt — raise a purchase order with the
                Indore supplier.
              </p>
            </div>
          </div>
          <Button variant="danger" className="shrink-0">
            Raise purchase order
          </Button>
        </div>
      ) : null}

      {/* Breakdowns queue */}
      <Panel
        title="Breakdowns Queue"
        subtitle="Reported by operators — reassign queued farmers to a healthy machine"
        action={<StatusPill status="breakdown" label={`${openBreakdowns} open`} live />}
      >
        <ul className="space-y-3">
          {breakdowns.map((b) => (
            <li
              key={b.id}
              className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-bold text-slate-900">{b.machine}</p>
                  <StatusPill status={PRIORITY_PILL[b.priority]} label={`${b.priority} priority`} />
                  <StatusPill status={b.status} />
                </div>
                <p className="mt-1 text-sm text-slate-600">{b.issue}</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {b.reportedBy} · {formatDate(b.at, { withTime: true })}
                  {b.queuedFarmers > 0 ? ` · ${b.queuedFarmers} farmers queued` : ''}
                </p>
              </div>
              {b.status !== 'resolved' ? (
                <Button variant="soft" className="shrink-0">
                  <ArrowLeftRight className="h-4 w-4" /> Reassign
                </Button>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Resolved
                </span>
              )}
            </li>
          ))}
        </ul>

        {/* Bulk reassign action */}
        <div className="mt-4 flex flex-col gap-3 rounded-xl border border-brand-100 bg-brand-50/60 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">
              <ArrowLeftRight className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Reassign {reassign.from} → {reassign.to}
              </p>
              <p className="text-xs text-slate-600">
                {reassign.queuedFarmers} queued farmers will be moved and notified in Hindi via the
                outbox.
              </p>
            </div>
          </div>
          <Button
            variant={reassigned ? 'soft' : 'primary'}
            className="shrink-0"
            disabled={reassigned}
            onClick={() => setReassigned(true)}
          >
            {reassigned ? (
              <>
                <CheckCircle2 className="h-4 w-4" /> Reassigned
              </>
            ) : (
              <>
                <ArrowLeftRight className="h-4 w-4" /> Reassign farmers
              </>
            )}
          </Button>
        </div>
        {reassigned ? (
          <p className="mt-2 text-xs font-semibold text-emerald-700">
            Done — {reassign.queuedFarmers} farmers notified via WhatsApp/SMS outbox. Reload-ready.
          </p>
        ) : null}
      </Panel>

      {/* Service due */}
      <Panel
        title="Service Due"
        subtitle="Hour-meter based preventive maintenance"
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Machine</Th>
              <Th className="text-right">Service at (hrs)</Th>
              <Th className="text-right">Current (hrs)</Th>
              <Th>Usage</Th>
              <Th>Status</Th>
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
                        {s.overdueHrs} hrs overdue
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
          title="Spares Stock"
          subtitle="Warehouse levels vs. reorder point"
          bodyClass="!px-0 !py-0"
        >
          <TableShell
            head={
              <>
                <Th>Part</Th>
                <Th className="text-right">Stock</Th>
                <Th className="text-right">Min</Th>
                <Th>Status</Th>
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
          title="Diesel Anomalies"
          subtitle="Actual vs. expected consumption per machine"
          bodyClass="!px-0 !py-0"
        >
          <TableShell
            head={
              <>
                <Th>Machine</Th>
                <Th className="text-right">Expected</Th>
                <Th className="text-right">Actual</Th>
                <Th>Variance</Th>
                <Th>Status</Th>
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
            Estimated diesel cost impact:{' '}
            <span className="font-mono font-semibold text-slate-600">
              {paiseToRupees(240000)} / anomaly
            </span>
          </p>
        </Panel>
      </div>
    </div>
  )
}
