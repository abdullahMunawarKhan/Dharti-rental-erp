import { Suspense } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { CalendarCheck, Home, LogOut, Moon, Phone, PlusCircle, Settings, Sun } from 'lucide-react'
import { PageLoader } from '../components/Loader'
import { CONTROLLER_PHONE } from '../lib/farmerApi'
import { useFarmer } from './FarmerProvider'
import { LangToggle, ThemeToggle } from './components'

const NAV = [
  { to: '/farmer', labelKey: 'nav.home', icon: Home, end: true },
  { to: '/farmer/book', labelKey: 'nav.book', icon: PlusCircle },
  { to: '/farmer/bookings', labelKey: 'nav.bookings', icon: CalendarCheck },
  { to: '/farmer/settings', labelKey: 'nav.settings', icon: Settings },
]

/** Farmer shell: a left sidebar on desktop, a brand bar + bottom nav on mobile. */
export default function FarmerLayout() {
  const { t, lang, setLang, theme, setTheme, signOut, farmer } = useFarmer()

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 sm:pl-60">
      {/* Left sidebar (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-slate-200 bg-white sm:flex dark:border-slate-800 dark:bg-slate-900">
        <Link
          to="/farmer"
          className="flex min-w-0 items-center gap-2 border-b border-slate-200 px-4 py-4 dark:border-slate-800"
        >
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-extrabold text-white">
            धर
          </span>
          <span className="min-w-0 leading-none">
            <span className="block truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
              {t('app.name')}
            </span>
            <span className="mt-0.5 block truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              {farmer?.name ?? t('app.tag')}
            </span>
          </span>
        </Link>
        <nav className="flex-1 space-y-1 p-3">
          {NAV.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`
              }
            >
              <Icon className="h-5 w-5" />
              {t(labelKey)}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-3 border-t border-slate-200 p-3 dark:border-slate-800">
          {/* Appearance */}
          <div>
            <p className="px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              {t('settings.appearance')}
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                ['light', t('settings.theme.light'), Sun],
                ['dark', t('settings.theme.dark'), Moon],
              ].map(([value, label, Icon]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTheme(value)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                    theme === value
                      ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/10 dark:text-brand-300'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>
          {/* Logout */}
          <button
            type="button"
            onClick={signOut}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-red-200 px-3 py-2 text-xs font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/30 dark:hover:bg-red-500/10"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('settings.logout')}
          </button>
        </div>
      </aside>

      {/* Top-right controls (desktop) */}
      <header className="sticky top-0 z-30 hidden items-center justify-end gap-2 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:flex dark:border-slate-800 dark:bg-slate-900/90">
        <a
          href={`tel:${CONTROLLER_PHONE}`}
          aria-label={t('common.callController')}
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
        >
          <Phone className="h-4 w-4" />
        </a>
        <LangToggle lang={lang} setLang={setLang} />
      </header>

      {/* Brand bar (mobile) */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur sm:hidden dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/farmer" className="flex min-w-0 items-center gap-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-extrabold text-white">
              धर
            </span>
            <span className="min-w-0 leading-none">
              <span className="block truncate text-sm font-extrabold tracking-tight text-slate-900 dark:text-white">
                {t('app.name')}
              </span>
              <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
                {farmer?.name ?? t('app.tag')}
              </span>
            </span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <a
              href={`tel:${CONTROLLER_PHONE}`}
              aria-label={t('common.callController')}
              className="grid h-9 w-9 place-items-center rounded-full border border-brand-200 bg-brand-50 text-brand-700 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
            >
              <Phone className="h-4 w-4" />
            </a>
            <LangToggle lang={lang} setLang={setLang} />
            <ThemeToggle theme={theme} setTheme={setTheme} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:pb-10 lg:max-w-7xl">
        <Suspense fallback={<PageLoader />}>
          <Outlet />
        </Suspense>
      </main>

      {/* Bottom nav (mobile) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur sm:hidden dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-around px-2 py-1.5">
          {NAV.map(({ to, labelKey, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-1 flex-col items-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold ${isActive ? 'text-brand-600' : 'text-slate-400'}`}>
              <Icon className="h-5 w-5" />
              {t(labelKey)}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
