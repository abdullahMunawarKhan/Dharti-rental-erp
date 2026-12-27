import {
  Banknote,
  CircleDollarSign,
  Download,
  HandCoins,
  Landmark,
  ReceiptIndianRupee,
  Smartphone,
  Users,
  Wallet,
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { useLang } from '../../lib/i18n'
import { formatDate, paiseToRupees, statusBadge } from '../../lib/format'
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
  const { t } = useLang()
  const { data, loading, error } = useApi('/admin/financials')

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow={t('console.owner')}
        title={t('fin.title')}
        subtitle={t('fin.error')}
      />
    )
  }

  const { summary, invoices, modes, payroll } = data
  const maxMode = Math.max(...modes.map((m) => m.amount), 1)

  const money = (value) => `Rs ${paiseToRupees(value, { symbol: false })}`

  // Build a PDF of everything on this page: the KPI summary, the payment-mode split, the invoice
  // register and the operator payroll, so the whole Financials analysis can be saved or shared.
  const handleExport = () => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' })
    const pageWidth = doc.internal.pageSize.getWidth()
    const margin = 40
    const contentWidth = pageWidth - margin * 2
    let y = 50

    // Report header
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(18)
    doc.setTextColor(15, 23, 42)
    doc.text(t('fin.title'), margin, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(100, 116, 139)
    y += 16
    doc.text(t('fin.subtitle'), margin, y, { maxWidth: contentWidth })
    y += 14
    doc.text(formatDate(new Date(), { withTime: true }), margin, y)
    y += 8
    doc.setDrawColor(226, 232, 240)
    doc.line(margin, y, pageWidth - margin, y)

    const heading = (title, at) => {
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(12)
      doc.setTextColor(15, 23, 42)
      doc.text(title, margin, at)
      return at + 6
    }

    // Summary KPIs
    autoTable(doc, {
      startY: heading('Summary', y + 22),
      margin: { left: margin, right: margin },
      theme: 'grid',
      head: [[t('fin.kpi.invoiced'), t('fin.kpi.collected'), t('fin.kpi.outstanding'), t('fin.kpi.payroll')]],
      body: [[
        money(summary.invoiced),
        money(summary.collected),
        money(summary.outstanding),
        money(summary.payroll),
      ]],
      headStyles: { fillColor: [37, 99, 235], textColor: 255, halign: 'center' },
      bodyStyles: { halign: 'center', fontStyle: 'bold' },
      styles: { fontSize: 10, cellPadding: 8 },
    })
    y = doc.lastAutoTable.finalY + 24

    // Payment mode split
    autoTable(doc, {
      startY: heading(t('fin.modes.title'), y),
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [['Mode', 'Bills', t('col.amount')]],
      body: modes.map((m) => [m.mode, String(m.count), money(m.amount)]),
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' } },
      styles: { fontSize: 10, cellPadding: 5 },
    })
    y = doc.lastAutoTable.finalY + 24

    // Invoice register
    autoTable(doc, {
      startY: heading(t('fin.invoices.title'), y),
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [[
        t('col.invoice'), t('col.farmer'), t('col.village'), t('col.service'),
        t('col.basis'), t('col.mode'), t('col.amount'), t('col.status'), t('col.date'),
      ]],
      body: invoices.map((inv) => [
        inv.id, inv.farmer, inv.village, inv.service, inv.basis, inv.mode,
        money(inv.amount), statusBadge(inv.status).label, formatDate(inv.date),
      ]),
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      columnStyles: { 6: { halign: 'right' } },
      styles: { fontSize: 8, cellPadding: 4 },
    })
    y = doc.lastAutoTable.finalY + 24

    // Operator payroll
    autoTable(doc, {
      startY: heading(t('fin.payroll.title'), y),
      margin: { left: margin, right: margin },
      theme: 'striped',
      head: [[
        t('col.operator'), t('col.shift'), t('col.jobs'), t('col.ratePerJob'),
        t('col.overtime'), t('col.netPay'), t('col.status'),
      ]],
      body: payroll.map((p) => [
        p.name, p.shift, String(p.jobs), money(p.rate), money(p.overtime), money(p.net),
        statusBadge(p.status).label,
      ]),
      headStyles: { fillColor: [37, 99, 235], textColor: 255 },
      columnStyles: { 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
      styles: { fontSize: 8.5, cellPadding: 4 },
    })

    doc.save(`dharti-financials-${new Date().toISOString().slice(0, 10)}.pdf`)
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow={t('console.owner')}
        title={t('fin.title')}
        subtitle={t('fin.subtitle')}
        actions={
          <Button variant="ghost" onClick={handleExport}>
            <Download className="h-4 w-4" /> {t('fin.export')}
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={t('fin.kpi.invoiced')} value={paiseToRupees(summary.invoiced)} tone="brand" icon={CircleDollarSign} />
        <Kpi label={t('fin.kpi.collected')} value={paiseToRupees(summary.collected)} tone="available" icon={HandCoins} />
        <Kpi label={t('fin.kpi.outstanding')} value={paiseToRupees(summary.outstanding)} tone="pending" icon={Wallet} />
        <Kpi label={t('fin.kpi.payroll')} value={paiseToRupees(summary.payroll)} tone="neutral" icon={Users} />
      </div>

      {/* Payment modes */}
      <Panel title={t('fin.modes.title')} subtitle={t('fin.modes.sub')}>
        <div className="grid gap-4 sm:grid-cols-3">
          {modes.map((m) => {
            const Icon = MODE_ICONS[m.mode] ?? Wallet
            return (
              <div key={m.mode} className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                    <Icon className="h-4 w-4 text-brand-500" /> {m.mode}
                  </span>
                  <span className="text-xs text-slate-400">{t('fin.bills', { count: m.count })}</span>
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
        title={t('fin.invoices.title')}
        subtitle={t('fin.invoices.sub')}
        action={<StatusPill status="available" label={t('fin.gstExempt')} />}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>{t('col.invoice')}</Th>
              <Th>{t('col.farmer')}</Th>
              <Th>{t('col.village')}</Th>
              <Th>{t('col.service')}</Th>
              <Th>{t('col.basis')}</Th>
              <Th>{t('col.mode')}</Th>
              <Th className="text-right">{t('col.amount')}</Th>
              <Th>{t('col.status')}</Th>
              <Th>{t('col.date')}</Th>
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
        title={t('fin.payroll.title')}
        subtitle={t('fin.payroll.sub')}
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>{t('col.operator')}</Th>
              <Th>{t('col.shift')}</Th>
              <Th className="text-right">{t('col.jobs')}</Th>
              <Th className="text-right">{t('col.ratePerJob')}</Th>
              <Th className="text-right">{t('col.overtime')}</Th>
              <Th className="text-right">{t('col.netPay')}</Th>
              <Th>{t('col.status')}</Th>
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
