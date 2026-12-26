import { BadgePercent, CircleDollarSign, Fuel, Package, TrendingUp, Wrench } from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Section, SectionHeading } from './ui'

const kpis = [
  { icon: TrendingUp, label: 'Net Profit / Machine', value: '\u20B948,200', sub: 'avg this month', tone: 'text-emerald-600' },
  { icon: Fuel, label: 'Diesel Spend', value: '\u20B912,400', sub: 'across 8 tractors', tone: 'text-amber-600' },
  { icon: Wrench, label: 'Repairs', value: '\u20B93,150', sub: '2 jobs closed', tone: 'text-red-600' },
  { icon: Package, label: 'Spares', value: '\u20B91,780', sub: 'incl. 1 belt reorder', tone: 'text-brand-600' },
]

const profitBars = [
  { name: 'Tractor #1', value: 42 },
  { name: 'Tractor #2', value: 61 },
  { name: 'Seed Drill #1', value: 54 },
  { name: 'Harvester #1', value: 78 },
  { name: 'Straw Reaper #1', value: 33 },
]

const khataDues = [
  { village: 'Sanwer', amount: '\u20B918,500', pct: 82 },
  { village: 'Betma', amount: '\u20B912,200', pct: 58 },
  { village: 'Manpur', amount: '\u20B97,400', pct: 34 },
  { village: 'Depalpur', amount: '\u20B94,100', pct: 20 },
]

const emis = [
  { name: 'Tractor Loan EMI', amount: '\u20B96,500', due: 'Due 5 Jan', pct: 100 },
  { name: 'Harvester Loan EMI', amount: '\u20B914,200', due: 'Paid', pct: 100 },
]

export default function Analytics() {
  const { t } = useLang()

  return (
    <Section id="analytics" className="bg-slate-50">
      <Container>
        <SectionHeading eyebrow="Unit Economics" title={t('analytics.title')} sub={t('analytics.subtitle')} />

        <div className="mt-12 rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_30px_60px_-45px_rgba(15,23,42,0.4)] sm:p-8">
          {/* KPI row */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((kpi) => {
              const Icon = kpi.icon
              return (
                <div key={kpi.label} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      {kpi.label}
                    </span>
                    <Icon className={`h-4 w-4 ${kpi.tone}`} />
                  </div>
                  <p className="mt-2 font-mono text-2xl font-bold text-slate-900">{kpi.value}</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">{kpi.sub}</p>
                </div>
              )
            })}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            {/* Net profit per machine */}
            <div className="rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Net Profit per Machine</h3>
                <span className="text-[11px] text-slate-400">Revenue − Diesel − Repairs − Spares</span>
              </div>
              <div className="mt-5 space-y-3.5">
                {profitBars.map((bar) => (
                  <div key={bar.name}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600">{bar.name}</span>
                      <span className="font-mono font-bold text-slate-900">{bar.value}k</span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700"
                        style={{ width: `${bar.value}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Village khata dues */}
            <div className="rounded-2xl border border-slate-200 p-5">
              <h3 className="text-sm font-bold text-slate-900">Village-wise Khata Dues</h3>
              <div className="mt-5 space-y-4">
                {khataDues.map((row) => (
                  <div key={row.village}>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-600">{row.village}</span>
                      <span className="font-mono font-bold text-slate-900">{row.amount}</span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-amber-500" style={{ width: `${row.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {/* EMIs */}
            <div className="rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-2">
                <CircleDollarSign className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-bold text-slate-900">Tractor Loan EMIs</h3>
              </div>
              <div className="mt-4 space-y-3">
                {emis.map((emi) => (
                  <div
                    key={emi.name}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{emi.name}</p>
                      <p className="text-[11px] text-slate-500">{emi.due}</p>
                    </div>
                    <span className="font-mono text-lg font-bold text-slate-900">{emi.amount}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Subsidy tracker */}
            <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
              <div className="flex items-center gap-2">
                <BadgePercent className="h-4 w-4 text-brand-600" />
                <h3 className="text-sm font-bold text-slate-900">40% Harvester Subsidy Tracker</h3>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                Subsidy claim filed for Combine Harvester #1 under the state farm mechanisation scheme.
              </p>
              <div className="mt-5">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                  <span>Claim progress</span>
                  <span className="font-mono">40% · {'\u20B97,60,000'} of {'\u20B919,00,000'}</span>
                </div>
                <div className="mt-2 h-3 w-full overflow-hidden rounded-full bg-white ring-1 ring-brand-100">
                  <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-brand-700" style={{ width: '40%' }} />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  {['Applied', 'Verified', 'Credited'].map((stage, index) => (
                    <div
                      key={stage}
                      className={`rounded-lg px-2 py-2 text-center text-[11px] font-bold ${
                        index < 2 ? 'bg-brand-600 text-white' : 'bg-white text-slate-500 ring-1 ring-brand-100'
                      }`}
                    >
                      {stage}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </Container>
    </Section>
  )
}
