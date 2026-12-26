import { useState } from 'react'
import {
  Bell,
  Check,
  ClipboardList,
  Clock,
  MapPin,
  Mic,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Sparkles,
  User,
  X,
} from 'lucide-react'
import { useLang } from '../lib/i18n'
import { Container, Pill, Section, SectionHeading } from './ui'
import { LangToggle } from './Navbar'

const tabs = [
  { id: 'profile', label: 'Onboarding & Profile', short: 'Profile', icon: User },
  { id: 'booking', label: 'Make New Booking', short: 'Booking', icon: Plus },
  { id: 'bookings', label: 'View Bookings', short: 'Bookings', icon: ClipboardList },
]

const fields = [
  { khasra: 'Khasra 112/2', village: 'Village Sanwer', acres: '4.5 acres', crop: 'Soybean' },
  { khasra: 'Khasra 88/1', village: 'Village Betma', acres: '2.0 acres', crop: 'Wheat' },
  { khasra: 'Khasra 45/3', village: 'Village Manpur', acres: '6.5 acres', crop: 'Soybean' },
]

function PhoneShell({ dark, children }) {
  const screen = dark ? 'bg-slate-950 text-slate-100' : 'bg-white text-slate-900'
  const bar = dark ? 'bg-slate-950 text-slate-300' : 'bg-white text-slate-500'

  return (
    <div className="mx-auto w-full max-w-[350px]">
      <div className="rounded-[2.75rem] border-[10px] border-slate-900 bg-slate-900 shadow-[0_40px_80px_-40px_rgba(15,23,42,0.6)]">
        <div className={`relative overflow-hidden rounded-[2.05rem] ${screen}`}>
          {/* Status bar */}
          <div className={`flex items-center justify-between px-5 pb-1 pt-3 text-[11px] font-semibold ${bar}`}>
            <span className="font-mono">9:41</span>
            <span className="absolute left-1/2 top-2 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" />
            <span className="flex items-center gap-1">
              <span className="text-[10px]">4G</span>
              <span className="inline-block h-2.5 w-5 rounded-sm border border-current opacity-70" />
            </span>
          </div>

          <div className="thin-scrollbar h-[600px] overflow-y-auto px-4 pb-6 pt-2">{children}</div>
        </div>
      </div>
    </div>
  )
}

