import { useState } from 'react'
import {
  BarChart3,
  CheckCircle2,
  Copy,
  FileBarChart,
  Gauge,
  Share2,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { PageLoader } from '../../components/Loader'
import { useApi } from '../../lib/api'
import { formatDate, paiseToRupees } from '../../lib/format'
import {
  Bar,
  Button,
  Kpi,
  PageHeader,
  Panel,
  StatusPill,
} from '../../components/layouts/dashboard-ui'

export default function Reports() {
  const { data, loading, error } = useApi('/admin/reports')
  const [copied, setCopied] = useState(false)

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={FileBarChart}
        eyebrow="Owner Console"
        title="Reports"
        subtitle="Could not reach the Dharti backend."
      />
    )
  }

  const { generatedAt, daily, weekly, seasonal, villageShare, highlights } = data
  const maxWeekly = Math.max(...weekly.map((w) => w.revenue), 1)
  const maxVillage = Math.max(...villageShare.map((v) => v.share), 1)

  const handleCopy = () => {
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  const shareText = `Dharti Agri — Daily summary (${formatDate(generatedAt)}): Revenue ${paiseToRupees(
    daily.revenue,
  )} · ${daily.jobs} jobs · Uptime ${daily.uptime}% · Utilisation ${daily.utilisation}%.`

  return (
    <div className="space-y-6">
      <PageHeader
        icon={FileBarChart}
        eyebrow="Owner Console"
        title="Reports"
        subtitle={`Daily, weekly and seasonal summaries. Generated ${formatDate(generatedAt, { withTime: true })}.`}
        actions={
          <>
            <Button variant="ghost" onClick={handleCopy}>
              {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? 'Copied' : 'Copy summary'}
            </Button>
            <Button variant="primary">
              <Share2 className="h-4 w-4" /> Share
            </Button>
          </>
        }
      />

      {copied ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700">
          Summary copied to clipboard.
        </div>
      ) : null}

      {/* Daily */}
      <Panel title="Today" subtitle="Live daily summary — shareable via WhatsApp/SMS">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label="Revenue" value={paiseToRupees(daily.revenue)} tone="brand" />
          <Kpi label="Jobs" value={daily.jobs} tone="neutral" />
          <Kpi label="Diesel" value={paiseToRupees(daily.diesel)} tone="neutral" />
          <Kpi label="Breakdowns" value={daily.breakdowns} tone="repair" />
          <Kpi label="Uptime" value={`${daily.uptime}%`} tone="available" />
          <Kpi label="Utilisation" value={`${daily.utilisation}%`} tone="brand" />
        </div>
      </Panel>

      {/* Weekly + seasonal */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Weekly Revenue"
          subtitle="Last 7 days"
          action={<StatusPill status="info" label="This week" />}
        >
          <div className="flex items-end justify-between gap-2 sm:gap-4">
            {weekly.map((w) => (
              <div key={w.day} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-500">
                  {paiseToRupees(w.revenue, { symbol: false })}
                </span>
                <div
                  className="w-full max-w-[42px] rounded-t-lg bg-gradient-to-t from-brand-500 to-brand-600 transition-all"
                  style={{ height: `${Math.max(8, (w.revenue / maxWeekly) * 150)}px` }}
                  title={paiseToRupees(w.revenue)}
                />
                <span className="text-xs font-semibold text-slate-500">{w.day}</span>
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Seasonal Share" subtitle="Monsoon vs. Winter">
          <ul className="space-y-4">
            {seasonal.map((s) => (
              <li key={s.season}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-700">{s.season}</span>
                  <span className="font-mono font-semibold text-slate-900">{s.share}%</span>
                </div>
                <div className="mt-1.5">
                  <Bar pct={s.share} tone={s.season.includes('Monsoon') ? 'available' : 'brand'} height="h-1.5" />
                </div>
                <p className="mt-1 text-xs text-slate-400">{paiseToRupees(s.revenue)} revenue</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Village share + highlights */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Village Share" subtitle="Revenue contribution by cluster">
          <ul className="space-y-3.5">
            {villageShare.map((v) => (
              <li key={v.village} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-sm font-semibold text-slate-700">
                  {v.village}
                </span>
                <Bar pct={(v.share / maxVillage) * 100} tone="brand" height="h-2" />
                <span className="w-10 shrink-0 text-right font-mono text-sm font-semibold text-slate-900">
                  {v.share}%
                </span>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel
          title="Highlights"
          subtitle="Auto-generated talking points"
          action={
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600">
              <Sparkles className="h-3.5 w-3.5" /> AI summary
            </span>
          }
        >
          <ul className="space-y-3">
            {highlights.map((h, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600">
                  <TrendingUp className="h-3.5 w-3.5" />
                </span>
                <p className="text-sm text-slate-600">{h}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      <Panel title="Share Preview" subtitle="What the owner forwards to investors">
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <BarChart3 className="h-4 w-4 text-brand-500" /> Daily summary
          </p>
          <p className="mt-2 text-sm text-slate-700">{shareText}</p>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
            <Gauge className="h-3.5 w-3.5" /> Auto-generated from live job logs & invoices.
          </p>
        </div>
      </Panel>
    </div>
  )
}
