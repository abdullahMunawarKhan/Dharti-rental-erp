import { useState } from 'react'
import {
  ArrowRight,
  MapPin,
  PhoneIncoming,
  PhoneOutgoing,
  PlayCircle,
  ShieldCheck,
  Tractor,
  Users,
} from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Card, Container, LiveDot, Pill, StatTile, Toggle } from './ui'

const liveData = {
  monsoon: { available: 8, inProgress: 7, underRepair: 2, inbound: 6, outbound: 4, recovered: 5 },
  winter: { available: 11, inProgress: 5, underRepair: 1, inbound: 3, outbound: 2, recovered: 3 },
}

export default function Hero() {
  const { t } = useLang()
  const [season, setSeason] = useState('monsoon')
  const data = liveData[season]

  const seasonOptions = [
    { value: 'monsoon', label: t('season.monsoon') },
    { value: 'winter', label: t('season.winter') },
  ]

  const chips = [
    { icon: Users, label: t('hero.stat1') },
    { icon: MapPin, label: t('hero.stat2') },
    { icon: ShieldCheck, label: t('hero.stat4') },
  ]

  return (
    <section id="top" className="relative overflow-hidden pt-28 pb-16 sm:pt-32 sm:pb-24">
      {/* Ambient background */}
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-gradient-to-b from-brand-50/80 via-white to-white" />
        <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-brand-100/60 blur-3xl" />
        <div className="absolute top-40 -left-32 h-80 w-80 rounded-full bg-emerald-100/40 blur-3xl" />
      </div>

      <Container>
        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
          {/* Left column */}
          <div className="animate-fade-up">
            <Pill tone="info" live>
              {t('hero.badge')}
            </Pill>

            <h1 className="mt-5 text-4xl font-black leading-[1.05] tracking-tight text-slate-900 sm:text-5xl lg:text-[3.4rem]">
              {t('hero.headlineA')}{' '}
              <span className="bg-gradient-to-r from-brand-600 to-brand-800 bg-clip-text text-transparent">
                {t('hero.headlineB')}
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              {t('hero.sub')}
            </p>

            {/* Highlights strip */}
            <div className="mt-7 flex flex-wrap items-center gap-x-3 gap-y-3">
              {chips.map((chip) => {
                const Icon = chip.icon
                return (
                  <span
                    key={chip.label}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-sm"
                  >
                    <Icon className="h-4 w-4 text-brand-600" />
                    {chip.label}
                  </span>
                )
              })}
              <span className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3.5 py-2 text-sm font-semibold text-brand-700">
                <Tractor className="h-4 w-4" />
                {t('hero.stat3')}
              </span>
            </div>

            {/* Dual CTAs */}
            <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
              <a
                href="#modules"
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-brand-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-brand-600/20 transition-all hover:bg-brand-700"
              >
                {t('hero.cta1')}
                <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </a>
              <a
                href="#fleet-health"
                className="inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-800 shadow-sm transition-colors hover:border-brand-200 hover:text-brand-700"
              >
                <PlayCircle className="h-4 w-4 text-brand-600" />
                {t('hero.cta2')}
              </a>
            </div>
          </div>

          {/* Right column — Live Status Preview Card */}
          <div className="animate-fade-up lg:animate-float">
            <Card className="overflow-hidden p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <LiveDot tone="available" />
                  <span className="text-sm font-bold text-slate-900">Today’s Live Status</span>
                </div>
                <span className="font-mono text-[11px] text-slate-400">updated 2 min ago</span>
              </div>

              <div className="mt-4">
                <Toggle options={seasonOptions} value={season} onChange={setSeason} size="sm" full />
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                <StatTile label={t('status.available')} value={data.available} tone="available" live />
                <StatTile label={t('status.inProgress')} value={data.inProgress} tone="info" />
                <StatTile label={t('status.underRepair')} value={data.underRepair} tone="repair" />
              </div>

              <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/70 p-4">
                <div className="flex items-center gap-2">
                  <PhoneIncoming className="h-4 w-4 text-brand-600" />
                  <span className="text-xs font-bold uppercase tracking-wide text-brand-800">
                    Inbound / Outbound Missed-Call Recovery
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="flex flex-1 items-center gap-2 rounded-lg bg-white px-3 py-2.5 shadow-sm">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-100 text-brand-700">
                      <PhoneIncoming className="h-3.5 w-3.5" />
                    </span>
                    <div className="leading-tight">
                      <p className="font-mono text-lg font-bold text-slate-900">{data.inbound}</p>
                      <p className="text-[11px] font-medium text-slate-500">missed calls logged</p>
                    </div>
                  </div>
                  <div className="flex flex-1 items-center gap-2 rounded-lg bg-white px-3 py-2.5 shadow-sm">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                      <PhoneOutgoing className="h-3.5 w-3.5" />
                    </span>
                    <div className="leading-tight">
                      <p className="font-mono text-lg font-bold text-slate-900">{data.recovered}</p>
                      <p className="text-[11px] font-medium text-slate-500">recovered by callback</p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3">
                <span className="text-xs font-medium text-slate-500">Machines tracked today</span>
                <span className="font-mono text-sm font-bold text-slate-900">
                  {data.available + data.inProgress + data.underRepair} / 17
                </span>
              </div>
            </Card>
          </div>
        </div>
      </Container>
    </section>
  )
}
