import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Fuel,
  Gauge,
  Lock,
  Package,
  RefreshCw,
  ShieldCheck,
  Tractor,
  Users,
  Wrench,
} from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Pill, Section, SectionHeading } from './ui'

const pillars = [
  {
    icon: ShieldCheck,
    title: 'Direct Revenue Protection',
    desc: 'Zero lost peak days — every breakdown is caught before it costs a booking.',
  },
  {
    icon: Lock,
    title: 'Real-Time Dispatch Lock',
    desc: 'Machines and operators are locked to a job so nothing is double-booked.',
  },
  {
    icon: Gauge,
    title: 'True Unit Economics',
    desc: 'Revenue minus diesel, repairs and spares — per machine, per hour.',
  },
  {
    icon: Fuel,
    title: 'Diesel Anomaly & Small-Tool Repair Loop',
    desc: 'Flag odd fuel burns and auto-deduct small-tool damage from the deposit.',
  },
]

export default function FleetHealth() {
  const { t } = useLang()
  const [step, setStep] = useState(0)

  return (
    <Section id="fleet-health" className="bg-slate-50">
      <Container>
        <SectionHeading eyebrow="Fleet Health & Spares" title={t('fleet.title')} sub={t('fleet.subtitle')} />

        {/* Pillars */}
        <div className="mt-12 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {pillars.map((pillar) => {
            const Icon = pillar.icon
            return (
              <div key={pillar.title} className="rounded-2xl border border-slate-200 bg-white p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                  <Icon className="h-5 w-5" strokeWidth={2.1} />
                </span>
                <h3 className="mt-4 text-[15px] font-bold leading-snug text-slate-900">{pillar.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{pillar.desc}</p>
              </div>
            )
          })}
        </div>

        {/* 3-step interactive demo */}
        <div className="mt-10 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04),0_30px_60px_-45px_rgba(15,23,42,0.4)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
                <Wrench className="h-4 w-4" />
              </span>
              <span className="text-sm font-bold text-slate-900">30-Second Judge Demo</span>
            </div>
            <button
              type="button"
              onClick={() => setStep(0)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-brand-700"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Reset demo
            </button>
          </div>

          <div className="grid gap-6 p-6 lg:grid-cols-3">
            {/* Step 1 */}
            <div className="flex flex-col rounded-2xl border border-slate-200 p-5">
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-[11px] font-bold text-white">
                  1
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Operator
                </span>
              </div>
              <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">
                Operator on-site reports a machine failure the moment it happens.
              </p>
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`mt-4 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition-colors ${
                  step >= 1 ? 'bg-slate-100 text-slate-500' : 'bg-red-600 text-white hover:bg-red-700'
                }`}
              >
                <AlertTriangle className="h-4 w-4" />
                Report Breakdown (Snapped Belt) on Harvester #1
              </button>
            </div>

            {/* Step 2 */}
            <div className={`flex flex-col rounded-2xl border p-5 transition-colors ${step >= 1 ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-slate-50/60'}`}>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-[11px] font-bold text-white">
                  2
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  Fleet Health Alert
                </span>
              </div>

              {step >= 1 ? (
                <div className="animate-pop mt-3 flex-1 space-y-2">
                  <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-red-700 ring-1 ring-red-200">
                    <Package className="h-4 w-4" /> Belt stock: 0 — Reorder triggered
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-amber-700 ring-1 ring-amber-200">
                    <Gauge className="h-4 w-4" /> Harvester #1: 80 engine hrs overdue
                  </div>
                  <div className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-700 ring-1 ring-slate-200">
                    <Users className="h-4 w-4" /> 3 farmers waiting in queue
                  </div>
                </div>
              ) : (
                <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-400">
                  Alerts appear here automatically after a breakdown is reported.
                </p>
              )}
            </div>

            {/* Step 3 */}
            <div className={`flex flex-col rounded-2xl border p-5 transition-colors ${step >= 2 ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50/60'}`}>
              <div className="flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 font-mono text-[11px] font-bold text-white">
                  3
                </span>
                <span className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  One-Click Reassign
                </span>
              </div>

              <p className="mt-3 flex-1 text-sm leading-relaxed text-slate-600">
                Move the waiting queue to a healthy machine and notify every farmer in Hindi.
              </p>

              <div className="mt-4">
                {step >= 2 ? (
                  <div className="animate-pop">
                    <div className="flex items-center justify-between rounded-lg bg-white px-3 py-2 ring-1 ring-emerald-200">
                      <span className="flex items-center gap-2 text-xs font-bold text-slate-700">
                        <Tractor className="h-4 w-4 text-brand-600" /> Harvester #2
                      </span>
                      <Pill tone="available" live>
                        {t('status.available')}
                      </Pill>
                    </div>
                    <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-3">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" /> {t('fleet.alertReady')}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
                        नमस्ते, आपकी कंबाइन हार्वेस्टर सेवा अब हार्वेस्टर #2 से होगी। कृपया सुबह 7 बजे
                        तैयार रहें।
                      </p>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={step < 1}
                    onClick={() => setStep(2)}
                    className={`inline-flex w-full items-center justify-center gap-2 rounded-full px-4 py-2.5 text-xs font-bold transition-colors ${
                      step < 1
                        ? 'cursor-not-allowed bg-slate-100 text-slate-400'
                        : 'bg-brand-600 text-white hover:bg-brand-700'
                    }`}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Reassign Queue to Harvester #2 &amp; Notify Farmers
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </Container>
    </Section>
  )
}
