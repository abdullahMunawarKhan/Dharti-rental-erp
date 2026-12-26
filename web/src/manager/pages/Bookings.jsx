import { useState } from 'react'
import {
  MapPin,
  Mic,
  Navigation,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Play,
  Route,
  Sparkles,
  UserRound,
} from 'lucide-react'
import { useApi } from '../../lib/api'
import { formatDate, paiseToRupees } from '../../lib/format'
import { Toggle } from '../../components/ui'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

const TABS = [
  { value: 'inbound', label: 'Inbound Calls' },
  { value: 'voice', label: 'Voice Notes' },
  { value: 'missed', label: 'Missed Callbacks' },
]

export default function Bookings() {
  const { data, loading, error } = useApi('/manager/bookings')
  const [tab, setTab] = useState('inbound')
  const [playingId, setPlayingId] = useState(null)

  if (loading) return <div className="h-72 animate-pulse rounded-2xl bg-slate-100" />
  if (error || !data) {
    return (
      <PageHeader
        icon={PhoneIncoming}
        eyebrow="Dispatch Console"
        title="Bookings"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { inbound, voiceNotes, missed, smartBatch } = data

  return (
    <div className="space-y-6">
      <PageHeader
        icon={PhoneIncoming}
        eyebrow="Dispatch Console"
        title="Bookings"
        subtitle="Inbound calls, WhatsApp voice notes and missed-call callbacks — all in one queue."
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Inbound Calls" value={inbound.length} tone="brand" icon={PhoneIncoming} />
        <Kpi label="Voice Notes" value={voiceNotes.length} tone="pending" icon={Mic} />
        <Kpi label="Missed Calls" value={missed.length} tone="repair" icon={PhoneMissed} />
        <Kpi
          label="Pending Callbacks"
          value={missed.filter((m) => m.status === 'pending').length}
          tone="pending"
          icon={PhoneOutgoing}
        />
      </div>

      {/* Nearby Smart-Batch card */}
      <div className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                Nearby Smart-Batch suggestion
                <StatusPill status="info" label="Auto" />
              </p>
              <p className="mt-1 text-sm text-slate-600">
                {smartBatch.machineA} finishes in {smartBatch.village} at{' '}
                <span className="font-mono font-semibold">{smartBatch.finishAt}</span>. Batch{' '}
                {smartBatch.machineB} for {smartBatch.farmer} to the same cluster.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3 sm:shrink-0">
            <Metric icon={Route} label="Distance saved" value={`${smartBatch.saveKm} km`} />
            <Metric icon={Navigation} label="Diesel saved" value={`${smartBatch.saveDieselL} L`} />
            <Metric icon={Sparkles} label="Cost saved" value={paiseToRupees(smartBatch.saveCost)} />
          </div>
        </div>
      </div>

      <Panel
        title="Booking Queue"
        subtitle="Switch between call types"
        action={<Toggle options={TABS} value={tab} onChange={setTab} size="sm" />}
      >
        {tab === 'inbound' ? (
          <ul className="space-y-3">
            {inbound.map((c) => (
              <ContactRow
                key={c.id}
                name={c.name}
                phone={c.phone}
                village={c.village}
                at={c.at}
                status={c.status}
                detail={`Needs ${c.need}`}
                icon={PhoneIncoming}
                action="Confirm"
              />
            ))}
          </ul>
        ) : null}

        {tab === 'voice' ? (
          <ul className="space-y-3">
            {voiceNotes.map((v) => {
              const playing = playingId === v.id
              return (
                <li
                  key={v.id}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setPlayingId(playing ? null : v.id)}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-600 text-white transition-colors hover:bg-brand-700"
                      aria-label={playing ? 'Pause voice note' : 'Play voice note'}
                    >
                      <Play className="h-4 w-4" fill="currentColor" />
                    </button>
                    <div>
                      <p className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        {v.name}
                        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500">
                          {v.duration}
                        </span>
                      </p>
                      <p className="mt-1 text-sm italic text-slate-600">“{v.transcript}”</p>
                      <p className="mt-0.5 text-xs text-slate-400">
                        {formatDate(v.at, { withTime: true })}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:shrink-0">
                    {playing ? (
                      <span className="flex items-end gap-0.5" aria-hidden>
                        {[0, 1, 2, 3].map((i) => (
                          <span
                            key={i}
                            className="w-1 animate-pulse rounded-full bg-brand-500"
                            style={{ height: `${8 + (i % 3) * 6}px` }}
                          />
                        ))}
                      </span>
                    ) : null}
                    <StatusPill status={v.status} />
                  </div>
                </li>
              )
            })}
          </ul>
        ) : null}

        {tab === 'missed' ? (
          <>
            <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Outbound callbacks for farmers whose calls were missed.
            </p>
            <ul className="space-y-3">
              {missed.map((m) => (
                <ContactRow
                  key={m.id}
                  name={m.name}
                  village={m.village}
                  at={m.at}
                  status={m.status}
                  detail={`${m.tries} missed attempt${m.tries > 1 ? 's' : ''}`}
                  icon={PhoneMissed}
                  action="Call back"
                  actionIcon={PhoneOutgoing}
                />
              ))}
            </ul>
          </>
        ) : null}
      </Panel>
    </div>
  )
}

function ContactRow({ icon: Icon, name, phone, village, at, detail, status, action, actionIcon: ActionIcon = PhoneIncoming }) {
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500">
          <Icon className="h-4.5 w-4.5" />
        </span>
        <div>
          <p className="text-sm font-bold text-slate-900">{name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-500">
            {phone ? <span className="font-mono">{phone}</span> : null}
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5 text-slate-400" /> {village}
            </span>
            <span className="inline-flex items-center gap-1">
              <UserRound className="h-3.5 w-3.5 text-slate-400" /> {detail}
            </span>
          </div>
          {at ? <p className="mt-0.5 text-xs text-slate-400">{formatDate(at, { withTime: true })}</p> : null}
        </div>
      </div>
      <div className="flex items-center gap-3 sm:shrink-0">
        <StatusPill status={status} />
        <Button variant="soft" size="sm">
          <ActionIcon className="h-3.5 w-3.5" /> {action}
        </Button>
      </div>
    </li>
  )
}

function Metric({ icon: Icon, label, value }) {
  return (
    <div className="rounded-xl border border-brand-100 bg-white/70 px-3 py-2 text-center">
      <Icon className="mx-auto h-4 w-4 text-brand-500" />
      <p className="mt-1 font-mono text-sm font-bold text-slate-900">{value}</p>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{label}</p>
    </div>
  )
}
