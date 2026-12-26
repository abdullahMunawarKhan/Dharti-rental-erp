import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  Banknote,
  CalendarDays,
  CheckCircle2,
  ReceiptIndianRupee,
  Search,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import { PageLoader } from '../components/Loader'
import { api, useApi } from '../lib/api'
import { formatDate, paiseToRupees, rupeesToPaise } from '../lib/format'
import { Toggle } from '../components/ui'
import {
  Button,
  EmptyState,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
  TableShell,
  Td,
  Th,
} from '../components/layouts/dashboard-ui'

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Unpaid / Due' },
  { value: 'paid', label: 'Paid' },
]

const METHOD_LABEL = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer' }

const SERVICE_LABEL = {
  rotavator: 'Tractor + Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Combine Harvester',
  straw_reaper: 'Straw Reaper',
}

/** Hours paid for per-acre work: one working day counts as 12 hours. */
const HOURS_PER_DAY = 12

/** Balance-derived status key that StatusPill already resolves to a label + tone. */
function invoiceStatus(inv) {
  if (inv.balance_paise <= 0) return 'paid'
  if (inv.paid_paise > 0) return 'partial'
  return 'unpaid'
}

/** "4.5 hrs" or "2 days · 12 hrs/day". */
function basisLabel(bill) {
  return bill.unit === 'days' ? `${bill.quantity} day${bill.quantity === 1 ? '' : 's'}` : `${bill.quantity} hrs`
}

/**
 * Billing & Payment (the khata): every invoice, its dues and payments.
 * The 3 KPI totals are recomputed from the currently filtered rows, so searching a
 * farmer instantly shows that one farmer's exact khata balance.
 */
