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
import { useLang } from '../../lib/i18n'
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
  const { t } = useLang()
  const { data, loading, error } = useApi('/admin/reports')
  const [copied, setCopied] = useState(false)

  if (loading) return <PageLoader />
  if (error || !data) {
    return (
      <PageHeader
        icon={FileBarChart}
        eyebrow={t('console.owner')}
        title={t('rep.title')}
        subtitle={t('rep.error')}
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

  const shareText = t('rep.shareText', {
    date: formatDate(generatedAt),
    revenue: paiseToRupees(daily.revenue),
    jobs: daily.jobs,
    uptime: daily.uptime,
    utilisation: daily.utilisation,
  })

  return (
    <div className="space-y-6">
      <PageHeader
        icon={FileBarChart}
        eyebrow={t('console.owner')}
        title={t('rep.title')}
        subtitle={t('rep.subtitle', { at: formatDate(generatedAt, { withTime: true }) })}
        actions={
          <>
            <Button variant="ghost" onClick={handleCopy}>
              {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? t('rep.copied') : t('rep.copy')}
            </Button>
            <Button variant="primary">
              <Share2 className="h-4 w-4" /> {t('rep.share')}
            </Button>
          </>
        }
      />

      {copied ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-700">
          {t('rep.copiedBanner')}
        </div>
      ) : null}

      {/* Daily */}
      <Panel title={t('rep.today.title')} subtitle={t('rep.today.sub')}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label={t('col.revenue')} value={paiseToRupees(daily.revenue)} tone="brand" />
          <Kpi label={t('col.jobsShort')} value={daily.jobs} tone="neutral" />
          <Kpi label={t('col.diesel')} value={paiseToRupees(daily.diesel)} tone="neutral" />
          <Kpi label={t('col.breakdowns')} value={daily.breakdowns} tone="repair" />
          <Kpi label={t('col.uptime')} value={`${daily.uptime}%`} tone="available" />
          <Kpi label={t('col.utilisation')} value={`${daily.utilisation}%`} tone="brand" />
        </div>
      </Panel>

      {/* Weekly + seasonal */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title={t('rep.weekly.title')}
          subtitle={t('rep.weekly.sub')}
          action={<StatusPill status="info" label={t('rep.thisWeek')} />}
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

        <Panel title={t('rep.seasonal.title')} subtitle={t('rep.seasonal.sub')}>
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
                <p className="mt-1 text-xs text-slate-400">{t('rep.revenueSuffix', { amount: paiseToRupees(s.revenue) })}</p>
              </li>
            ))}
          </ul>
        </Panel>
      </div>

      {/* Village share + highlights */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t('rep.village.title')} subtitle={t('rep.village.sub')}>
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
          title={t('rep.highlights.title')}
          subtitle={t('rep.highlights.sub')}
          action={
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600">
              <Sparkles className="h-3.5 w-3.5" /> {t('rep.aiSummary')}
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

      <Panel title={t('rep.sharePreview.title')} subtitle={t('rep.sharePreview.sub')}>
        <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <BarChart3 className="h-4 w-4 text-brand-500" /> {t('rep.dailySummary')}
          </p>
          <p className="mt-2 text-sm text-slate-700">{shareText}</p>
          <p className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
            <Gauge className="h-3.5 w-3.5" /> {t('rep.autoGenerated')}
          </p>
        </div>
      </Panel>
    </div>
  )
}
