import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Loader2,
  MapPin,
  Pencil,
  Phone,
  Send,
  Tractor,
  Truck,
  Wrench,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import {
  AI_VOICE_NUMBER,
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

const today = () => new Date().toISOString().slice(0, 10)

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

  const [resource, setResource] = useState(null) // { kind, id, service, name }
  const [date, setDate] = useState(today)
  const [returnAt, setReturnAt] = useState('')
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
    setResource(resourceFromBooking(prefill, machines, tools, t))
    setAddressId(prefill.field_id ?? fields[0]?.id ?? null)
    if (prefill.preferred_date) setDate(String(prefill.preferred_date).slice(0, 10))
    const due = pickupDueAt(prefill)
    if (due) setReturnAt(new Date(due).toISOString().slice(0, 16))
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  const availableMachines = machines.filter((m) => m.status === 'available')
  const availableTools = tools.filter((x) => x.status === 'available')
  const isTool = resource?.kind === 'tool'

  function validate() {
    if (!resource) return t('book.chooseResource')
    if (!date) return t('book.needDate')
    if (!addressId) return t('book.chooseAddress')
    if (isTool && !returnAt) return t('book.needReturn')
    return ''
  }

  async function send() {
    const problem = validate()
    if (problem) {
      show(problem)
      return
    }
    setBusy(true)
    const body = {
      service: resource.service,
      field_id: addressId,
      preferred_date: date,
      machine_id: resource.kind === 'machine' ? resource.id : null,
      tool_id: isTool ? resource.id : null,
      pickup_due_at: isTool && returnAt ? new Date(returnAt).toISOString() : null,
      delivery_eta_mins: resource.kind === 'machine' ? eta : null,
    }
    try {
      if (editingId) await farmerWrite.updateBooking(editingId, body)
      else await farmerWrite.createBooking(body)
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
    setResource(resourceFromBooking(aiDraft, machines, tools, t))
    setAddressId(aiDraft.field_id ?? fields[0]?.id ?? null)
    if (aiDraft.preferred_date) setDate(String(aiDraft.preferred_date).slice(0, 10))
    const due = pickupDueAt(aiDraft)
    if (due) setReturnAt(new Date(due).toISOString().slice(0, 16))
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

      {/* Step 1 — date */}
      <Step index={1} title={t('book.step1')}>
        <label className="block">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            {t('book.date')}
          </span>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={`mt-1.5 ${inputCls}`}
          />
        </label>
      </Step>

      {/* Step 2 — resource */}
      <Step index={2} title={t('book.step2')}>
        <ResourceGroup
          title={t('book.machines')}
          icon={Tractor}
          kind="machine"
          empty={t('book.noMachines')}
          items={availableMachines}
          selected={resource}
          onPick={(m) =>
            setResource({ kind: 'machine', id: m.id, service: serviceForType(m), name: m.name })
          }
          note={() => t('book.eta', { mins: eta })}
        />
        <ResourceGroup
          title={t('book.tools')}
          icon={Wrench}
          kind="tool"
          empty={t('book.noTools')}
          items={availableTools}
          selected={resource}
          onPick={(x) => setResource({ kind: 'tool', id: x.id, service: 'small_tool', name: x.name })}
          note={() => t('book.selfPickup')}
        />
        {isTool ? (
          <label className="mt-3 block rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-500/30 dark:bg-amber-500/10">
            <span className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-200">
              {t('book.returnDate')}
            </span>
            <input
              type="datetime-local"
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
          <SummaryRow label={t('book.summaryResource')} value={resource?.name ?? '—'} />
          <SummaryRow label={t('book.summaryDate')} value={formatDate(date)} />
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
          ) : (
            <SummaryRow label={t('book.summaryDelivery')} value={t('book.eta', { mins: eta })} />
          )}
        </div>
        <button
          type="button"
          onClick={send}
          disabled={busy}
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {busy ? t('book.sending') : t('book.send')}
        </button>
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
function serviceForType(machine) {
  const type = String(machine.type ?? '').toLowerCase()
  if (type.includes('seed')) return 'seed_drill'
  if (type.includes('harvest')) return 'harvester'
  if (type.includes('straw') || type.includes('reaper')) return 'straw_reaper'
  return 'rotavator'
}

function resourceFromBooking(booking, machines, tools, t) {
  if (booking.service === 'small_tool' || booking.details?.tool_id != null) {
    const tool = tools.find((x) => x.id === booking.details?.tool_id)
    return { kind: 'tool', id: booking.details?.tool_id ?? null, service: 'small_tool', name: tool?.name ?? t('book.service.small_tool') }
  }
  const machineId = booking.details?.machine_id ?? booking.machine_id
  const machine = machines.find((m) => m.id === machineId)
  return {
    kind: 'machine',
    id: machineId ?? null,
    service: booking.service,
    name: machine?.name ?? t(`book.service.${booking.service}`),
  }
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

function ResourceGroup({ title, icon: Icon, kind, items, selected, onPick, note, empty }) {
  return (
    <div className="mb-4 last:mb-0">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
        <Icon className="h-3.5 w-3.5" />
        {title}
      </p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-400 dark:border-slate-700">
          {empty}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {items.map((item) => {
            const active = selected?.kind === kind && selected?.id === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onPick(item)}
                className={`rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/10'
                    : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                <span className="block text-sm font-semibold text-slate-900 dark:text-white">{item.name}</span>
                <span className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Truck className="h-3 w-3" />
                  {note(item)}
                </span>
              </button>
            )
          })}
        </div>
      )}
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