export default function Billing() {
  const { data, loading, error, reload } = useApi('/invoices')
  const operatorBills = useApi('/operator-bills')
  const rows = useMemo(() => (Array.isArray(data) ? data : []), [data])
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [paying, setPaying] = useState(null) // invoice whose Record Payment modal is open
  const [billDetail, setBillDetail] = useState(null) // operator bill whose detail modal is open

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return rows.filter((inv) => {
      if (filter === 'due' && !(inv.balance_paise > 0)) return false
      if (filter === 'paid' && inv.balance_paise > 0) return false
      if (!q) return true
      return [
        inv.id,
        `inv-${inv.id}`,
        inv.farmer_name,
        inv.farmer_phone,
        inv.farmer_id,
        inv.booking_id,
        inv.description,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    })
  }, [rows, query, filter])

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, inv) => {
          acc.billed += inv.amount_paise
          acc.received += inv.paid_paise
          acc.due += inv.balance_paise
          return acc
        },
        { billed: 0, received: 0, due: 0 },
      ),
    [filtered],
  )

  const operatorRows = useMemo(
    () => (Array.isArray(operatorBills.data) ? operatorBills.data : []),
    [operatorBills.data],
  )
  const operatorDue = useMemo(
    () => operatorRows.reduce((sum, b) => sum + (b.status === 'due' ? b.amount_paise : 0), 0),
    [operatorRows],
  )

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow="Dispatch Console"
        title="Billing & Payment"
        subtitle={
          error ? `Could not load invoices — ${error.message}` : 'Could not reach the Dharti backend.'
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={ReceiptIndianRupee}
        eyebrow="Dispatch Console"
        title="Billing & Payment"
        subtitle="Invoices, khata dues, and payments for completed trips."
      />

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Total Billed" value={paiseToRupees(totals.billed)} tone="brand" icon={ReceiptIndianRupee} />
        <Kpi label="Total Received" value={paiseToRupees(totals.received)} tone="available" icon={Wallet} />
        <Kpi
          label="Total Due"
          value={paiseToRupees(totals.due)}
          tone={totals.due > 0 ? 'repair' : 'available'}
          icon={AlertTriangle}
        />
      </div>

      <Panel
        title="Invoices"
        subtitle="Khata for completed trips, newest first"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search farmer, phone or invoice…"
                className="w-56 rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <Toggle options={FILTERS} value={filter} onChange={setFilter} size="sm" />
          </div>
        }
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Invoice #</Th>
              <Th>Farmer</Th>
              <Th>Trip / Resources</Th>
              <Th className="text-right">Total Bill</Th>
              <Th className="text-right">Paid</Th>
              <Th className="text-right">Balance Due</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </>
          }
        >
          {filtered.map((inv) => {
            const status = invoiceStatus(inv)
            const due = inv.balance_paise > 0
            return (
              <tr key={inv.id} className="hover:bg-slate-50/70 align-top">
                <Td className="font-mono text-xs font-semibold text-slate-700">
                  INV-{inv.id}
                  <span className="mt-1 block font-sans text-[11px] font-normal text-slate-400">
                    {formatDate(inv.created_at)}
                  </span>
                </Td>
                <Td>
                  <span className="block font-semibold text-slate-900">
                    {inv.farmer_name ?? `Farmer #${inv.farmer_id}`}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
                    #{inv.farmer_id}
                  </span>
                </Td>
                <Td>
                  {inv.booking_id ? (
                    <span className="font-mono text-[11px] font-semibold text-brand-700">
                      BK-{inv.booking_id}
                    </span>
                  ) : null}
                  <span className="mt-0.5 block max-w-xs text-xs leading-relaxed text-slate-500">
                    {inv.description ?? '—'}
                  </span>
                </Td>
                <Td className="text-right font-mono font-semibold text-slate-800">
                  {paiseToRupees(inv.amount_paise)}
                </Td>
                <Td className="text-right font-mono text-slate-600">{paiseToRupees(inv.paid_paise)}</Td>
                <Td
                  className={`text-right font-mono font-semibold ${
                    due ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {paiseToRupees(inv.balance_paise)}
                </Td>
                <Td>
                  <StatusPill status={status} />
                </Td>
                <Td className="text-right">
                  {due ? (
                    <Button size="sm" variant="soft" onClick={() => setPaying(inv)}>
                      <Banknote className="h-3.5 w-3.5" /> Record Payment
                    </Button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Settled
                    </span>
                  )}
                </Td>
              </tr>
            )
          })}
          {filtered.length === 0 ? (
            <tr>
              <td colSpan={8}>
                <div className="px-5 py-4">
                  <EmptyState
                    icon={ReceiptIndianRupee}
                    title="No invoices in this view"
                    hint="Generate a bill by completing a trip from Bookings, Dispatch Board or Resources."
                  />
                </div>
              </td>
            </tr>
          ) : null}
        </TableShell>
      </Panel>

      {paying ? (
        <PaymentModal
          invoice={paying}
          onClose={() => setPaying(null)}
          onSaved={() => {
            setPaying(null)
            reload()
          }}
        />
      ) : null}

      <Panel
        title="Operator Billing"
        subtitle="What the agency pays operators per billed trip · ₹150/hr; per-acre work counts 12 hrs per day"
        action={
          <span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-100">
            Due to operators · {paiseToRupees(operatorDue)}
          </span>
        }
        bodyClass="!px-0 !py-0"
      >
        <TableShell
          head={
            <>
              <Th>Operator</Th>
              <Th>Trip</Th>
              <Th>Date</Th>
              <Th className="text-right">Hours / Days</Th>
              <Th className="text-right">Total Amount</Th>
              <Th>Status</Th>
              <Th className="text-right">Action</Th>
            </>
          }
        >
          {operatorRows.map((bill) => {
            const paid = bill.status === 'paid'
            return (
              <tr
                key={bill.id}
                onClick={() => setBillDetail(bill)}
                className="cursor-pointer hover:bg-slate-50/70"
              >
                <Td>
                  <span className="flex items-center gap-2">
                    <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-50 text-brand-700">
                      <UserRound className="h-3.5 w-3.5" />
                    </span>
                    <span className="font-semibold text-slate-900">
                      {bill.operator_name ?? `Operator #${bill.operator_id ?? '—'}`}
                    </span>
                  </span>
                </Td>
                <Td className="font-mono text-xs font-semibold text-brand-700">
                  {bill.booking_id ? `BK-${bill.booking_id}` : '—'}
                </Td>
                <Td className="text-slate-600">{formatDate(bill.work_date)}</Td>
                <Td className="text-right">
                  <span className="font-mono font-semibold text-slate-800">{basisLabel(bill)}</span>
                  {bill.unit === 'days' ? (
                    <span className="mt-0.5 block text-[11px] text-slate-400">
                      {bill.hours} hrs · 12/day
                    </span>
                  ) : null}
                </Td>
                <Td className="text-right font-mono font-semibold text-slate-800">
                  {paiseToRupees(bill.amount_paise)}
                </Td>
                <Td>
                  <StatusPill status={bill.status} />
                </Td>
                <Td className="text-right">
                  {paid ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Paid
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="soft"
                      onClick={(e) => {
                        e.stopPropagation()
                        setBillDetail(bill)
                      }}
                    >
                      <Banknote className="h-3.5 w-3.5" /> Pay
                    </Button>
                  )}
                </Td>
              </tr>
            )
          })}
          {operatorRows.length === 0 ? (
            <tr>
              <td colSpan={7}>
                <div className="px-5 py-4">
                  <EmptyState
                    icon={UserRound}
                    title={operatorBills.loading ? 'Loading operator bills…' : 'No operator bills yet'}
                    hint="One is recorded automatically each time a trip with an operator is billed."
                  />
                </div>
              </td>
            </tr>
          ) : null}
        </TableShell>
      </Panel>

      {billDetail ? (
        <OperatorBillModal
          bill={billDetail}
          onClose={() => setBillDetail(null)}
          onSaved={() => {
            setBillDetail(null)
            operatorBills.reload()
          }}
        />
      ) : null}
    </div>
  )
}

