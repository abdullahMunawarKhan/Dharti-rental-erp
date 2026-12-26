import { AlertTriangle, CloudRain, Droplets, Landmark, Megaphone, Sprout, Wheat } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Section, SectionHeading } from './ui'

const announcements = [
  {
    icon: Sprout,
    title: 'Sowing guidance — Soybean',
    body: 'Krishi Vigyan Kendra: sow within 48 hrs of the next rain window; maintain 45×5 cm spacing.',
    tone: 'emerald',
  },
  {
    icon: Wheat,
    title: 'Stubble-burning advisory',
    body: 'Super Straw Management System (SMS) recommended; residue machines booked via Dharti.',
    tone: 'amber',
  },
  {
    icon: Landmark,
    title: 'PM Kisan Samman Nidhi',
    body: 'Next instalment \u20B92,000 credited to Aadhaar-linked accounts; verify your field records.',
    tone: 'blue',
  },
]

const toneMap = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
  amber: 'bg-amber-50 text-amber-700 ring-amber-100',
  blue: 'bg-brand-50 text-brand-700 ring-brand-100',
}

export default function Advisory() {
  const { t } = useLang()

  return (
    <Section id="advisory">
      <Container>
        <SectionHeading eyebrow="Weather & Government" title={t('advisory.title')} sub={t('advisory.subtitle')} />

        <div className="mt-12 overflow-hidden rounded-3xl border border-brand-200 bg-gradient-to-br from-brand-50 via-white to-brand-50">
          <div className="grid gap-0 lg:grid-cols-[1.1fr_1fr]">
            {/* Weather alert */}
            <div className="p-6 sm:p-8">
              <div className="flex items-center gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-600 text-white">
                  <CloudRain className="h-5 w-5" />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">
                    Village-level weather alert
                  </p>
                  <p className="text-sm font-semibold text-slate-800">Village Sanwer · Soybean cluster</p>
                </div>
              </div>

              <div className="mt-5 flex items-end gap-4">
                <span className="font-mono text-4xl font-black text-brand-700">100 mm</span>
                <div className="pb-1">
                  <p className="text-sm font-bold text-slate-900">rain threshold reached</p>
                  <p className="text-xs text-slate-500">Soybean sowing advisory active</p>
                </div>
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3">
                {[
                  { label: 'Soil moisture', value: 'High' },
                  { label: 'Next dry day', value: 'Thu' },
                  { label: 'Ideal window', value: '48 hrs' },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-brand-100 bg-white/80 px-3 py-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                      {item.label}
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-slate-900">{item.value}</p>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p className="text-xs leading-relaxed text-amber-900">
                  Pre-book Seed Drill now — demand spikes within 48 hrs of heavy rain.
                </p>
              </div>
            </div>

            {/* Government announcements */}
            <div className="border-t border-brand-100 bg-white/70 p-6 sm:p-8 lg:border-l lg:border-t-0">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-brand-600" />
                <p className="text-[11px] font-bold uppercase tracking-wide text-brand-700">
                  Government announcements
                </p>
              </div>

              <div className="mt-4 space-y-3">
                {announcements.map((item) => {
                  const Icon = item.icon
                  return (
                    <div
                      key={item.title}
                      className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4"
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ring-1 ${toneMap[item.tone]}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{item.title}</p>
                        <p className="mt-0.5 text-xs leading-relaxed text-slate-600">{item.body}</p>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-slate-400">
                <Droplets className="h-3.5 w-3.5" /> Updated from IMD &amp; state agriculture bulletins
              </div>
            </div>
          </div>
        </div>
      </Container>
    </Section>
  )
}
