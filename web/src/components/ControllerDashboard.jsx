import { useState } from 'react'
import {
  Check,
  Megaphone,
  Navigation,
  PhoneCall,
  PhoneOff,
  Send,
  Sparkles,
  Users,
} from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Pill, Section, SectionHeading } from './ui'

const missedCalls = [
  { name: 'Ramesh Patil', village: 'Sanwer', time: '7:42 AM', tries: 2 },
  { name: 'Sunita Bai', village: 'Betma', time: '8:15 AM', tries: 1 },
  { name: 'Kailash Yadav', village: 'Manpur', time: '9:03 AM', tries: 3 },
]

export default function ControllerDashboard() {
  const { t } = useLang()
  const [sent, setSent] = useState(false)
  const [calledIds, setCalledIds] = useState([])

  const markCalled = (name) => {
    setCalledIds((prev) => (prev.includes(name) ? prev : [...prev, name]))
  }

  return (
    <Section id="controller" className="relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-700 to-brand-900">
      <div className="pointer-events-none absolute -top-24 right-0 h-80 w-80 rounded-full bg-brand-500/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 left-0 h-80 w-80 rounded-full bg-brand-400/20 blur-3xl" />

      <Container className="relative">
        <SectionHeading light eyebrow="Controller Dashboard" title={t('controller.title')} sub={t('controller.subtitle')} />

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {/* Missed-call recovery */}
          <div className="rounded-2xl border border-white/15 bg-white/95 p-6 shadow-2xl backdrop-blur">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-50 text-red-600 ring-1 ring-red-100">
                <PhoneOff className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900">Outbound Missed-Call Recovery</h3>
                <p className="text-xs text-slate-500">One-click callback list for missed farmer calls</p>
              </div>
            </div>

            <div className="mt-5 space-y-2.5">
              {missedCalls.map((call) => {
                const done = calledIds.includes(call.name)
                return (
                  <div
                    key={call.name}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200">
                        <Users className="h-4 w-4" />
                      </span>
                      <div>
                        <p className="text-sm font-bold text-slate-900">{call.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {call.village} · missed {call.time} · {call.tries}× tries
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => markCalled(call.name)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition-colors ${
                        done
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-brand-600 text-white hover:bg-brand-700'
                      }`}
                    >
                      {done ? <Check className="h-3.5 w-3.5" /> : <PhoneCall className="h-3.5 w-3.5" />}
                      {done ? 'Called' : 'Call Back'}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Smart batching */}
          <div className="rounded-2xl border border-white/15 bg-white/95 p-6 shadow-2xl backdrop-blur">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
                <Sparkles className="h-4.5 w-4.5" />
              </span>
              <div>
                <h3 className="text-base font-bold text-slate-900">Nearby Smart-Batch Suggestion</h3>
                <p className="text-xs text-slate-500">Save travel, diesel and hours on the same route</p>
              </div>
            </div>

            <blockquote className="mt-5 rounded-xl border border-brand-100 bg-brand-50/70 p-4 text-sm leading-relaxed text-slate-700">
              <span className="font-semibold text-brand-800">Smart Batching:</span> Tractor #2 + Seed
              Drill #1 is already in <span className="font-semibold">Village X</span> tomorrow morning
              (finishing at 11 AM). Ask farmer to wait 1 day to save{' '}
              <span className="font-semibold text-brand-700">12 km</span> of travel &amp; diesel?
            </blockquote>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-slate-600">
                <Navigation className="h-3.5 w-3.5" /> 12 km saved
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-slate-600">
                ~9 L diesel saved
              </span>
              <Pill tone="available">{'\u20B92,400'} route cost avoided</Pill>
            </div>

            <button
              type="button"
              onClick={() => setSent((v) => !v)}
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-brand-900/30 transition-colors hover:bg-brand-700"
            >
              <Send className="h-4 w-4" />
              Suggest Tomorrow Slot (Send Hindi Alert)
            </button>

            {sent ? (
              <div className="animate-pop mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                <div className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-emerald-600" />
                  <span className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                    Queued to outbox
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-emerald-900">
                  नमस्ते रमेश जी, आपका ट्रैक्टर + सीड ड्रिल कल सुबह गाँव X में ही रहेगा। कल शाम का स्लॉट
                  लेने पर 12 किमी की आवाजाही और डीज़ल बचेगा। कृपया कन्फर्म करें।
                </p>
                <p className="mt-2 font-mono text-[11px] text-emerald-700">
                  WhatsApp + SMS · Hindi · sent to +91 98765 43210
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </Container>
    </Section>
  )
}
