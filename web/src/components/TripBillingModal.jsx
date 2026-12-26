import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Banknote,
  CheckCircle2,
  Plus,
  ReceiptIndianRupee,
  Tractor,
  Trash2,
  UserRound,
  Wrench,
  X,
} from 'lucide-react'
import { api, useApi } from '../lib/api'
import { paiseToRupees, rupeesToPaise } from '../lib/format'
import { Button } from './layouts/dashboard-ui'

/** Booking service key -> label (mirrors the backend `bookings.service`). */
const SERVICE_LABEL = {
  rotavator: 'Tractor + Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Combine Harvester',
  straw_reaper: 'Straw Reaper',
  small_tool: 'Small Tool',
}

/** service -> [app_settings rate key, billing mode, unit label]. */
const SERVICE_RATE = {
  rotavator: ['rotavator_rate_paise', 'hour', 'hr'],
  seed_drill: ['seed_drill_rate_paise', 'acre', 'acre'],
  harvester: ['harvester_rate_paise', 'acre', 'acre'],
  straw_reaper: ['straw_reaper_rate_paise', 'acre', 'acre'],
}

const METHOD_LABEL = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer' }

/** Read a rate (in rupees) from the /settings list, defaulting to 0. */
function rateRupees(settings, key) {
  const row = (settings ?? []).find((s) => s.key === key)
  return row ? Number(row.value_num) / 100 : 0
}

/**
 * Trip Billing & Release modal.
 *
 * Opens when staff finish a trip (or flip an allocated machine back to available).
 * It pre-fills everything from the booking, lets the biller tweak the mode/quantity/rate
 * and add extra charges, then creates the invoice via `POST /invoices`, closes the booking
 * and frees its machine, implement and operator — optionally recording an on-the-spot payment.
 *
 * `booking` may be a bookings row (with `id`) or a dispatch trip (with `booking_id`); the
 * modal only needs the id plus whatever farmer/resource display fields are available.
 */
