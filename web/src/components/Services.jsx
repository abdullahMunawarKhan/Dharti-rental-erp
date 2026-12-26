import { useState } from 'react'
import { BadgeCheck, Package, Sprout, Tractor, Wheat } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, LiveDot, Pill, Section, SectionHeading, Toggle } from './ui'

const services = [
  {
    id: 'tractor',
    icon: Tractor,
    name: 'Tractor + Rotavator',
    price: '\u20B91,000',
    unitKey: 'common.perHour',
    desc: 'Tractor + rotavator + operator + diesel; soil prep.',
    availability: {
      monsoon: { available: 3, total: 8 },
      winter: { available: 5, total: 8 },
    },
  },
  {
    id: 'drill',
    icon: Sprout,
    name: 'Seed Drill',
    price: '\u20B9900',
    unitKey: 'common.perAcre',
    desc: 'Straight rows, right depth for soybean / wheat; tractor + operator.',
    availability: {
      monsoon: { available: 2, total: 5 },
      winter: { available: 1, total: 5 },
    },
  },
  {
    id: 'harvester',
    icon: Wheat,
    name: 'Combine Harvester',
    price: '\u20B92,000',
    unitKey: 'common.perAcre',
    desc: 'Cuts, threshes & cleans in one pass; self-propelled + operator.',
    availability: {
      monsoon: { available: 1, total: 2 },
      winter: { available: 0, total: 2 },
    },
  },
  {
    id: 'tools',
    icon: Package,
    name: 'Small Tools',
    price: '\u20B9300',
    unitKey: 'common.perDay',
    desc: 'Battery sprayers & water pumps; farmer self-pickup, \u20B91,000 deposit, no delivery time.',
    availability: {
      monsoon: { available: 12, total: 20 },
      winter: { available: 16, total: 20 },
    },
  },
]

export default function Services() {
  const { t } = useLang()
  const [season, setSeason] = useState('monsoon')

  const seasonOptions = [
    { value: 'monsoon', label: t('season.monsoon') },
    { value: 'winter', label: t('season.winter') },
  ]

  return (
    <Section id="services">
      <Container>
        <div className="flex flex-col items-center gap-6 lg:flex-row lg:items-end lg:justify-between">
          <SectionHeading
            align="left"
            eyebrow={t('services.gst')}
            title={t('services.title')}
            sub={t('services.subtitle')}
          />
          <div className="w-full shrink-0 sm:w-auto sm:min-w-[320px]">
            <Toggle options={seasonOptions} value={season} onChange={setSeason} full />
          </div>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {services.map((service) => {
            const Icon = service.icon
            const stock = service.availability[season]
            const soldOut = stock.available === 0

            return (
              <div
                key={service.id}
                className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-1 hover:border-brand-200 hover:shadow-[0_24px_48px_-32px_rgba(37,99,235,0.55)]"
              >
                <div className="flex items-start justify-between">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                    <Icon className="h-6 w-6" strokeWidth={2.2} />
                  </span>
                  {soldOut ? (
                    <Pill tone="repair">Fully Booked</Pill>
                  ) : (
                    <Pill tone="available" live>
                      {stock.available} free
                    </Pill>
                  )}
                </div>

                <h3 className="mt-5 text-lg font-bold text-slate-900">{service.name}</h3>

                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-brand-700">{service.price}</span>
                  <span className="text-sm font-medium text-slate-500">{t(service.unitKey)}</span>
                </div>

                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">{service.desc}</p>

                <div className="mt-4 flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-500">
                  <LiveDot tone={soldOut ? 'repair' : 'available'} />
                  <span>
                    Live availability: {stock.available} of {stock.total} in the cluster
                  </span>
                </div>

                <button
                  type="button"
                  disabled={soldOut}
                  className={`mt-4 inline-flex items-center justify-center rounded-full px-4 py-2.5 text-sm font-semibold transition-colors ${
                    soldOut
                      ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                      : 'bg-brand-600 text-white hover:bg-brand-700'
                  }`}
                >
                  {t('common.book')}
                </button>

                <div className="mt-3 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                  <BadgeCheck className="h-3.5 w-3.5" />
                  {t('services.gst')} farm machine hire
                </div>
              </div>
            )
          })}
        </div>

        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-4">
          <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand-600 ring-1 ring-slate-200">
            <Wheat className="h-4 w-4" />
          </span>
          <p className="text-sm leading-relaxed text-slate-600">{t('services.straw')}</p>
        </div>
      </Container>
    </Section>
  )
}