function ProfileTab({ dark }) {
  const muted = dark ? 'text-slate-400' : 'text-slate-500'
  const card = dark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
  const inputBase = dark
    ? 'bg-slate-900 border-slate-700 text-slate-100 placeholder:text-slate-500'
    : 'bg-white border-slate-200 text-slate-900 placeholder:text-slate-400'

  return (
    <div className="animate-fade-up space-y-4">
      <div>
        <p className={`text-[11px] font-semibold uppercase tracking-wide ${muted}`}>Login</p>
        <h4 className="text-base font-bold">Welcome, Ramesh Patil</h4>
      </div>

      <div className="space-y-2.5">
        <input
          readOnly
          value="Ramesh Patil"
          className={`w-full rounded-xl border px-3.5 py-2.5 text-[13px] font-medium ${inputBase}`}
        />
        <input
          readOnly
          value="+91 98765 43210"
          className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-[13px] ${inputBase}`}
        />
      </div>

      <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${card}`}>
        <span className="text-[12px] font-semibold">App language</span>
        <LangToggle size="sm" />
      </div>

      <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${card}`}>
        <span className="text-[12px] font-semibold">Preview: {dark ? 'Dark' : 'Light'}</span>
        <span className={`text-[11px] font-medium ${muted}`}>tap the toggle above</span>
      </div>

      <div>
        <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${muted}`}>
          Saved field addresses
        </p>
        <div className="space-y-2">
          {fields.map((field) => (
            <div key={field.khasra} className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 ${card}`}>
              <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-600 text-white">
                <MapPin className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{field.khasra}</p>
                <p className={`truncate text-[11px] ${muted}`}>{field.village}</p>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono text-[12px] font-bold text-brand-500">{field.acres}</p>
                <p className={`text-[10px] ${muted}`}>{field.crop}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function BookingTab({ dark }) {
  const muted = dark ? 'text-slate-400' : 'text-slate-500'
  const card = dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
  const [aiOpen, setAiOpen] = useState(true)
  const [decision, setDecision] = useState('pending')

  const slots = [
    { name: 'Tractor + Rotavator', slots: '2 slots tomorrow' },
    { name: 'Seed Drill', slots: '1 slot tomorrow' },
    { name: 'Small Tools', slots: 'self-pickup today' },
  ]

  return (
    <div className="animate-fade-up space-y-4">
      {/* Two big primary buttons */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          className="flex flex-col items-start gap-1.5 rounded-2xl bg-brand-600 px-3.5 py-3.5 text-left text-white shadow-lg shadow-brand-600/25"
        >
          <Plus className="h-5 w-5" />
          <span className="text-[13px] font-bold leading-tight">Make Booking</span>
        </button>
        <button
          type="button"
          className={`flex flex-col items-start gap-1.5 rounded-2xl border px-3.5 py-3.5 text-left ${card}`}
        >
          <ClipboardList className="h-5 w-5 text-brand-500" />
          <span className="text-[13px] font-bold leading-tight">View Bookings</span>
        </button>
      </div>

      {/* Live available slots */}
      <div>
        <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${muted}`}>
          Live available resource slots
        </p>
        <div className="space-y-2">
          {slots.map((slot) => (
            <div key={slot.name} className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${card}`}>
              <span className="text-[12px] font-semibold">{slot.name}</span>
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                {slot.slots}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Delivery ETA */}
      <div className={`rounded-xl border px-3.5 py-3 ${card}`}>
        <div className="flex items-center gap-2">
          <Navigation className="h-4 w-4 text-brand-500" />
          <span className="text-[12px] font-bold">Delivery &amp; return</span>
        </div>
        <p className={`mt-1.5 text-[11px] leading-relaxed ${muted}`}>
          Heavy machine — auto ETA <span className="font-semibold text-brand-500">40 min</span> from the
          Sanwer depot.
        </p>
        <p className={`mt-1 text-[11px] leading-relaxed ${muted}`}>
          Small Tools — self-pickup, return by{' '}
          <span className="font-semibold text-brand-500">6:00 PM, 27 Dec</span>.
        </p>
      </div>

      {/* Controller contact */}
      <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${card}`}>
        <div>
          <p className="text-[12px] font-bold">Controller: Suresh</p>
          <p className="font-mono text-[11px] text-brand-500">+91 98765 11223</p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1.5 text-[11px] font-bold text-white"
        >
          <Phone className="h-3.5 w-3.5" /> Call
        </button>
      </div>

      {/* AI Assistant popup */}
      {aiOpen ? (
        <div className="animate-pop rounded-2xl border border-brand-200 bg-brand-50 p-3.5 shadow-lg">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-600 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span className="text-[12px] font-bold text-brand-900">Call AI Assistant</span>
            </div>
            <button type="button" onClick={() => setAiOpen(false)} aria-label="Close">
              <X className="h-4 w-4 text-brand-700" />
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-brand-900">
            Draft: <span className="font-semibold">Tractor + Rotavator</span> for Khasra 112/2, Sanwer —
            tomorrow <span className="font-semibold">7:00 AM</span>, est. 3 hrs (₹3,000).
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              className="rounded-full bg-brand-600 py-2 text-[11px] font-bold text-white"
            >
              Confirm
            </button>
            <button
              type="button"
              className={`rounded-full border py-2 text-[11px] font-bold ${dark ? 'border-slate-700 text-slate-200' : 'border-brand-200 bg-white text-brand-700'}`}
            >
              Edit
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setAiOpen(true)}
          className="flex w-full items-center gap-2 rounded-2xl border border-dashed border-brand-300 bg-brand-50/60 px-3.5 py-2.5 text-[12px] font-bold text-brand-700"
        >
          <Mic className="h-4 w-4" /> Call AI Assistant (voice / Hindi)
        </button>
      )}

      {/* Controller updated draft banner */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4 text-amber-600" />
          <span className="text-[12px] font-bold text-amber-900">Controller updated your draft</span>
        </div>
        <p className="mt-1.5 text-[11px] leading-relaxed text-amber-900">
          New slot: <span className="font-semibold">2:00 PM</span> (Driver Ramesh). Please confirm.
        </p>
        {decision === 'pending' ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setDecision('agreed')}
              className="rounded-full bg-emerald-600 py-2 text-[11px] font-bold text-white"
            >
              Agree &amp; Confirm
            </button>
            <button
              type="button"
              onClick={() => setDecision('rejected')}
              className="rounded-full border border-amber-300 bg-white py-2 text-[11px] font-bold text-amber-700"
            >
              Reject
            </button>
          </div>
        ) : (
          <div
            className={`mt-3 flex items-center gap-2 rounded-full px-3 py-2 text-[11px] font-bold ${
              decision === 'agreed'
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-red-100 text-red-700'
            }`}
          >
            {decision === 'agreed' ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <X className="h-3.5 w-3.5" />
            )}
            {decision === 'agreed' ? 'Confirmed — Hindi alert queued to outbox' : 'Rejected — controller notified'}
          </div>
        )}
      </div>
    </div>
  )
}