export default function TripBillingModal({ booking, onClose, onDone }) {
  const bookingId = booking.id ?? booking.booking_id
  const machines = useApi('/machines')
  const operators = useApi('/operators')
  const settings = useApi('/settings')

  const [rateKey, defaultMode, unit] = SERVICE_RATE[booking.service] ?? [null, 'acre', 'acre']

  const [mode, setMode] = useState(defaultMode) // 'acre' | 'hour'
  const [qty, setQty] = useState('')
  const [rate, setRate] = useState('')
  const [extras, setExtras] = useState([]) // [{ label, amount }] in rupees
  const [discount, setDiscount] = useState('')
  const [collectNow, setCollectNow] = useState(false)
  const [method, setMethod] = useState('cash')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)
  const [created, setCreated] = useState(null) // InvoiceCreateResult once saved
  const seeded = useRef(false)

  const machineList = Array.isArray(machines.data) ? machines.data : []
  const operatorList = Array.isArray(operators.data) ? operators.data : []
  const machine = machineList.find((m) => m.id === booking.machine_id)
  const implement = machineList.find((m) => m.id === booking.implement_id)
  const operator = operatorList.find((o) => o.id === booking.operator_id)

  const machineName =
    booking.machine_name ?? machine?.name ?? (booking.machine_id ? `RS-${booking.machine_id}` : '—')
  const implementName =
    booking.implement_name ??
    implement?.name ??
    (booking.implement_id ? `RS-${booking.implement_id}` : null)
  const operatorName =
    booking.operator_name ??
    operator?.name ??
    (booking.operator_id ? `OP-${String(booking.operator_id).padStart(3, '0')}` : null)

  // Seed quantity + rate from the booking and the settings rates, once data has landed.
  useEffect(() => {
    if (seeded.current || !rateKey || settings.loading) return
    const acres = Number(booking.billing_quantity ?? booking.estimated_acres ?? 0)
    const hours = Number(booking.billing_quantity ?? booking.estimated_hours ?? 0)
    setQty(mode === 'hour' ? String(hours || '') : String(acres || ''))
    setRate(String(rateRupees(settings.data, rateKey) || ''))
    seeded.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.loading, settings.data, rateKey])

  // Switching mode re-seeds the rate to that service's rate for the chosen measure.
  function switchMode(next) {
    setMode(next)
    setRate(String(rateRupees(settings.data, rateKey) || ''))
  }

  const basePaise = useMemo(() => rupeesToPaise(Number(qty || 0) * Number(rate || 0)), [qty, rate])
  const extrasPaise = useMemo(
    () => extras.reduce((sum, e) => sum + rupeesToPaise(Number(e.amount || 0)), 0),
    [extras],
  )
  const grossPaise = basePaise + extrasPaise
  const discountPaise = rupeesToPaise(Number(discount || 0))
  const finalPaise = Math.max(0, grossPaise - discountPaise)
  const overDiscounted = discountPaise > grossPaise

  function addExtra() {
    setExtras((prev) => [...prev, { label: '', amount: '' }])
  }
  function setExtra(index, key, value) {
    setExtras((prev) => prev.map((e, i) => (i === index ? { ...e, [key]: value } : e)))
  }
  function removeExtra(index) {
    setExtras((prev) => prev.filter((_, i) => i !== index))
  }

  /** Itemised description stored on the invoice. */
  function buildDescription() {
    const lines = [
      `${SERVICE_LABEL[booking.service] ?? booking.service} — ${Number(qty || 0)} ${unit} @ ₹${Number(
        rate || 0,
      )}/${unit}`,
    ]
    if (machineName !== '—') lines.push(`Machine: ${machineName}`)
    if (implementName) lines.push(`Implement: ${implementName}`)
    if (operatorName) lines.push(`Operator: ${operatorName}`)
    extras.forEach((e) => {
      const label = (e.label || 'Extra charge').trim()
      lines.push(`${label}: ${paiseToRupees(rupeesToPaise(Number(e.amount || 0)))}`)
    })
    if (discountPaise > 0) lines.push(`Discount: -${paiseToRupees(discountPaise)}`)
    return lines.join(' • ')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setSaving(true)
    setErr(null)
    try {
      const result = await api.post('/invoices', {
        booking_id: bookingId,
        gross_paise: grossPaise,
        discount_paise: discountPaise,
        description: buildDescription(),
        complete_booking: true,
        collect_now: collectNow,
        method: collectNow ? method : null,
      })
      setCreated(result)
    } catch (e2) {
      setErr(e2?.message || 'Could not generate the bill')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="my-4 w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <ReceiptIndianRupee className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Trip billing &amp; release</h2>
              <p className="text-xs text-slate-400">
                BK-{bookingId} · {booking.farmer_name ?? `Farmer #${booking.farmer_id ?? '—'}`} ·{' '}
                {SERVICE_LABEL[booking.service] ?? booking.service}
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

        {created ? (
          <div className="space-y-4 px-5 py-6">
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="text-sm">
                <p className="font-bold text-emerald-800">Bill generated — INV-{created.invoice.id}</p>
                <p className="mt-0.5 text-emerald-700">
                  Final amount {paiseToRupees(created.invoice.amount_paise)}
                  {created.collected_paise > 0
                    ? ` · collected ${paiseToRupees(created.collected_paise)}`
                    : ''}
                  {created.balance_paise > 0 ? ` · due ${paiseToRupees(created.balance_paise)}` : ''}.
                </p>
                <p className="mt-1 text-xs text-emerald-700/80">
                  Booking marked {created.booking_status ?? 'billed'} and its resources released.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={onDone}>
                Done
              </Button>
              <Button as={Link} to="/manager/billing" variant="primary">
                View in Billing &amp; Payment
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-5">
              {/* Farmer + booking */}
              <div className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-sm sm:grid-cols-2">
                <Info label="Farmer" value={booking.farmer_name ?? `Farmer #${booking.farmer_id ?? '—'}`} />
                <Info
                  label="Farmer ID"
                  value={booking.farmer_id ? `#${booking.farmer_id}` : '—'}
                  mono
                />
                <Info label="Booking" value={`BK-${bookingId}`} mono />
                <Info label="Service" value={SERVICE_LABEL[booking.service] ?? booking.service} />
              </div>

              {/* Resources in the trip */}
              <section>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Resources in this trip
                </h3>
                <div className="flex flex-wrap gap-2">
                  <ResourceChip icon={Tractor} value={machineName} />
                  {implementName ? <ResourceChip icon={Wrench} value={implementName} /> : null}
                  {operatorName ? <ResourceChip icon={UserRound} value={operatorName} /> : null}
                </div>
              </section>

              {/* Billing mode + inputs */}
              <section className="rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Billing mode
                  </h3>
                  <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-1">
                    {[
                      { value: 'acre', label: 'Per acre' },
                      { value: 'hour', label: 'Per hour' },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => switchMode(opt.value)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          mode === opt.value
                            ? 'bg-brand-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <Field label={mode === 'hour' ? 'Hours' : 'Area (acres)'}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={qty}
                      onChange={(e) => setQty(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label={`Rate (₹ / ${unit})`}>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={rate}
                      onChange={(e) => setRate(e.target.value)}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Discount (₹)">
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={discount}
                      onChange={(e) => setDiscount(e.target.value)}
                      placeholder="0"
                      className={inputClass}
                    />
                  </Field>
                </div>

                {/* Extra charges */}
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Additional charges
                    </span>
                    <button
                      type="button"
                      onClick={addExtra}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add charge
                    </button>
                  </div>
                  {extras.length === 0 ? (
                    <p className="text-xs text-slate-400">
                      Add machine, implement, operator or diesel charges if you bill them separately.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {extras.map((extra, i) => (
                        <li key={i} className="flex items-center gap-2">
                          <input
                            value={extra.label}
                            onChange={(e) => setExtra(i, 'label', e.target.value)}
                            placeholder="e.g. Operator"
                            className={`${inputClass} flex-1`}
                          />
                          <input
                            type="number"
                            min="0"
                            step="1"
                            value={extra.amount}
                            onChange={(e) => setExtra(i, 'amount', e.target.value)}
                            placeholder="₹ amount"
                            className={`${inputClass} w-28`}
                          />
                          <button
                            type="button"
                            onClick={() => removeExtra(i)}
                            aria-label="Remove charge"
                            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              {/* Live summary */}
              <section className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="space-y-1.5 text-sm">
                  <SummaryRow label="Gross total" value={paiseToRupees(grossPaise)} />
                  <SummaryRow label="Discount" value={`- ${paiseToRupees(discountPaise)}`} />
                  <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-2">
                    <span className="text-sm font-bold text-slate-900">Final bill amount</span>
                    <span className="font-mono text-lg font-bold text-brand-700">
                      {paiseToRupees(finalPaise)}
                    </span>
                  </div>
                </div>
              </section>

              {/* Immediate payment */}
              <section className="rounded-xl border border-slate-200 p-4">
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={collectNow}
                    onChange={(e) => setCollectNow(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-300"
                  />
                  <Banknote className="h-4 w-4 text-slate-400" />
                  Record immediate payment
                </label>
                {collectNow ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-slate-500">Method</span>
                    {['cash', 'upi', 'bank'].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethod(m)}
                        className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                          method === m
                            ? 'border-brand-300 bg-brand-50 text-brand-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {METHOD_LABEL[m]}
                      </button>
                    ))}
                    <span className="ml-auto font-mono text-sm font-bold text-slate-700">
                      {paiseToRupees(finalPaise)}
                    </span>
                  </div>
                ) : null}
              </section>

              {overDiscounted ? (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                  Discount is larger than the gross total — the final bill will be clamped to ₹0.
                </p>
              ) : null}
              {err ? (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700">{err}</p>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
              <p className="text-xs text-slate-400">
                Confirming closes the booking and frees its machine, implement and operator.
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={saving || grossPaise <= 0}
                >
                  {saving ? 'Generating…' : 'Confirm & generate bill'}
                </Button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200'

function Info({ label, value, mono = false }) {
  return (
    <div>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`text-slate-800 ${mono ? 'font-mono' : 'font-semibold'}`}>{value}</p>
    </div>
  )
}

function ResourceChip({ icon: Icon, value }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
      <Icon className="h-3.5 w-3.5 text-slate-400" />
      {value}
    </span>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
    </label>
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
