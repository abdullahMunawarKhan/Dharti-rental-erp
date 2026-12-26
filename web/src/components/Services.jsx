import { BadgeCheck, Package, Sprout, Tractor, Wheat } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Section, SectionHeading } from './ui'

/** Static landing-page catalogue — fixed copy, no live data. */
const services = [
  {
    id: 'tractor',
    icon: Tractor,
    name: 'Tractor + Rotavator',
    price: '\u20B91,000',
    unitKey: 'common.perHour',
    desc: 'Tractor + rotavator + operator + diesel; soil prep.',
  },
  {
    id: 'drill',
    icon: Sprout,
    name: 'Seed Drill',
    price: '\u20B9900',
    unitKey: 'common.perAcre',
    desc: 'Straight rows, right depth for soybean / wheat; tractor + operator.',
  },
  {
    id: 'harvester',
    icon: Wheat,
    name: 'Combine Harvester',
    price: '\u20B92,000',
    unitKey: 'common.perAcre',
    desc: 'Cuts, threshes & cleans in one pass; self-propelled + operator.',
  },
  {
    id: 'tools',
    icon: Package,
    name: 'Small Tools',
    price: '\u20B9300',
    unitKey: 'common.perDay',
    desc: 'Battery sprayers & water pumps; farmer self-pickup, \u20B91,000 deposit, no delivery time.',
  },
]

export default function Services() {
  const { t } = useLang()

  return (
    <Section id="services">
      <Container>
        <SectionHeading
          align="left"
          eyebrow={t('services.gst')}
          title={t('services.title')}
          sub={t('services.subtitle')}
        />

        <div className="mt-12 grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {services.map((service) => {
            const Icon = service.icon
            return (
              <div
                key={service.id}
                className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-all hover:-translate-y-1 hover:border-brand-200 hover:shadow-[0_24px_48px_-32px_rgba(37,99,235,0.55)]"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <Icon className="h-6 w-6" strokeWidth={2.2} />
                </span>

                <h3 className="mt-5 text-lg font-bold text-slate-900">{service.name}</h3>

                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="font-mono text-2xl font-bold text-brand-700">{service.price}</span>
                  <span className="text-sm font-medium text-slate-500">{t(service.unitKey)}</span>
                </div>

                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">{service.desc}</p>

                <button
                  type="button"
                  className="mt-5 inline-flex items-center justify-center rounded-full bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700"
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
