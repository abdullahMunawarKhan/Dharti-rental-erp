import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  Minus,
  Pencil,
  Phone,
  Plus,
  Send,
  Tractor,
  Truck,
  Wrench,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import {
  formatISTClock,
  getCurrentTimeHHMM,
  getLiveNow,
  getLiveTimestampMs,
  getTodayISODate,
  istDateTime,
  subscribeISTTime,
  syncISTTime,
  toISTInputValue,
} from '../../lib/dateUtils'
import {
  AI_VOICE_NUMBER,
  billingUnit,
  CONTROLLER_PHONE,
  estimateEta,
  farmerWrite,
  isMachineService,
  pickupDueAt,
  resourceName,
} from '../../lib/farmerApi'
import { useFarmer } from '../FarmerProvider'
import {
  AddressPicker,
  CallLink,
  Card,
  FieldForm,
  fieldFormToBody,
  fieldToForm,
  inputCls,
  Modal,
  useToast,
} from '../components'

// One card per machine *type* (no more "Tractor #1…#8" spam) — quantity instead.
const MACHINE_TYPES = ['tractor', 'rotavator', 'seed_drill', 'harvester', 'straw_reaper']
// Implements that must be pulled by a tractor: picking any adds a tractor each.
// A seed drill is excluded — it can be booked on its own.
const TRACTOR_IMPLEMENTS = ['rotavator', 'harvester', 'straw_reaper']
// machine type -> the backend booking service it maps to (tractor has none: it comes with the implement)
const TYPE_SERVICE = {
  rotavator: 'rotavator',
  seed_drill: 'seed_drill',
  harvester: 'harvester',
  straw_reaper: 'straw_reaper',
}
const TOOL_KINDS = ['sprayer', 'pump']

const emptySelection = () =>
  Object.fromEntries([...MACHINE_TYPES, ...TOOL_KINDS].map((key) => [key, 0]))

function countBy(rows, key) {
  const out = {}
  for (const row of rows) out[row[key]] = (out[row[key]] ?? 0) + 1
  return out
}