/** Operator bill detail: the trip, hours/days, amount, and settle it (mark paid). */
function OperatorBillModal({ bill, onClose, onSaved }) {
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const paid = bill.status === 'paid'

  async function handlePay() {
    setSaving(true)
    setErr(null)
    try {
      await api.post(`/operator-bills/${bill.id}/pay`)
      onSaved()
    } catch (e2) {
      setErr(e2?.message || 'Could not settle the bill')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <UserRound className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Operator bill</h2>
              <p className="text-xs text-slate-400">
                OB-{bill.id} · {bill.operator_name ?? `Operator #${bill.operator_id ?? '—'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="grid grid-cols-2 gap-3">
            <Detail label="Trip" value={bill.booking_id ? `BK-${bill.booking_id}` : '—'} mono />
            <Detail label="Date" value={formatDate(bill.work_date)} icon={CalendarDays} />
            <Detail label="Service" value={SERVICE_LABEL[bill.service] ?? bill.service ?? '—'} />
            <Detail label="Farmer" value={bill.farmer_name ?? '—'} />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
            <div className="space-y-1.5 text-sm">
              <SummaryRow
                label={bill.unit === 'days' ? 'Days worked' : 'Hours worked'}
                value={basisLabel(bill)}
              />
              {bill.unit === 'days' ? (
                <SummaryRow label={`Hours counted (${HOURS_PER_DAY} / day)`} value={`${bill.hours} hrs`} />
              ) : null}
              <SummaryRow label="Rate" value={`${paiseToRupees(bill.rate_paise)} / hr`} />
              <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-2">
                <span className="text-sm font-bold text-slate-900">Total amount</span>
                <span className="font-mono text-lg font-bold text-brand-700">
                  {paiseToRupees(bill.amount_paise)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">Status</span>
            <StatusPill status={bill.status} />
          </div>
          {bill.paid_at ? (
            <p className="text-xs text-slate-400">
              Settled on {formatDate(bill.paid_at, { withTime: true })}
            </p>
          ) : null}

          {err ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Close
          </Button>
          {paid ? (
            <span className="inline-flex items-center gap-1.5 px-2 text-xs font-semibold text-emerald-600">
              <CheckCircle2 className="h-4 w-4" /> Already paid
            </span>
          ) : (
            <Button type="button" onClick={handlePay} disabled={saving}>
              <Banknote className="h-4 w-4" /> {saving ? 'Saving…' : 'Mark as paid'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

function Detail({ label, value, mono = false, icon: Icon }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`flex items-center gap-1.5 text-slate-800 ${mono ? 'font-mono' : 'font-semibold'}`}>
        {Icon ? <Icon className="h-3.5 w-3.5 text-slate-400" /> : null}
        {value}
      </p>
    </div>
  )
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className="font-mono text-slate-800">{value}</span>
    </div>
  )
}

/** Record a payment against an invoice (cash / UPI / bank). Blocks overpayment. */
function PaymentModal({ invoice, onClose, onSaved }) {
  const [amount, setAmount] = useState(String(invoice.balance_paise / 100))
  const [method, setMethod] = useState('cash')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  const amountPaise = rupeesToPaise(Number(amount || 0))
  const overpay = amountPaise > invoice.balance_paise
  const invalid = amountPaise <= 0 || overpay

  async function handleSubmit(e) {
    e.preventDefault()
    if (invalid) return
    setSaving(true)
    setErr(null)
    try {
      await api.post('/payments', {
        invoice_id: invoice.id,
        amount_paise: amountPaise,
        method,
      })
      onSaved()
    } catch (e2) {
      setErr(e2?.message || 'Could not record the payment')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <Banknote className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Record payment</h2>
              <p className="text-xs text-slate-400">
                INV-{invoice.id} · {invoice.farmer_name ?? `Farmer #${invoice.farmer_id}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-5">
          <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span className="text-slate-500">Balance due</span>
            <span className="font-mono font-bold text-red-700">
              {paiseToRupees(invoice.balance_paise)}
            </span>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Amount (₹)
            </span>
            <input
              type="number"
              min="1"
              step="1"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className={inputClass}
            />
          </label>

          <div>
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Method
            </span>
            <div className="grid grid-cols-3 gap-2">
              {['cash', 'upi', 'bank'].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    method === m
                      ? 'border-brand-300 bg-brand-50 text-brand-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {METHOD_LABEL[m]}
                </button>
              ))}
            </div>
          </div>

          {overpay ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
              Amount exceeds the balance due of {paiseToRupees(invoice.balance_paise)}.
            </p>
          ) : null}
          {err ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || invalid}>
            {saving ? 'Saving…' : 'Record payment'}
          </Button>
        </div>
      </form>
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200'
