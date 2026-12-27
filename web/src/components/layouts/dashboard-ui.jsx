import { useEffect, useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ArrowLeft, Bell, ChevronRight, LogOut, Menu, Wheat, X } from 'lucide-react'
import { LangToggle } from '../Navbar'
import { supabase } from '../../lib/supabase'
import { useLang } from '../../lib/i18n'
import { LiveDot, Pill } from '../ui'

/**
 * Small set of dashboard primitives shared by the Admin (Owner) and
 * Manager (Staff / Dispatch) consoles. Kept intentionally lean and
 * on-theme: #FFFFFF canvas, #F8FAFC / #EFF6FF surfaces, #2563EB accent,
 * #0F172A headings, #E2E8F0 borders.
 */

export function PageHeader({ icon: Icon, eyebrow, title, subtitle, actions }) {
  return (
    <header className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-start gap-3">
        {Icon ? (
          <span className="mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100">
            <Icon className="h-5 w-5" strokeWidth={2} />
          </span>
        ) : null}
        <div>
          {eyebrow ? (
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          {subtitle ? <p className="mt-1 max-w-2xl text-sm text-slate-500">{subtitle}</p> : null}
        </div>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

export function Panel({ title, subtitle, action, children, className = '', bodyClass = '' }) {
  return (
    <section
      className={`rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
    >
      {title || action ? (
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-slate-900">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      ) : null}
      <div className={`px-5 py-4 ${bodyClass}`}>{children}</div>
    </section>
  )
}

const kpiTones = {
  neutral: 'text-slate-900',
  brand: 'text-brand-700',
  available: 'text-emerald-700',
  pending: 'text-amber-700',
  repair: 'text-red-700',
}

export function Kpi({ label, value, sub, icon: Icon, tone = 'neutral', live = false, dotTone }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
          {label}
        </span>
        {live ? (
          <LiveDot tone={dotTone ?? tone} />
        ) : Icon ? (
          <Icon className="h-4 w-4 text-slate-300" strokeWidth={2} />
        ) : null}
      </div>
      <p className={`mt-2 font-mono text-2xl font-bold ${kpiTones[tone] ?? kpiTones.neutral}`}>
        {value}
      </p>
      {sub ? <p className="mt-1 text-xs text-slate-500">{sub}</p> : null}
    </div>
  )
}

export function Bar({ pct, tone = 'brand', height = 'h-2' }) {
  const tones = {
    brand: 'bg-brand-600',
    available: 'bg-emerald-500',
    pending: 'bg-amber-500',
    repair: 'bg-red-500',
    neutral: 'bg-slate-400',
  }
  return (
    <div className={`w-full overflow-hidden rounded-full bg-slate-100 ${height}`}>
      <div
        className={`${height} rounded-full ${tones[tone] ?? tones.brand} transition-all duration-500`}
        style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
      />
    </div>
  )
}

export function Th({ children, className = '' }) {
  return (
    <th
      className={`whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${className}`}
    >
      {children}
    </th>
  )
}

export function Td({ children, className = '' }) {
  return <td className={`px-4 py-3 text-sm text-slate-700 ${className}`}>{children}</td>
}

export function TableShell({ head, children }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse">
        <thead className="border-b border-slate-100 bg-slate-50/60">
          <tr>{head}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  )
}

export function StatusPill({ status, label, live = false }) {
  const { t } = useLang()
  const meta = statusMeta(status, t, label)
  return (
    <Pill tone={meta.tone} live={live}>
      {meta.label}
    </Pill>
  )
}

/** Local status → theme tone resolver (mirrors lib/format statusBadge). */
function statusMeta(status, t, labelOverride) {
  const key = String(status ?? '').toLowerCase().trim()
  const map = {
    available: ['status.available', 'available'],
    active: ['status.active', 'available'],
    paid: ['status.paid', 'available'],
    completed: ['status.completed', 'available'],
    sent: ['status.sent', 'available'],
    resolved: ['status.resolved', 'available'],
    ok: ['status.ok', 'available'],
    in_progress: ['status.inProgress', 'info'],
    scheduled: ['status.scheduled', 'info'],
    assigned: ['status.assigned', 'info'],
    rented: ['status.rented', 'info'],
    pending: ['status.pending', 'pending'],
    queued: ['status.queued', 'pending'],
    due: ['status.due', 'pending'],
    partial: ['status.partial', 'pending'],
    reorder: ['status.reorder', 'repair'],
    under_repair: ['status.underRepair', 'repair'],
    breakdown: ['status.breakdown', 'repair'],
    overdue: ['status.overdue', 'repair'],
    unpaid: ['status.unpaid', 'repair'],
    failed: ['status.failed', 'repair'],
    late: ['status.late', 'repair'],
    damaged: ['status.damaged', 'repair'],
  }
  const [labelKey, tone] = map[key] ?? [null, 'neutral']
  const fallback = labelKey ? t(labelKey) : status || '—'
  return { label: labelOverride ?? fallback, tone }
}

/** First-letter initials (max 2 words) for the avatar chip. */
function initialsOf(name) {
  if (!name) return '·'
  const parts = String(name).trim().split(/\s+/).slice(0, 2)
  const text = parts.map((p) => p[0]?.toUpperCase() ?? '').join('')
  return text || '·'
}

export function EmptyState({ icon: Icon, title, hint }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
      {Icon ? <Icon className="mb-2 h-6 w-6 text-slate-300" /> : null}
      <p className="text-sm font-semibold text-slate-600">{title}</p>
      {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  )
}

/** Primary button styled on-theme. */
export function Button({ as: As = 'button', variant = 'primary', size = 'md', className = '', children, ...rest }) {
  const variants = {
    primary: 'bg-brand-600 text-white hover:bg-brand-700 ring-brand-600',
    ghost: 'bg-white text-slate-700 hover:bg-slate-50 ring-slate-200',
    soft: 'bg-brand-50 text-brand-700 hover:bg-brand-100 ring-brand-100',
    danger: 'bg-red-600 text-white hover:bg-red-700 ring-red-600',
  }
  const sizes = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
  }
  return (
    <As
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold ring-1 ring-inset transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]} ${sizes[size]} ${className}`}
      {...rest}
    >
      {children}
    </As>
  )
}

/**
 * Shared sidebar shell used by AdminLayout and ManagerLayout.
 * `nav` is [{ to, label, icon, end }], `role` is the console label shown
 * under the brand mark.
 */
export function DashboardShell({ nav, role, children }) {
  const { t } = useLang()
  const [open, setOpen] = useState(false)
  const [profile, setProfile] = useState(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!supabase) return
    let active = true

    async function loadProfile(userId) {
      const { data } = await supabase
        .from('profiles')
        .select('name, role')
        .eq('id', userId)
        .single()
      if (active) setProfile(data ?? null)
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      if (data?.session?.user) loadProfile(data.session.user.id)
      else setProfile(null)
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      if (session?.user) loadProfile(session.user.id)
      else setProfile(null)
    })

    return () => {
      active = false
      sub?.subscription?.unsubscribe()
    }
  }, [])

  async function handleSignOut() {
    if (supabase) await supabase.auth.signOut()
    navigate('/login', { replace: true })
  }

  const displayName = profile?.name?.trim() || '—'
  const initials = initialsOf(profile?.name)

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile backdrop */}
      {open ? (
        <button
          type="button"
          aria-label={t('console.closeMenu')}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-sm lg:hidden"
        />
      ) : null}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-4">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white">
              <Wheat className="h-5 w-5" strokeWidth={2.2} />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-extrabold tracking-tight text-slate-900">
                Dharti Agri
              </span>
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-brand-600">
                {role}
              </span>
            </span>
          </Link>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label={t('console.closeMenu')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4 thin-scrollbar">
          {nav.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 ring-1 ring-brand-100'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`
              }
            >
              {Icon ? <Icon className="h-4.5 w-4.5 shrink-0" strokeWidth={2} /> : null}
              <span className="flex-1">{label}</span>
              <ChevronRight className="h-4 w-4 text-slate-300 group-hover:text-slate-400" />
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" />
            {t('console.backToLanding')}
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            {t('console.signOut')}
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 lg:hidden"
            aria-label={t('console.openMenu')}
          >
            <Menu className="h-4.5 w-4.5" />
          </button>

          <div className="flex items-center gap-2 text-sm">
            <LiveDot tone="available" />
            <span className="font-semibold text-slate-700">{t('common.live')}</span>
            <span className="hidden text-slate-300 sm:inline">·</span>
            <span className="hidden text-slate-500 sm:inline">
              {t('console.cluster')}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              className="relative grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
              aria-label={t('console.notifications')}
            >
              <Bell className="h-4.5 w-4.5" />
              <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-white" />
            </button>
            <LangToggle size="sm" />
            <div className="hidden items-center gap-2 rounded-full border border-slate-200 py-1 pl-1 pr-3 sm:flex">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-brand-600 text-[11px] font-bold text-white">
                {initials}
              </span>
              <span className="text-xs font-semibold text-slate-700">{displayName}</span>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  )
}