export default function Book() {
  const {
    t,
    farmer,
    fields,
    machines,
    tools,
    villages,
    settings,
    bookings,
    reload,
  } = useFarmer()
  const navigate = useNavigate()
  const location = useLocation()
  const { show, node } = useToast()

  const prefill = location.state?.draft ?? location.state?.reorder ?? null

  const [sel, setSel] = useState(emptySelection) // { tractor: 0, rotavator: 2, sprayer: 1, … }
  const [billQty, setBillQty] = useState({}) // { rotavator: '4', seed_drill: '12' } — hours or acres per service
  const dateTouchedRef = useRef(Boolean(prefill?.preferred_date))
  const [date, setDate] = useState(getTodayISODate)
  const [startTime, setStartTime] = useState('')
  const [returnAt, setReturnAt] = useState('')
  const [now, setNow] = useState(() => getLiveNow())
  const [addressId, setAddressId] = useState(fields[0]?.id ?? null)
  const [editingId, setEditingId] = useState(location.state?.draft?.id ?? null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [addForm, setAddForm] = useState(() => fieldToForm(null))
  const [aiDraft, setAiDraft] = useState(null)
  const [dismissed, setDismissed] = useState(() => new Set())

  // Prefill from a reorder / AI-draft hand-off.
  useEffect(() => {
    if (!prefill) return
    setSel(selectionFromBooking(prefill, machines, tools))
    setAddressId(prefill.field_id ?? fields[0]?.id ?? null)
    if (prefill.preferred_date) setDate(String(prefill.preferred_date).slice(0, 10))
    if (prefill.scheduled_start) setStartTime(toISTInputValue(new Date(prefill.scheduled_start)).slice(11, 16))
    if (prefill.billing_quantity != null) setBillQty({ [prefill.service]: String(prefill.billing_quantity) })
    const due = pickupDueAt(prefill)
    if (due) setReturnAt(toISTInputValue(new Date(due)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep the live IST clock (reference indicator + time `min`s) synced to server GMT+05:30.
  useEffect(() => {
    const unsubscribe = subscribeISTTime((liveNow) => {
      setNow(liveNow)
      if (!dateTouchedRef.current) setDate(getTodayISODate())
    })
    syncISTTime()
    const id = setInterval(() => setNow(getLiveNow()), 15000)
    return () => {
      unsubscribe()
      clearInterval(id)
    }
  }, [])

  // Poll for a fresh AI-captured draft whenever the tab regains focus (i.e. the
  // farmer has just hung up the "Talk to AI" call).
  useEffect(() => {
    function detect() {
      const draft = bookings.find(
        (b) => b.source === 'call' && b.status === 'draft' && !dismissed.has(b.id),
      )
      if (draft) setAiDraft(draft)
    }
    detect()
    window.addEventListener('focus', detect)
    return () => window.removeEventListener('focus', detect)
  }, [bookings, dismissed])

  const addressField = useMemo(
    () => fields.find((f) => f.id === addressId) ?? null,
    [fields, addressId],
  )
  const eta = useMemo(
    () => estimateEta(settings, farmer, addressField, villages),
    [settings, farmer, addressField, villages],
  )
  const availableMachines = useMemo(() => machines.filter((m) => m.status === 'available'), [machines])
  const availableTools = useMemo(() => tools.filter((x) => x.status === 'available'), [tools])
  const machineCounts = useMemo(() => countBy(availableMachines, 'type'), [availableMachines])
  const toolCounts = useMemo(() => countBy(availableTools, 'kind'), [availableTools])
  const machineTypeCards = useMemo(
    () => MACHINE_TYPES.filter((type) => machines.some((m) => m.type === type)),
    [machines],
  )
  const toolKindCards = useMemo(
    () => TOOL_KINDS.filter((kind) => tools.some((x) => x.kind === kind)),
    [tools],
  )

  const implementUnits = TRACTOR_IMPLEMENTS.reduce((n, type) => n + (sel[type] ?? 0), 0)
  const toolUnits = TOOL_KINDS.reduce((n, kind) => n + (sel[kind] ?? 0), 0)
  const hasMachine = implementUnits > 0
  const isTool = toolUnits > 0
  const tractorMax = machineCounts.tractor ?? 0
  // One tractor per implement — two rotavators need two tractors, never one tractor for both.
  // The tractor is never rented on its own: the count is always what the implements require.
  const tractorFloor = Math.min(implementUnits, tractorMax)

  // Business rule: the tractors the implements require are always kept selected.
  useEffect(() => {
    setSel((prev) => ((prev.tractor ?? 0) === tractorFloor ? prev : { ...prev, tractor: tractorFloor }))
  }, [tractorFloor])

  /** Clamp a quantity to [min, available] — never negative, capped by what's in the pool. */
  function setQty(key, next) {
    setSel((prev) => {
      const max =
        key === 'tractor'
          ? tractorMax
          : MACHINE_TYPES.includes(key)
            ? machineCounts[key] ?? 0
            : toolCounts[key] ?? 0
      const min = key === 'tractor' ? tractorFloor : 0
      const value = Math.max(min, Math.min(max, next))
      if (value === (prev[key] ?? 0)) return prev
      return { ...prev, [key]: value }
    })
  }

  /** The chosen items, grouped with their quantity, for the review step. */
  const summaryItems = useMemo(() => {
    const rows = []
    for (const type of MACHINE_TYPES) {
      if (type === 'tractor') continue
      const qty = sel[type] ?? 0
      if (qty > 0) rows.push({ key: type, label: t(`book.service.${TYPE_SERVICE[type]}`), qty })
    }
    for (const kind of TOOL_KINDS) {
      const qty = sel[kind] ?? 0
      if (qty > 0) rows.push({ key: kind, label: t(`book.tool.${kind}`), qty })
    }
    return rows
  }, [sel, t])

  /** Label for the quantity the farmer types for a service (hours for rotavator, acres otherwise). */
  const billingLabel = (type) =>
    billingUnit(TYPE_SERVICE[type]) === 'hour' ? t('book.billingHours') : t('book.billingAcres')

  /** "4 hrs · 12 acres" — the billed quantities of every picked service, for the review step. */
  const billingSummary = useMemo(() => {
    const parts = []
    for (const type of MACHINE_TYPES) {
      if (type === 'tractor' || (sel[type] ?? 0) <= 0) continue
      const amount = Number(billQty[type])
      if (amount > 0) parts.push(`${amount} ${billingUnit(TYPE_SERVICE[type]) === 'hour' ? 'hrs' : 'acres'}`)
    }
    return parts.join(' · ')
  }, [sel, billQty])

  /** First service that is picked but has no valid hours/acres — blocks the send button. */
  const billingProblem = useMemo(() => {
    for (const type of MACHINE_TYPES) {
      if (type === 'tractor' || (sel[type] ?? 0) <= 0) continue
      if (!(Number(billQty[type]) > 0)) return t('book.invalidBilling')
    }
    return ''
  }, [sel, billQty, t])

  const todayISO = getTodayISODate()
  const isToday = date === todayISO

  // Return must be after *now* and after the chosen pickup slot, whichever is later.
  const returnMin = useMemo(() => {
    const pickup = istDateTime(date, startTime)
    const base = pickup && pickup.getTime() > now.getTime() ? pickup : now
    return toISTInputValue(base)
  }, [date, startTime, now])

  /** Live past-date/time guard — re-checked on submit, not just when picking. */
  function pastProblem() {
    if (!date) return ''
    if (date < todayISO) return t('book.pastDateTime')
    if (isToday && startTime && startTime <= getCurrentTimeHHMM()) return t('book.pastDateTime')
    if (isTool && returnAt) {
      const due = new Date(`${returnAt}:00+05:30`)
      if (!Number.isNaN(due.getTime()) && due.getTime() <= getLiveTimestampMs()) return t('book.pastReturn')
    }
    return ''
  }

  function validate() {
    if (implementUnits + toolUnits === 0) return t('book.chooseResource')
    for (const type of MACHINE_TYPES) {
      if (type === 'tractor' || (sel[type] ?? 0) <= 0) continue
      if (!(Number(billQty[type]) > 0)) return t('book.needBillingQty')
    }
    if (!date) return t('book.needDate')
    const past = pastProblem()
    if (past) return past
    if (!addressId) return t('book.chooseAddress')
    if (isTool && !returnAt) return t('book.needReturn')
    return ''
  }

  /** Flatten the selection into one request body per machine/tool unit, drawing distinct units from the pool. */
  function buildRequests() {
    const byType = {}
    for (const m of availableMachines) (byType[m.type] ??= []).push(m)
    const byKind = {}
    for (const x of availableTools) (byKind[x.kind] ??= []).push(x)
    const cursor = {}
    const take = (pool, key) => {
      const index = cursor[key] ?? 0
      cursor[key] = index + 1
      return pool[index]?.id ?? null
    }
    const requests = []
    for (const type of MACHINE_TYPES) {
      if (type === 'tractor') continue // a tractor always rides along with its implement; no service of its own
      const count = sel[type] ?? 0
      for (let i = 0; i < count; i++) {
        requests.push({
          service: TYPE_SERVICE[type],
          field_id: addressId,
          preferred_date: date,
          scheduled_start: startTime ? istDateTime(date, startTime)?.toISOString() : null,
          machine_id: take(byType[type] ?? [], `machine:${type}`),
          tool_id: null,
          pickup_due_at: null,
          billing_quantity: Number(billQty[type]) > 0 ? Number(billQty[type]) : null,
          delivery_eta_mins: eta,
        })
      }
    }
    for (const kind of TOOL_KINDS) {
      const count = sel[kind] ?? 0
      for (let i = 0; i < count; i++) {
        requests.push({
          service: 'small_tool',
          field_id: addressId,
          preferred_date: date,
          scheduled_start: startTime ? istDateTime(date, startTime)?.toISOString() : null,
          machine_id: null,
          tool_id: take(byKind[kind] ?? [], `tool:${kind}`),
          pickup_due_at: returnAt ? new Date(`${returnAt}:00+05:30`).toISOString() : null,
          delivery_eta_mins: null,
        })
      }
    }
    return requests
  }

  async function send() {
    const problem = validate()
    if (problem) {
      show(problem)
      return
    }
    setBusy(true)
    try {
      const requests = buildRequests()
      if (editingId) {
        // The edited draft takes the first item; any extra items become new drafts.
        const [first, ...rest] = requests
        await farmerWrite.updateBooking(editingId, first)
        for (const body of rest) await farmerWrite.createBooking(body)
      } else {
        for (const body of requests) await farmerWrite.createBooking(body)
      }
      await reload()
      setSent(true)
      show(t('book.sent'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  async function confirmAiDraft() {
    setBusy(true)
    try {
      await farmerWrite.accept(aiDraft.id)
      await reload()
      setAiDraft(null)
      show(t('book.sent'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  function editAiDraft() {
    setEditingId(aiDraft.id)
    setSel(selectionFromBooking(aiDraft, machines, tools))
    setAddressId(aiDraft.field_id ?? fields[0]?.id ?? null)
    if (aiDraft.preferred_date) {
      dateTouchedRef.current = true
      setDate(String(aiDraft.preferred_date).slice(0, 10))
    }
    if (aiDraft.scheduled_start) setStartTime(toISTInputValue(new Date(aiDraft.scheduled_start)).slice(11, 16))
    if (aiDraft.billing_quantity != null) setBillQty({ [aiDraft.service]: String(aiDraft.billing_quantity) })
    const due = pickupDueAt(aiDraft)
    if (due) setReturnAt(toISTInputValue(new Date(due)))
    setAiDraft(null)
  }

  async function saveNewAddress() {
    if (!addForm.label.trim()) {
      show(t('field.labelRequired'))
      return
    }
    setBusy(true)
    try {
      const created = await farmerWrite.addField(fieldFormToBody(addForm))
      await reload()
      setAddOpen(false)
      setAddForm(fieldToForm(null))
      if (created?.id) setAddressId(created.id)
      show(t('settings.savedToast'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <div className="mx-auto max-w-md pt-6 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 dark:bg-emerald-500/10 dark:ring-emerald-500/20">
          <CheckCircle2 className="h-8 w-8" />
        </span>
        <h1 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-white">{t('book.sent')}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('book.sentHint')}</p>
        <button
          type="button"
          onClick={() => navigate('/farmer/bookings')}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-brand-600 px-5 py-3 text-sm font-bold text-white hover:bg-brand-700"
        >
          {t('bookings.title')}
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {t('book.title')}
      </h1>
      {editingId ? (
        <p className="rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
          {t('book.draftTitle')}
        </p>
      ) : null}

      {/* Step 1 — date & time */}
      <Step index={1} title={t('book.step1')}>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('book.date')}
            </span>
            <input
              type="date"
              min={todayISO}
              value={date}
              onChange={(e) => {
                dateTouchedRef.current = true
                setDate(e.target.value)
              }}
              className={`mt-1.5 ${inputCls}`}
            />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('book.timeSlot')}
            </span>
            <input
              type="time"
              min={isToday ? getCurrentTimeHHMM() : undefined}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className={`mt-1.5 ${inputCls}`}
            />
          </label>
        </div>
        <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-slate-400 dark:text-slate-500">
          <Clock className="h-3.5 w-3.5" />
          {t('book.todayIs', { when: formatISTClock(now) })}
        </p>
      </Step>

      {/* Step 2 — resource */}
      <Step index={2} title={t('book.step2')}>
        <ResourceGroup
          title={t('book.machines')}
          icon={Tractor}
          empty={machineTypeCards.length === 0 ? t('book.noMachines') : null}
        >
          {machineTypeCards.map((type) => {
            const isTractor = type === 'tractor'
            const available = machineCounts[type] ?? 0
            // The tractor is bundle-only: it always rides with an implement (one per implement) and is
            // never stepped or requested on its own, so its card is read-only.
            const value = isTractor ? tractorFloor : sel[type] ?? 0
            return (
              <ResourceCard
                key={type}
                t={t}
                icon={isTractor ? Tractor : Truck}
                title={isTractor ? t('book.machine.tractor') : t(`book.service.${TYPE_SERVICE[type]}`)}
                subtitle={
                  isTractor
                    ? t(tractorFloor > 0 ? 'book.tractorBase' : 'book.tractorOptional')
                    : t('book.eta', { mins: eta })
                }
                available={available}
                value={value}
                min={isTractor ? value : 0}
                max={isTractor ? value : available}
                auto={isTractor}
                onStep={(delta) => setQty(type, (sel[type] ?? 0) + delta)}
                // The tractor is never billed on its own — only the service it pulls gets a quantity.
                billing={
                  !isTractor && billingUnit(TYPE_SERVICE[type])
                    ? {
                        label: billingLabel(type),
                        value: billQty[type] ?? '',
                        onChange: (v) => setBillQty((prev) => ({ ...prev, [type]: v })),
                      }
                    : null
                }
              />
            )
          })}
        </ResourceGroup>
        <ResourceGroup
          title={t('book.tools')}
          icon={Wrench}
          empty={toolKindCards.length === 0 ? t('book.noTools') : null}
        >
          {toolKindCards.map((kind) => (
            <ResourceCard
              key={kind}
              t={t}
              icon={Truck}
              title={t(`book.tool.${kind}`)}
              subtitle={t('book.selfPickup')}
              available={toolCounts[kind] ?? 0}
              value={sel[kind] ?? 0}
              min={0}
              max={toolCounts[kind] ?? 0}
              onStep={(delta) => setQty(kind, (sel[kind] ?? 0) + delta)}
            />
          ))}
        </ResourceGroup>
        {hasMachine ? (
          <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-brand-700 dark:text-brand-300">
            <Tractor className="h-3.5 w-3.5" />
            {t('book.tractorAuto')}
          </p>
        ) : null}
        {isTool ? (
          <label className="mt-3 block rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200">
              {t('book.returnDate')}
            </span>
            <input
              type="datetime-local"
              min={returnMin}
              value={returnAt}
              onChange={(e) => setReturnAt(e.target.value)}
              className={`mt-1.5 ${inputCls}`}
            />
            <span className="mt-1 block text-xs text-amber-700 dark:text-amber-300/80">{t('book.returnHint')}</span>
          </label>
        ) : null}
      </Step>

      {/* Step 3 — address */}
      <Step index={3} title={t('book.step3')}>
        <AddressPicker
          fields={fields}
          value={addressId}
          onChange={setAddressId}
          onAddNew={() => {
            setAddForm(fieldToForm(null))
            setAddOpen(true)
          }}
          villages={villages}
          t={t}
        />
      </Step>

      {/* Step 4 — review */}
      <Step index={4} title={t('book.step4')}>
        <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
          <div className="border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('book.summaryResource')}
            </span>
            <div className="mt-2 space-y-1.5">
              {summaryItems.map((row) => (
                <div key={row.key} className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">{row.label}</span>
                  <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
                    × {row.qty}
                  </span>
                </div>
              ))}
              {sel.tractor > 0 ? (
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-1 text-sm font-medium text-slate-500 dark:text-slate-400">
                    <Tractor className="h-3.5 w-3.5" />
                    {t('book.machine.tractor')}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                    × {sel.tractor}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
          <SummaryRow label={t('book.summaryDate')} value={formatDate(date)} />
          {startTime ? <SummaryRow label={t('book.summaryTime')} value={startTime} /> : null}
          <SummaryRow
            label={t('book.summaryAddress')}
            value={
              addressField
                ? `${addressField.label} · ${villages.find((v) => v.id === addressField.village_id)?.name ?? '—'}`
                : '—'
            }
          />
          {isTool ? (
            <SummaryRow
              label={t('book.summaryReturn')}
              value={returnAt ? formatDate(returnAt, { withTime: true }) : '—'}
            />
          ) : null}
          {billingSummary ? (
            <SummaryRow label={t('book.summaryBilling')} value={billingSummary} />
          ) : null}
          {hasMachine ? (
            <SummaryRow label={t('book.summaryDelivery')} value={t('book.eta', { mins: eta })} />
          ) : null}
        </div>
        <button
          type="button"
          onClick={send}
          disabled={busy || Boolean(billingProblem)}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {busy ? t('book.sending') : t('book.send')}
        </button>
        {billingProblem ? (
          <p className="mt-2 text-center text-xs font-semibold text-red-600 dark:text-red-400">
            {billingProblem}
          </p>
        ) : null}
      </Step>

      {/* AI assistant */}
      <Card className="p-4">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Bot className="h-4 w-4 text-emerald-600" />
          {t('book.aiTitle')}
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <CallLink phone={AI_VOICE_NUMBER} tone="success">
            <Phone className="h-4 w-4" />
            {t('common.talkToAI')}
          </CallLink>
          <CallLink phone={CONTROLLER_PHONE} tone="ghost">
            <Phone className="h-4 w-4" />
            {t('common.callController')}
          </CallLink>
        </div>
      </Card>

      {/* Add address modal */}
      <Modal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title={t('field.addTitle')}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={saveNewAddress}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {t('common.save')}
            </button>
          </div>
        }
      >
        <FieldForm value={addForm} onChange={setAddForm} villages={villages} t={t} />
      </Modal>

      {/* AI draft popup */}
      <Modal
        open={aiDraft != null}
        onClose={() => {
          if (aiDraft) setDismissed((prev) => new Set(prev).add(aiDraft.id))
          setAiDraft(null)
        }}
        title={t('book.draftTitle')}
        footer={
          aiDraft ? (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={editAiDraft}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Pencil className="h-4 w-4" />
                {t('book.draftEdit')}
              </button>
              <button
                type="button"
                onClick={confirmAiDraft}
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {t('book.draftConfirm')}
              </button>
            </div>
          ) : null
        }
      >
        {aiDraft ? <DraftSummary booking={aiDraft} t={t} machines={machines} tools={tools} /> : null}
      </Modal>
      {node}
    </div>
  )
}

/* --------------------------------------------------------------- sub-parts */
/** Turn an existing booking back into a one-of selection (for edit / reorder prefill). */
function selectionFromBooking(booking, machines, tools) {
  const selection = emptySelection()
  if (booking.service === 'small_tool' || booking.details?.tool_id != null) {
    const tool = tools.find((x) => x.id === booking.details?.tool_id)
    if (tool && TOOL_KINDS.includes(tool.kind)) selection[tool.kind] = 1
    return selection
  }
  const machineId = booking.details?.machine_id ?? booking.machine_id
  const machine = machines.find((m) => m.id === machineId)
  const type = machine?.type ?? booking.service
  if (MACHINE_TYPES.includes(type) && type !== 'tractor') selection[type] = 1
  return selection
}

function Step({ index, title, children }) {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">
          {index}
        </span>
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{title}</h2>
      </div>
      {children}
    </Card>
  )
}

function ResourceGroup({ title, icon: Icon, empty, children }) {
  return (
    <div className="mb-4 last:mb-0">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {title}
      </p>
      {empty ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-400 dark:border-slate-700">
          {empty}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">{children}</div>
      )}
    </div>
  )
}

/** One machine/tool *type* with a − / + quantity stepper (never negative, capped by availability).
 *  `auto` turns the card read-only: the count is derived (the tractor that comes with the implements). */
function ResourceCard({ t, icon: Icon, title, subtitle, available, value, min, max, onStep, billing, auto }) {
  const active = value > 0
  return (
    <div
      className={`rounded-xl border p-3 transition-colors ${
        active
          ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/10'
          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
      }`}
    >
      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{title}</p>
      <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
        <Icon className="h-3 w-3 shrink-0" />
        <span className="truncate">{subtitle}</span>
      </p>
      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
          {t('book.availableCount', { count: available })}
        </span>
        {auto ? (
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
            {value > 0 ? `× ${value}` : '—'}
          </span>
        ) : (
          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onStep(-1)}
              disabled={value <= min}
              aria-label={t('book.decrease')}
              className="grid h-7 w-7 place-items-center rounded-l-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="w-7 text-center text-sm font-bold text-slate-900 dark:text-white">{value}</span>
            <button
              type="button"
              onClick={() => onStep(1)}
              disabled={value >= max}
              aria-label={t('book.increase')}
              className="grid h-7 w-7 place-items-center rounded-r-lg text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
      {active && billing ? (
        <label className="mt-3 block">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {billing.label}
          </span>
          <input
            type="number"
            min="0"
            step="0.5"
            inputMode="decimal"
            value={billing.value}
            onChange={(e) => billing.onChange(e.target.value)}
            placeholder="0"
            className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-brand-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </label>
      ) : null}
    </div>
  )
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-3 py-2.5 text-sm last:border-0 dark:border-slate-800">
      <span className="text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-right font-semibold text-slate-900 dark:text-white">{value}</span>
    </div>
  )
}

function DraftSummary({ booking, t, machines, tools }) {
  const name = resourceName(booking, machines, tools) ?? t(`book.service.${booking.service}`)
  const due = pickupDueAt(booking)
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-500 dark:text-slate-400">{t('book.draftHint')}</p>
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        <SummaryRow label={t('book.summaryResource')} value={name} />
        <SummaryRow label={t('book.summaryDate')} value={formatDate(booking.preferred_date)} />
        <SummaryRow
          label={t('book.summaryAddress')}
          value={booking.village_name ?? t('bookings.noField')}
        />
        {isMachineService(booking.service) ? (
          <SummaryRow
            label={t('book.summaryDelivery')}
            value={booking.delivery_eta_mins != null ? t('book.eta', { mins: booking.delivery_eta_mins }) : '—'}
          />
        ) : due ? (
          <SummaryRow label={t('book.summaryReturn')} value={formatDate(due, { withTime: true })} />
        ) : null}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-slate-400">
        <MapPin className="h-3.5 w-3.5" />
        {t('common.center')}
      </p>
    </div>
  )
}
