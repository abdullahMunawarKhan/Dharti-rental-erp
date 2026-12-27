import { useState } from 'react'
import {
  History,
  PackageCheck,
  Phone,
  Plus,
  RotateCcw,
  Send,
  SprayCan,
  Trash2,
  UserRoundPlus,
  X
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { api, useApi } from '../../lib/api'
import { getTodayISODate } from '../../lib/dateUtils'
import { formatDate, paiseToRupees } from '../../lib/format'
import ReceiptPrinter from '../../components/ReceiptPrinter'
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  StatusPill,
  TableShell,
  Td,
  Th,
} from '../../components/layouts/dashboard-ui'

/** Small-tool deposit is a flat, non-negotiable Rs 1,000. */
const DEPOSIT_PAISE = 100000
/** Fallback daily hire rate (Rs 300 / day) until the live setting loads. */
const DEFAULT_DAILY_PAISE = 30000

export default function SmallTools() {
  const { data, loading, error, reload } = useApi('/tools/small')
  const { data: rate } = useApi('/tools/small/rate')
  const { data: history, reload: reloadHistory } = useApi('/tools/small/rentals')
  const [allocating, setAllocating] = useState(null) // the tool row being handed out
  const [returning, setReturning] = useState(null) // the tool row being billed back in
  const [adding, setAdding] = useState(false)
  const [deletingId, setDeletingId] = useState(null)
  const [actionErr, setActionErr] = useState(null)

  const dailyRatePaise = rate?.daily_rate_paise ?? DEFAULT_DAILY_PAISE

  if (loading) return <PageLoader />
  if (error || !Array.isArray(data)) {
    return (
      <PageHeader
        icon={SprayCan}
        eyebrow="Dispatch Console"
        title="Small Tools"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const available = data.filter((t) => t.status === 'available').length
  const rentals = Array.isArray(history) ? history : []
  const billedTotal = rentals.reduce((sum, r) => sum + (r.bill_paise || 0), 0)

  async function handleExtraDays(tool, value) {
    const n = Number(value)
    if (!Number.isInteger(n) || n < 0 || n === tool.extra_days) return
    await api.patch(`/tools/small/${tool.id}/extra-days`, { extra_days: n })
    reload()
  }

  async function handleDelete(tool) {
    if (tool.status === 'rented') return
    if (!window.confirm(`Delete "${tool.name}" (${tool.code}) from the register?`)) return
    setDeletingId(tool.id)
    setActionErr(null)
    try {
      await api.delete(`/tools/small/${tool.id}`)
      reload()
    } catch (e) {
      setActionErr(e?.message || 'Could not delete this tool.')
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        icon={SprayCan}
        eyebrow="Dispatch Console"
        title="Small Tools"
        subtitle="Small-tool register — staff hand a tool to any farmer by hand, no signup needed. Allocating a tool marks it rented automatically; returning it bills the hire and logs it to the rent history."
        actions={
          <Button type="button" variant="primary" onClick={() => { setActionErr(null); setAdding(true) }}>
            <Plus className="h-4 w-4" />
            Add tool
          </Button>
        }
      />

      {actionErr ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <span>{actionErr}</span>
          <button
            type="button"
            onClick={() => setActionErr(null)}
            aria-label="Dismiss error"
            className="rounded p-1 text-red-500 hover:bg-red-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <Panel
        title="Register"
        subtitle={`${available} available · ${data.length - available} rented · ${paiseToRupees(dailyRatePaise)} / day`}
        bodyClass="!px-0 !py-0"
      >
        {data.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState
              icon={PackageCheck}
              title="No small tools yet"
              hint="Click Add tool above to register your first sprayer or pump."
            />
          </div>
        ) : (
          <TableShell
            head={
              <>
                <Th>Tool</Th>
                <Th>Booking ID</Th>
                <Th>Farmer</Th>
                <Th>Mobile no</Th>
                <Th>Rented on</Th>
                <Th>Return till</Th>
                <Th className="text-right">Deposit</Th>
                <Th className="text-center">Extra days</Th>
                <Th>Status</Th>
                <Th />
              </>
            }
          >
            {data.map((t) => {
              const rented = t.status === 'rented'
              return (
                <tr key={t.id} className={rented ? 'hover:bg-slate-50/70' : 'bg-emerald-50/30 hover:bg-emerald-50/60'}>
                  <Td>
                    <span className="block font-semibold text-slate-900">{t.name}</span>
                    <span className="text-xs text-slate-400">{t.code}</span>
                  </Td>
                  <Td className="font-mono text-xs text-slate-500">{t.booking_code ?? '—'}</Td>
                  <Td>
                    {rented ? (
                      <span className="font-semibold text-slate-800">{t.farmer_name}</span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  <Td>
                    {rented && t.mobile_no ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-600">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {t.mobile_no}
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  <Td className="font-mono text-xs text-slate-600">{rented ? formatDate(t.rented_on) : '—'}</Td>
                  <Td className="font-mono text-xs text-slate-600">{rented ? formatDate(t.return_due) : '—'}</Td>
                  <Td className="text-right">
                    {rented ? (
                      <span className="inline-flex flex-col items-end gap-1">
                        <span className="font-mono text-slate-700">{paiseToRupees(t.deposit_paise)}</span>
                        <StatusPill status={t.deposit_submitted ? 'paid' : 'pending'} />
                      </span>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  <Td className="text-center">
                    {rented ? (
                      <input
                        type="number"
                        min={0}
                        defaultValue={t.extra_days}
                        onBlur={(e) => handleExtraDays(t, e.target.value)}
                        aria-label={`Extra days for ${t.name}`}
                        className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-mono text-xs text-slate-700 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100"
                      />
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  <Td>
                    <StatusPill status={t.status} />
                  </Td>
                  <Td className="text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {rented ? (
                        <Button variant="ghost" size="sm" onClick={() => setReturning(t)}>
                          <RotateCcw className="h-3.5 w-3.5" />
                          Return
                        </Button>
                      ) : (
                        <Button variant="soft" size="sm" onClick={() => setAllocating(t)}>
                          <UserRoundPlus className="h-3.5 w-3.5" />
                          Allocate
                        </Button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDelete(t)}
                        disabled={rented || deletingId === t.id}
                        title={rented ? 'Allocated — return before deleting' : `Delete ${t.name}`}
                        aria-label={`Delete ${t.name}`}
                        className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 text-slate-400 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-slate-200 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </Td>
                </tr>
              )
            })}
          </TableShell>
        )}
      </Panel>

      <Panel
        title="Rent history"
        subtitle={
          rentals.length
            ? `${rentals.length} rental${rentals.length === 1 ? '' : 's'} · ${paiseToRupees(billedTotal)} billed`
            : 'Completed rentals are billed here for earnings.'
        }
        bodyClass="!px-0 !py-0"
      >
        {rentals.length === 0 ? (
          <div className="px-5 py-4">
            <EmptyState
              icon={History}
              title="No rentals returned yet"
              hint="When a tool is handed back, its bill is logged here with the renting ID."
            />
          </div>
        ) : (
          <TableShell
            head={
              <>
                <Th>Renting ID</Th>
                <Th>Tool</Th>
                <Th>Farmer</Th>
                <Th>Rented on</Th>
                <Th>Returned on</Th>
                <Th className="text-center">Days</Th>
                <Th className="text-right">Rate</Th>
                <Th className="text-right">Bill amount</Th>
                <Th className="text-right">Deposit</Th>
              </>
            }
          >
            {rentals.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                <Td className="font-mono text-xs text-slate-500">{r.booking_code}</Td>
                <Td>
                  <span className="block font-semibold text-slate-900">{r.tool_name}</span>
                  <span className="text-xs text-slate-400">{r.tool_code}</span>
                </Td>
                <Td>
                  <span className="block font-semibold text-slate-800">{r.farmer_name}</span>
                  {r.mobile_no ? (
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-500">
                      <Phone className="h-3 w-3 text-slate-400" />
                      {r.mobile_no}
                    </span>
                  ) : null}
                </Td>
                <Td className="font-mono text-xs text-slate-600">{formatDate(r.rented_on)}</Td>
                <Td className="font-mono text-xs text-slate-600">{formatDate(r.returned_on)}</Td>
                <Td className="text-center">
                  <span className="font-mono text-sm font-semibold text-slate-700">{r.billed_days}</span>
                  {r.extra_days > 0 ? (
                    <span className="ml-1 text-xs text-amber-600">+{r.extra_days}</span>
                  ) : null}
                </Td>
                <Td className="text-right font-mono text-xs text-slate-500">{paiseToRupees(r.daily_rate_paise)}</Td>
                <Td className="text-right font-mono text-sm font-bold text-emerald-700">{paiseToRupees(r.bill_paise)}</Td>
                <Td className="text-right">
                  <span className="inline-flex flex-col items-end gap-1">
                    <span className="font-mono text-xs text-slate-600">{paiseToRupees(r.deposit_paise)}</span>
                    <StatusPill status={r.deposit_submitted ? 'paid' : 'pending'} />
                  </span>
                </Td>
              </tr>
            ))}
          </TableShell>
        )}
      </Panel>

      {adding ? (
        <AddToolModal
          onClose={() => setAdding(false)}
          onDone={() => { setAdding(false); reload() }}
        />
      ) : null}

      {allocating ? (
        <AllocateModal tool={allocating} onClose={() => setAllocating(null)} onDone={() => { setAllocating(null); reload() }} />
      ) : null}

      {returning ? (
        <ReturnModal
          tool={returning}
          dailyRatePaise={dailyRatePaise}
          onClose={() => setReturning(null)}
          onDone={() => { setReturning(null); reload(); reloadHistory() }}
        />
      ) : null}
    </div>
  )
}

/** Whole-day span between two YYYY-MM-DD dates, never less than 1 (same day = one day). */
function plannedDays(fromISO, toISO) {
  if (!fromISO || !toISO) return 1
  const from = new Date(`${fromISO}T00:00:00Z`)
  const to = new Date(`${toISO}T00:00:00Z`)
  const diff = Math.round((to - from) / 86400000)
  return Math.max(1, diff)
}

/** Return confirmation — shows the computed hire bill before the tool is booked back in. */
function ReturnModal({ tool, dailyRatePaise, onClose, onDone }) {
  const today = getTodayISODate()
  const [returnedOn, setReturnedOn] = useState(today)
  const [extraDays, setExtraDays] = useState(String(tool.extra_days ?? 0))
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  const extraN = Math.max(0, Math.floor(Number(extraDays) || 0))
  const planned = plannedDays(tool.rented_on, tool.return_due)
  const totalDays = planned + extraN
  const billPaise = totalDays * dailyRatePaise

  const problem = !returnedOn
    ? 'Pick the return date.'
    : tool.rented_on && returnedOn < tool.rented_on
      ? 'Return date cannot be before the rental date.'
      : ''
  const invalid = Boolean(problem)

  async function submit() {
    if (invalid) {
      setErr(problem)
      return
    }
    setSaving(true)
    setErr(null)
    try {
      await api.patch(`/tools/small/${tool.id}/return`, {
        extra_days: extraN,
        returned_on: returnedOn,
        note: null,
      })
      onDone()
    } catch (e) {
      setErr(e?.message || 'Could not complete this return.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-emerald-50 text-emerald-600">
              <RotateCcw className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Complete return &amp; bill</h2>
              <p className="text-xs text-slate-400">
                {tool.name} · {tool.code}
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

        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-5 py-5">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
            <div>
              <span className="block font-semibold uppercase tracking-wide text-slate-400">Renting ID</span>
              <span className="font-mono text-slate-700">{tool.booking_code ?? '—'}</span>
            </div>
            <div>
              <span className="block font-semibold uppercase tracking-wide text-slate-400">Farmer</span>
              <span className="font-semibold text-slate-800">{tool.farmer_name ?? '—'}</span>
            </div>
            <div>
              <span className="block font-semibold uppercase tracking-wide text-slate-400">Rented on</span>
              <span className="font-mono text-slate-700">{formatDate(tool.rented_on)}</span>
            </div>
            <div>
              <span className="block font-semibold uppercase tracking-wide text-slate-400">Return till</span>
              <span className="font-mono text-slate-700">{formatDate(tool.return_due)}</span>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Returned on">
              <input
                type="date"
                min={tool.rented_on || today}
                value={returnedOn}
                onChange={(e) => setReturnedOn(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Extra days (if kept longer)">
              <input
                type="number"
                min={0}
                value={extraDays}
                onChange={(e) => setExtraDays(e.target.value.replace(/[^\d]/g, ''))}
                inputMode="numeric"
                aria-label="Extra days"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="flex justify-center">
            <ReceiptPrinter
              store="Dharti Agri Rentals"
              address="Small Tools · Indore cluster"
              orderNumber={tool.booking_code ?? `RT-${tool.id}`}
              right={tool.code ?? ''}
              date={`${formatDate(returnedOn)} · ${totalDays} day${totalDays === 1 ? '' : 's'}`}
              items={[{ name: `${tool.name} hire`, quantity: totalDays, price: dailyRatePaise / 100 }]}
              subtotal={billPaise / 100}
              total={billPaise / 100}
              message={`Deposit ${paiseToRupees(tool.deposit_paise ?? DEPOSIT_PAISE)} refunded on return`}
              autoPrint
            />
          </div>

          {err ? <p className="text-xs font-semibold text-red-600">{err}</p> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={saving || invalid} onClick={submit}>
            <RotateCcw className="h-4 w-4" />
            {saving ? 'Returning…' : `Confirm return · ${paiseToRupees(billPaise)}`}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Staff hands a tool to a farmer by hand — name + mobile only, no farmer account. */
function AllocateModal({ tool, onClose, onDone }) {
  const today = getTodayISODate()
  const [farmerName, setFarmerName] = useState('')
  const [mobile, setMobile] = useState('')
  const [rentedOn, setRentedOn] = useState(today)
  const [returnDue, setReturnDue] = useState('')
  const [depositSubmitted, setDepositSubmitted] = useState(true)
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  // Validation: no past dates, return on/after rental date, 10-digit mobile, fixed Rs 1,000 deposit.
  const problem = !farmerName.trim()
    ? 'Enter the farmer name.'
    : mobile.length !== 10
      ? 'Enter a 10-digit mobile number.'
      : !rentedOn || rentedOn < today
        ? 'Date of rental cannot be before today.'
        : !returnDue || returnDue < rentedOn
          ? 'Return date must be on or after the rental date.'
          : ''
  const invalid = Boolean(problem)

  async function submit() {
    if (invalid) {
      setErr(problem)
      return
    }
    setSaving(true)
    setErr(null)
    try {
      await api.post(`/tools/small/${tool.id}/allocate`, {
        farmer_name: farmerName.trim(),
        mobile_no: mobile,
        rented_on: rentedOn,
        return_due: returnDue,
        deposit_paise: DEPOSIT_PAISE,
        deposit_submitted: depositSubmitted,
        note: note.trim() || null,
      })
      onDone()
    } catch (e) {
      setErr(e?.message || 'Could not allocate this tool.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <UserRoundPlus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Allocate tool</h2>
              <p className="text-xs text-slate-400">
                {tool.name} · {tool.code}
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

        <div className="grid gap-4 px-5 py-5 sm:grid-cols-2">
          <Field label="Farmer name" className="sm:col-span-2">
            <input
              value={farmerName}
              onChange={(e) => setFarmerName(e.target.value)}
              placeholder="e.g. Anil Verma"
              className={inputClass}
            />
          </Field>
          <Field label="Mobile no">
            <input
              value={mobile}
              onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
              inputMode="numeric"
              maxLength={10}
              placeholder="10-digit number"
              className={inputClass}
            />
          </Field>
          <Field label="Deposit (₹)">
            <input
              value="1000"
              readOnly
              disabled
              aria-label="Fixed deposit amount"
              className={`${inputClass} cursor-not-allowed bg-slate-50 text-slate-500`}
            />
          </Field>
          <Field label="Date of rental">
            <input
              type="date"
              min={today}
              value={rentedOn}
              onChange={(e) => setRentedOn(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Will return till">
            <input
              type="date"
              min={rentedOn || today}
              value={returnDue}
              onChange={(e) => setReturnDue(e.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Deposit submitted" className="sm:col-span-2">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={depositSubmitted}
                onChange={(e) => setDepositSubmitted(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-200"
              />
              Deposit received from the farmer
            </label>
          </Field>
          <Field label="Note (optional)" className="sm:col-span-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} className={inputClass} />
          </Field>

          {err ? <p className="sm:col-span-2 text-xs font-semibold text-red-600">{err}</p> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" disabled={saving || invalid} onClick={submit}>
            <Send className="h-4 w-4" />
            {saving ? 'Allocating…' : 'Allocate'}
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Add a new physical small tool directly into the `small_tools` table. */
function AddToolModal({ onClose, onDone }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('sprayer')
  const [code, setCode] = useState('')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState(null)

  const invalid = !name.trim()

  async function submit(e) {
    e.preventDefault()
    if (invalid) {
      setErr('Enter the tool name.')
      return
    }
    setSaving(true)
    setErr(null)
    try {
      await api.post('/tools/small', {
        name: name.trim(),
        kind,
        code: code.trim() ? code.trim().toUpperCase() : null,
      })
      onDone()
    } catch (e2) {
      setErr(e2?.message || 'Could not add this tool.')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
      <form
        onSubmit={submit}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600">
              <Plus className="h-4.5 w-4.5" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900">Add new tool</h2>
              <p className="text-xs text-slate-400">Saved directly to the small-tools register</p>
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

        <div className="grid gap-4 px-5 py-5">
          <Field label="Tool name">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Battery Sprayer — 20L"
              autoFocus
              required
              className={inputClass}
            />
          </Field>
          <Field label="Type">
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputClass}>
              <option value="sprayer">Sprayer</option>
              <option value="pump">Pump</option>
            </select>
          </Field>
          <Field label="Tool code (optional)">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={kind === 'sprayer' ? 'Auto (e.g. ST-SP-03)' : 'Auto (e.g. ST-PU-03)'}
              maxLength={40}
              className={inputClass}
            />
          </Field>
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
            Default deposit is fixed at <span className="font-mono font-semibold text-slate-700">{paiseToRupees(DEPOSIT_PAISE)}</span>. Tools start as <span className="font-semibold text-emerald-700">available</span>.
          </p>
          {err ? <p className="text-xs font-semibold text-red-600">{err}</p> : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4">
          <Button type="button" variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || invalid}>
            <Plus className="h-4 w-4" />
            {saving ? 'Adding…' : 'Add tool'}
          </Button>
        </div>
      </form>
    </div>
  )
}

const inputClass =
  'w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-100'

function Field({ label, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</span>
      {children}
    </label>
  )
}
