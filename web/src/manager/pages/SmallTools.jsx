import { useState } from 'react'
import {
  Battery,
  CheckCircle2,
  Clock,
  Droplets,
  PackageCheck,
  RotateCcw,
  SprayCan,
  Wallet,
} from 'lucide-react'
import { useApi } from '../../lib/api'
import { formatDate, paiseToRupees } from '../../lib/format'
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

const CATEGORY_ICONS = { Sprayer: SprayCan, Pump: Droplets, Battery: Battery }

export default function SmallTools() {
  const { data, loading, error } = useApi('/manager/tools')
  const [returned, setReturned] = useState({})

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
  if (error || !data) {
    return (
      <PageHeader
        icon={SprayCan}
        eyebrow="Dispatch Console"
        title="Small Tools"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { dailyRate, depositPerUnit, lateFeePerDay, items, checkouts } = data

  return (
    <div className="space-y-6">
      <PageHeader
        icon={SprayCan}
        eyebrow="Dispatch Console"
        title="Small Tools"
        subtitle="Battery sprayer & pump checkout with ₹1,000 deposit and late/damage return maths."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Daily Rate" value={`${paiseToRupees(dailyRate)}/day`} tone="brand" icon={SprayCan} />
        <Kpi label="Deposit / unit" value={paiseToRupees(depositPerUnit)} tone="available" icon={Wallet} />
        <Kpi label="Late fee / day" value={paiseToRupees(lateFeePerDay)} tone="pending" icon={Clock} />
        <Kpi
          label="On Rent"
          value={checkouts.filter((c) => c.status !== 'completed' && !returned[c.id]).length}
          tone="neutral"
          icon={PackageCheck}
        />
      </div>

      {/* Inventory */}
      <Panel title="Tool Inventory" subtitle="Battery sprayers and water pumps">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {items.map((t) => {
            const Icon = CATEGORY_ICONS[t.category] ?? PackageCheck
            return (
              <div key={t.id} className="rounded-xl border border-slate-200 p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <StatusPill status={t.status} />
                </div>
                <p className="mt-3 text-sm font-bold text-slate-900">{t.name}</p>
                <p className="text-xs text-slate-400">{t.id}</p>
                <p className="mt-2 text-xs text-slate-500">
                  {t.holder ? (
                    <>
                      With <span className="font-semibold text-slate-700">{t.holder}</span>
                      {t.dueAt ? ` · due ${formatDate(t.dueAt)}` : ''}
                    </>
                  ) : (
                    <span className="text-emerald-700">Ready to check out</span>
                  )}
                </p>
              </div>
            )
          })}
        </div>
      </Panel>

      {/* Checkouts + return maths */}
      <Panel
        title="Checkouts & Return Maths"
        subtitle="Refund = Deposit − Late fee − Damage"
        action={
          <span className="text-xs text-slate-400">
            Deposit {paiseToRupees(depositPerUnit)} · Late {paiseToRupees(lateFeePerDay)}/day
          </span>
        }
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Tool</Th>
              <Th>Farmer</Th>
              <Th>Out → Due</Th>
              <Th className="text-right">Deposit</Th>
              <Th className="text-right">Late</Th>
              <Th className="text-right">Damage</Th>
              <Th className="text-right">Refund</Th>
              <Th>Status</Th>
              <Th />
            </>
          }
        >
          {checkouts.map((c) => {
            const isReturned = returned[c.id] || c.status === 'completed'
            const lateFee = c.lateDays * lateFeePerDay
            const refund = Math.max(0, c.deposit - lateFee - c.damage)
            return (
              <tr key={c.id} className={isReturned ? 'bg-emerald-50/40' : 'hover:bg-slate-50/70'}>
                <Td className="font-semibold text-slate-900">{c.tool}</Td>
                <Td>
                  <span className="block font-semibold text-slate-800">{c.farmer}</span>
                  <span className="text-xs text-slate-400">{c.village}</span>
                </Td>
                <Td className="font-mono text-xs text-slate-500">
                  {formatDate(c.out)} → {formatDate(c.due)}
                </Td>
                <Td className="text-right font-mono text-slate-700">{paiseToRupees(c.deposit)}</Td>
                <Td className={`text-right font-mono ${lateFee > 0 ? 'text-amber-700' : 'text-slate-400'}`}>
                  {lateFee > 0 ? `− ${paiseToRupees(lateFee)}` : '—'}
                </Td>
                <Td className={`text-right font-mono ${c.damage > 0 ? 'text-red-600' : 'text-slate-400'}`}>
                  {c.damage > 0 ? `− ${paiseToRupees(c.damage)}` : '—'}
                </Td>
                <Td className="text-right font-mono font-bold text-emerald-700">
                  {paiseToRupees(refund)}
                </Td>
                <Td>
                  <StatusPill status={isReturned ? 'completed' : c.status} />
                </Td>
                <Td className="text-right">
                  <Button
                    variant={isReturned ? 'soft' : 'ghost'}
                    size="sm"
                    disabled={isReturned}
                    onClick={() => setReturned((prev) => ({ ...prev, [c.id]: true }))}
                  >
                    {isReturned ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                      </>
                    ) : (
                      <>
                        <RotateCcw className="h-3.5 w-3.5" /> Return
                      </>
                    )}
                  </Button>
                </Td>
              </tr>
            )
          })}
        </TableShell>
      </Panel>
    </div>
  )
}
