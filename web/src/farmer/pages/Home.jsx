import { useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import {
  ArrowRight,
  BellRing,
  Bot,
  CalendarCheck,
  Clock,
  MapPin,
  Phone,
  PlusCircle,
  Truck,
} from 'lucide-react'
import { formatDate } from '../../lib/format'
import {
  AI_VOICE_NUMBER,
  CONTROLLER_PHONE,
  bucketOf,
  farmerWrite,
  isMachineService,
  latestProposal,
  needsFarmerAction,
  pickupDueAt,
  resourceName,
} from '../../lib/farmerApi'
import { useFarmer } from '../FarmerProvider'
import {
  CallLink,
  Card,
  EmptyState,
  Modal,
  ProposalReview,
  StatusPill,
  useCountdown,
  useToast,
} from '../components'

export default function Home() {
  const { t, farmer, bookings, changes, fields, machines, tools, reload } = useFarmer()
  const { show, node } = useToast()
  const [reviewId, setReviewId] = useState(null)
  const [busy, setBusy] = useState(false)

  const active = bookings.filter((b) => bucketOf(b.status) === 'active')
  const current =
    active.find((b) => b.status === 'in_progress') ??
    active.find((b) => b.status === 'confirmed') ??
    active[0] ??
    null
  const actionBooking = bookings.find(needsFarmerAction) ?? null
  const reviewChange = reviewId != null ? latestProposal(reviewId, changes) : null
  const machineName = (id) => machines.find((m) => m.id === id)?.name ?? `#${id}`

  async function accept() {
    setBusy(true)
    try {
      await farmerWrite.accept(reviewId)
      await reload()
      setReviewId(null)
      show(t('bookings.acceptedToast'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  async function reject() {
    setBusy(true)
    try {
      await farmerWrite.reject(reviewId)
      await reload()
      setReviewId(null)
      show(t('bookings.rejectedToast'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  const fieldLabel = (id) => fields.find((f) => f.id === id)?.label ?? null

  // First run: nudge the farmer to add their first address (unless they skipped).
  if (fields.length === 0 && sessionStorage.getItem('farmer_onboard_done') !== '1') {
    return <Navigate to="/farmer/onboarding" replace />
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {t('home.greeting', { name: farmer?.name?.split(' ')[0] ?? '' })}
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{t('home.subtitle')}</p>
      </div>

      {/* Action-required banner */}
      {actionBooking ? (
        <button
          type="button"
          onClick={() => setReviewId(actionBooking.id)}
          className="flex w-full items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-left transition-colors hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
            <BellRing className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-bold text-amber-900 dark:text-amber-200">
              {t('home.actionTitle')}
            </span>
            <span className="mt-0.5 block text-xs text-amber-700 dark:text-amber-300/80">
              {t('home.actionBody', { id: actionBooking.id })}
            </span>
          </span>
          <span className="shrink-0 text-xs font-bold text-amber-800 dark:text-amber-200">
            {t('home.review')}
          </span>
        </button>
      ) : null}

      {/* Two big primary actions */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Link
          to="/farmer/book"
          className="group flex items-center gap-4 rounded-2xl bg-gradient-to-br from-brand-500 to-brand-700 p-5 text-white shadow-lg shadow-brand-600/20 transition-transform active:scale-[0.99]"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-white/20">
            <PlusCircle className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-extrabold">{t('home.newBooking')}</span>
            <span className="mt-0.5 block text-xs text-white/80">{t('home.newBookingHint')}</span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 opacity-70 transition-transform group-hover:translate-x-0.5" />
        </Link>

        <Link
          to="/farmer/bookings"
          className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition-transform active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
            <CalendarCheck className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-extrabold text-slate-900 dark:text-white">
              {t('home.viewBookings')}
            </span>
            <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
              {t('home.viewBookingsHint')}
            </span>
          </span>
          <ArrowRight className="h-5 w-5 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 dark:text-slate-600" />
        </Link>
      </div>

      {/* Current active booking */}
      <div>
        <h2 className="mb-2 px-1 text-xs font-bold uppercase tracking-wide text-slate-400">
          {t('home.activeTitle')}
        </h2>
        {current ? (
          <CurrentBookingCard booking={current} machines={machines} tools={tools} fieldLabel={fieldLabel} t={t} />
        ) : (
          <EmptyState icon={Clock} title={t('home.noActive')} />
        )}
      </div>

      {/* Contact actions */}
      <Card className="p-4">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('home.helpTitle')}</h2>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <CallLink phone={AI_VOICE_NUMBER} tone="success">
            <Bot className="h-4 w-4" />
            {t('common.talkToAI')}
          </CallLink>
          <CallLink phone={CONTROLLER_PHONE} tone="ghost">
            <Phone className="h-4 w-4" />
            {t('common.callController')}
          </CallLink>
        </div>
        <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">{t('common.talkToAIHint')}</p>
      </Card>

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
          onAccept={accept}
          onReject={reject}
          busy={busy}
        />
      </Modal>
      {node}
    </div>
  )
}

/** Card for the farmer's current booking: ETA countdown (machines) or pickup note (tools). */
function CurrentBookingCard({ booking, machines, tools, fieldLabel, t }) {
  const machine = isMachineService(booking.service)
  const base = booking.dispatch_at ?? booking.scheduled_start ?? booking.created_at
  const remaining = useCountdown(machine ? base : null, booking.delivery_eta_mins)
  const due = pickupDueAt(booking)
  const name = resourceName(booking, machines, tools) ?? t(`book.service.${booking.service}`)

  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-4 dark:border-slate-800">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300">
            <Truck className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 dark:text-white">{name}</p>
            <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
              <MapPin className="h-3 w-3" />
              {fieldLabel(booking.field_id) ?? t('bookings.noField')}
            </p>
          </div>
        </div>
        <StatusPill status={booking.status} t={t} />
      </div>
      <div className="space-y-1.5 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <CalendarCheck className="h-4 w-4 text-slate-400" />
          {formatDate(booking.preferred_date ?? booking.scheduled_start, { withTime: false })}
        </p>
        {machine ? (
          remaining != null ? (
            <p className="flex items-center gap-2 text-sm font-bold text-brand-700 dark:text-brand-300">
              <Clock className="h-4 w-4" />
              {t('home.deliveryIn', { mins: remaining })}
            </p>
          ) : null
        ) : (
          <>
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-300">
              <Truck className="h-4 w-4" />
              {t('home.pickupNote')}
            </p>
            {due ? (
              <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
                <CalendarCheck className="h-4 w-4 text-slate-400" />
                {t('home.returnBy', { date: formatDate(due, { withTime: true }) })}
              </p>
            ) : null}
          </>
        )}
      </div>
    </Card>
  )
}
