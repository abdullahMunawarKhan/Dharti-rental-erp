import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  BellRing,
  CalendarClock,
  MapPin,
  Phone,
  Repeat2,
  Send,
  Pencil,
  Truck,
  X,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import {
  bucketOf,
  CONTROLLER_PHONE,
  farmerWrite,
  isMachineService,
  latestProposal,
  needsFarmerAction,
  pickupDueAt,
  resourceName,
} from '../../lib/farmerApi'
import { useFarmer } from '../FarmerProvider'
import { Card, Modal, ProposalReview, StatusPill, useToast } from '../components'

const TABS = [
  { key: 'active', labelKey: 'bookings.tab.active', emptyKey: 'bookings.empty.active' },
  { key: 'drafts', labelKey: 'bookings.tab.drafts', emptyKey: 'bookings.empty.drafts' },
  { key: 'history', labelKey: 'bookings.tab.history', emptyKey: 'bookings.empty.history' },
]

export default function Bookings() {
  const { t, bookings, changes, fields, machines, tools, reload } = useFarmer()
  const navigate = useNavigate()
  const { show, node } = useToast()
  const [tab, setTab] = useState('active')
  const [reviewId, setReviewId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const grouped = useMemo(() => {
    const acc = { active: [], drafts: [], history: [] }
    for (const b of bookings) acc[bucketOf(b.status)].push(b)
    return acc
  }, [bookings])

  const reviewChange = reviewId != null ? latestProposal(reviewId, changes) : null
  const machineName = (id) => machines.find((m) => m.id === id)?.name ?? `#${id}`
  const fieldLabel = (id) => fields.find((f) => f.id === id)?.label ?? null

  async function act(id, fn, toastKey) {
    setBusyId(id)
    try {
      await fn()
      await reload()
      setReviewId(null)
      show(t(toastKey))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusyId(null)
    }
  }

  const list = grouped[tab]

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {t('bookings.title')}
      </h1>

      <div className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-900">
        {TABS.map(({ key, labelKey }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-bold transition-colors ${
              tab === key
                ? 'bg-white text-brand-700 shadow-sm dark:bg-slate-800 dark:text-brand-300'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {t(labelKey)}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="grid place-items-center rounded-2xl border border-dashed border-slate-200 bg-white/60 px-6 py-10 text-center text-sm font-semibold text-slate-400 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-500">
          {t(TABS.find((x) => x.key === tab).emptyKey)}
        </p>
      ) : (
        <div className="space-y-3">
          {list.map((booking) => (
            <BookingRow
              key={booking.id}
              booking={booking}
              t={t}
              name={resourceName(booking, machines, tools) ?? t(`book.service.${booking.service}`)}
              field={fieldLabel(booking.field_id)}
              busy={busyId === booking.id}
              onReview={() => setReviewId(booking.id)}
              onEdit={() => navigate('/farmer/book', { state: { draft: booking } })}
              onSend={() => act(booking.id, () => farmerWrite.accept(booking.id), 'bookings.acceptedToast')}
              onCancel={() => act(booking.id, () => farmerWrite.cancel(booking.id), 'bookings.cancelledToast')}
              onReorder={() => navigate('/farmer/book', { state: { reorder: booking } })}
            />
          ))}
        </div>
      )}

      <Modal
        open={reviewId != null}
        onClose={() => setReviewId(null)}
        title={t('bookings.proposalTitle')}
      >
        <p className="mb-3 text-sm text-slate-500 dark:text-slate-400">{t('bookings.proposalHint')}</p>
        <ProposalReview
          change={reviewChange}
          machineName={machineName}
          t={t}
          busy={busyId === reviewId}
          onAccept={() => act(reviewId, () => farmerWrite.accept(reviewId), 'bookings.acceptedToast')}
          onReject={() => act(reviewId, () => farmerWrite.reject(reviewId), 'bookings.rejectedToast')}
        />
      </Modal>
      {node}
    </div>
  )
}

function BookingRow({ booking, name, field, t, busy, onReview, onEdit, onSend, onCancel, onReorder }) {
  const machine = isMachineService(booking.service)
  const due = pickupDueAt(booking)
  const bucket = bucketOf(booking.status)
  const action = needsFarmerAction(booking)

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{name}</p>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <MapPin className="h-3 w-3" />
            {field ?? t('bookings.noField')}
          </p>
        </div>
        <StatusPill status={booking.status} t={t} />
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-1">
          <CalendarClock className="h-3.5 w-3.5" />
          {formatDate(booking.preferred_date ?? booking.scheduled_start)}
        </span>
        {machine ? (
          booking.delivery_eta_mins != null ? (
            <span className="inline-flex items-center gap-1 font-semibold text-brand-700 dark:text-brand-300">
              <Truck className="h-3.5 w-3.5" />
              {t('book.eta', { mins: booking.delivery_eta_mins })}
            </span>
          ) : null
        ) : (
          <>
            <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-300">
              <Truck className="h-3.5 w-3.5" />
              {t('bookings.pickup')}
            </span>
            {due ? (
              <span className="inline-flex items-center gap-1">
                {t('bookings.returnBy', { date: formatDate(due, { withTime: true }) })}
              </span>
            ) : null}
          </>
        )}
        <span>{t('bookings.requestedOn', { date: formatDate(booking.created_at) })}</span>
      </div>

      {/* Actions */}
      {action ? (
        <button
          type="button"
          onClick={onReview}
          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-amber-600"
        >
          <BellRing className="h-4 w-4" />
          {t('home.review')}
        </button>
      ) : null}

      {bucket === 'drafts' ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onEdit}
            disabled={busy}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Pencil className="h-4 w-4" />
            {t('bookings.editDraft')}
          </button>
          <button
            type="button"
            onClick={onSend}
            disabled={busy}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-3 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            {t('bookings.sendDraft')}
          </button>
        </div>
      ) : null}

      {bucket === 'active' && booking.status === 'confirmed' ? (
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="mt-3 inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 dark:hover:bg-red-500/10"
        >
          <X className="h-3.5 w-3.5" />
          {t('bookings.cancel')}
        </button>
      ) : null}

      {bucket === 'history' ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={onReorder}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2.5 text-sm font-bold text-brand-700 transition-colors hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
          >
            <Repeat2 className="h-4 w-4" />
            {t('bookings.reorder')}
          </button>
        </div>
      ) : null}

      <a
        href={`tel:${CONTROLLER_PHONE}`}
        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-brand-600 dark:text-slate-500"
      >
        <Phone className="h-3.5 w-3.5" />
        {t('common.callController')}
      </a>
    </Card>
  )
}
