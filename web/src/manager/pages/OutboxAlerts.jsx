import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Send,
  Smartphone,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { formatDate } from '../../lib/format'
import { Toggle } from '../../components/ui'
import {
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

const FILTERS = [
  { value: 'all', label: 'All' },
  { value: 'queued', label: 'Queued' },
  { value: 'sent', label: 'Sent' },
  { value: 'failed', label: 'Failed' },
]

const CHANNEL_STYLES = {
  WhatsApp: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  SMS: 'bg-brand-50 text-brand-700 ring-brand-200',
}

export default function OutboxAlerts() {
  const { data, loading, error } = useApi('/manager/outbox')
  const [filter, setFilter] = useState('all')

  const messages = data?.messages ?? []
  const filtered = useMemo(
    () => (filter === 'all' ? messages : messages.filter((m) => m.status === filter)),
    [messages, filter],
  )

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={Send}
        eyebrow="Dispatch Console"
        title="Outbox & Alerts"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { stats } = data

  return (
    <div className="space-y-6">
      <PageHeader
        icon={Send}
        eyebrow="Dispatch Console"
        title="Outbox & Alerts"
        subtitle="Queued and sent Hindi WhatsApp/SMS notifications for farmers."
        actions={
          <Button variant="primary">
            <Send className="h-4 w-4" /> Send queued
          </Button>
        }
      />

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Queued" value={stats.queued} tone="pending" icon={Clock} />
        <Kpi label="Sent" value={stats.sent} tone="available" icon={CheckCircle2} />
        <Kpi label="Failed" value={stats.failed} tone="repair" icon={AlertTriangle} />
      </div>

      <Panel
        title="Notification Outbox"
        subtitle="All farmer messages, in Hindi"
        action={<Toggle options={FILTERS} value={filter} onChange={setFilter} size="sm" />}
      >
        <ul className="space-y-3">
          {filtered.map((m) => (
            <li key={m.id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-slate-900">{m.to}</span>
                <span className="font-mono text-xs text-slate-400">{m.phone}</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                    CHANNEL_STYLES[m.channel] ?? 'bg-slate-100 text-slate-600 ring-slate-200'
                  }`}
                >
                  {m.channel === 'WhatsApp' ? (
                    <MessageSquare className="h-3 w-3" />
                  ) : (
                    <Smartphone className="h-3 w-3" />
                  )}
                  {m.channel}
                </span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">
                  {m.template}
                </span>
                <span className="ml-auto">
                  <StatusPill status={m.status} live={m.status === 'queued'} />
                </span>
              </div>
              <p className="mt-2 rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm leading-relaxed text-slate-700">
                {m.body}
              </p>
              <p className="mt-1.5 text-xs text-slate-400">
                {formatDate(m.at, { withTime: true })}
              </p>
            </li>
          ))}
        </ul>

        {filtered.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center text-sm text-slate-400">
            No {filter} messages.
          </p>
        ) : null}
      </Panel>
    </div>
  )
}
