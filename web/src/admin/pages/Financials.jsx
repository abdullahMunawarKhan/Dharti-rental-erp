import {
  Banknote,
  CircleDollarSign,
  Download,
  HandCoins,
  Landmark,
  ReceiptIndianRupee,
  ShieldCheck,
  Smartphone,
  Users,
  Wallet,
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

const MODE_ICONS = { UPI: Smartphone, Cash: Banknote, Khata: Landmark }

export default function Financials() {
  const { data, loading, error } = useApi('/admin/financials')

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow="Owner Console"
        title="Financials"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { summary, invoices, modes, payroll } = data
  const maxMode = Math.max(...modes.map((m) => m.amount), 1)

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow="Owner Console"
        title="Financials"
        subtitle="Invoices, cash & UPI collection, GST-exempt bills and operator payroll."
        actions={
          <>
            <Button variant="ghost">
              <Download className="h-4 w-4" /> Export
            </Button>
            <Button variant="primary">
              <ShieldCheck className="h-4 w-4" /> GST-exempt
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Invoiced" value={paiseToRupees(summary.invoiced)} tone="brand" icon={CircleDollarSign} />
        <Kpi label="Collected" value={paiseToRupees(summary.collected)} tone="available" icon={HandCoins} />
        <Kpi label="Outstanding" value={paiseToRupees(summary.outstanding)} tone="pending" icon={Wallet} />
        <Kpi label="Operator Payroll" value={paiseToRupees(summary.payroll)} tone="neutral" icon={Users} />
      </div>

      {/* Payment modes */}
      <Panel title="Cash / UPI / Khata Split" subtitle="Collection by payment mode this month">
        <div className="grid gap-4 sm:grid-cols-3">
          {modes.map((m) => {
            const Icon = MODE_ICONS[m.mode] ?? Wallet
            return (
              <div key={m.mode} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <Icon className="h-4 w-4 text-brand-500" /> {m.mode}
                  </span>
                  <span className="text-xs text-slate-400">{m.count} bills</span>
                </div>
                <p className="mt-2 font-mono text-lg font-bold text-slate-900">
                  {paiseToRupees(m.amount)}
                </p>
                <div className="mt-2">
                  <Bar pct={(m.amount / maxMode) * 100} tone={m.mode === 'Khata' ? 'pending' : 'brand'} height="h-1.5" />
                </div>
              </div>
            )
          })}
        </div>
      </Panel>

      {/* Invoices */}
      <Panel
        title="Invoices"
        subtitle="All bills are GST-exempt (farm machinery hire)"
        action={<StatusPill status="available" label="GST-exempt" />}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Invoice</Th>
              <Th>Farmer</Th>
              <Th>Village</Th>
              <Th>Service</Th>
              <Th>Basis</Th>
              <Th>Mode</Th>
              <Th className="text-right">Amount</Th>
              <Th>Status</Th>
              <Th>Date</Th>
            </>
          }
        >
          {invoices.map((inv) => (
            <tr key={inv.id} className="hover:bg-slate-50/70">
              <Td className="font-mono text-xs font-semibold text-brand-700">{inv.id}</Td>
              <Td className="font-semibold text-slate-900">{inv.farmer}</Td>
              <Td className="text-slate-500">{inv.village}</Td>
              <Td>{inv.service}</Td>
              <Td className="text-slate-500">{inv.basis}</Td>
              <Td>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
                  {inv.mode}
                </span>
              </Td>
              <Td className="text-right font-mono font-semibold text-slate-900">
                {paiseToRupees(inv.amount)}
              </Td>
              <Td>
                <StatusPill status={inv.status} />
              </Td>
              <Td className="text-slate-500">{formatDate(inv.date)}</Td>
            </tr>
          ))}
        </TableShell>
      </Panel>

      {/* Payroll */}
      <Panel
        title="Operator Payroll"
        subtitle="Managed for the fixed operator team"
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Operator</Th>
              <Th>Shift</Th>
              <Th className="text-right">Jobs</Th>
              <Th className="text-right">Rate / job</Th>
              <Th className="text-right">Overtime</Th>
              <Th className="text-right">Net Pay</Th>
              <Th>Status</Th>
            </>
          }
        >
          {payroll.map((p) => (
            <tr key={p.id} className="hover:bg-slate-50/70">
              <Td>
                <span className="flex items-center gap-2 font-semibold text-slate-900">
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-[11px] font-bold text-brand-700">
                    {p.name.split(' ').map((n) => n[0]).join('')}
                  </span>
                  {p.name}
                </span>
              </Td>
              <Td className="text-slate-500">{p.shift}</Td>
              <Td className="text-right font-mono">{p.jobs}</Td>
              <Td className="text-right font-mono">{paiseToRupees(p.rate)}</Td>
              <Td className="text-right font-mono text-slate-500">{paiseToRupees(p.overtime)}</Td>
              <Td className="text-right font-mono font-bold text-slate-900">{paiseToRupees(p.net)}</Td>
              <Td>
                <StatusPill status={p.status} />
              </Td>
            </tr>
          ))}
        </TableShell>
      </Panel>
    </div>
  )
}