function BookingsTab({ dark }) {
  const muted = dark ? 'text-slate-400' : 'text-slate-500'
  const card = dark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
  const [reordered, setReordered] = useState(false)

  const past = [
    { name: 'Tractor + Rotavator', meta: '12 Nov · Sanwer · 4 hrs', status: 'Completed', tone: 'available' },
    { name: 'Seed Drill', meta: '03 Nov · Betma · 2 acres', status: 'Incomplete', tone: 'repair' },
  ]

  return (
    <div className="animate-fade-up space-y-4">
      <div>
        <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${muted}`}>Current</p>
        <div className="rounded-2xl border border-brand-200 bg-brand-50 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-bold text-brand-900">Combine Harvester #1</span>
            <Pill tone="info" live>
              In Progress
            </Pill>
          </div>
          <p className="mt-1.5 text-[11px] text-brand-800">Village Betma · Khasra 88/1 · 2.0 acres</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-brand-700">
            <Clock className="h-3.5 w-3.5" /> Started 11:20 AM · hour meter running
          </div>
        </div>
      </div>

      <div>
        <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${muted}`}>History</p>
        <div className="space-y-2">
          {past.map((item) => (
            <div key={item.name} className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${card}`}>
              <div>
                <p className="text-[12px] font-bold">{item.name}</p>
                <p className={`text-[10px] ${muted}`}>{item.meta}</p>
              </div>
              <Pill tone={item.tone}>{item.status}</Pill>
            </div>
          ))}
        </div>
      </div>

      <div>
        <p className={`mb-2 text-[11px] font-semibold uppercase tracking-wide ${muted}`}>Drafts</p>
        <div className={`rounded-xl border px-3.5 py-3 ${card}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[12px] font-bold">Tractor + Rotavator</p>
              <p className={`text-[10px] ${muted}`}>Sanwer · tomorrow 7:00 AM</p>
            </div>
            <Pill tone="pending">Draft</Pill>
          </div>
          <button
            type="button"
            onClick={() => setReordered(true)}
            className={`mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-full py-2 text-[11px] font-bold ${
              reordered ? 'bg-emerald-100 text-emerald-800' : 'bg-brand-600 text-white'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {reordered ? 'Reordered — draft updated' : 'Reorder'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function FarmerApp() {
  const { t } = useLang()
  const [tab, setTab] = useState('profile')
  const [dark, setDark] = useState(false)

  const flow = [
    { title: 'Onboarding & Profile', desc: 'Login with Name + Phone, EN/हिंदी, light/dark and multiple saved field addresses.' },
    { title: 'Make New Booking', desc: 'Big primary actions, live slots, AI-assistant draft confirm / edit and delivery ETA.' },
    { title: 'Agree & Reject', desc: 'When the controller updates a draft, the farmer approves or rejects from the app.' },
    { title: 'View Bookings', desc: 'Current status, past history (Completed / Incomplete) and drafts with Reorder.' },
  ]

  return (
    <Section id="farmer-app">
      <Container>
        <SectionHeading eyebrow="Farmer App" title={t('app.title')} sub={t('app.subtitle')} />

        <div className="mt-12 grid items-start gap-10 lg:grid-cols-[1fr_auto] lg:gap-16">
          {/* Explanation column */}
          <div className="order-2 lg:order-1">
            <div className="mb-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDark((v) => !v)}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:border-brand-200 hover:text-brand-700"
              >
                <span className={`h-3 w-3 rounded-full ${dark ? 'bg-slate-900' : 'bg-amber-400'}`} />
                Light / Dark preview
              </button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {flow.map((item, index) => (
                <div key={item.title} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <span className="font-mono text-xs font-bold text-brand-600">
                    0{index + 1}
                  </span>
                  <h3 className="mt-2 text-[15px] font-bold text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Phone column */}
          <div className="order-1 w-full lg:order-2">
            {/* Tabs */}
            <div className="no-scrollbar mb-5 flex gap-2 overflow-x-auto pb-1">
              {tabs.map((item) => {
                const Icon = item.icon
                const active = tab === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-brand-600 text-white shadow-sm'
                        : 'border border-slate-200 bg-white text-slate-600 hover:text-brand-700'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{item.label}</span>
                    <span className="sm:hidden">{item.short}</span>
                  </button>
                )
              })}
            </div>

            <PhoneShell dark={dark}>
              {tab === 'profile' ? <ProfileTab dark={dark} /> : null}
              {tab === 'booking' ? <BookingTab dark={dark} /> : null}
              {tab === 'bookings' ? <BookingsTab dark={dark} /> : null}
            </PhoneShell>
          </div>
        </div>
      </Container>
    </Section>
  )
}
