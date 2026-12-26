import { Link, NavLink, Outlet } from 'react-router-dom'
import { CalendarCheck, Home, Phone, PlusCircle, Settings } from 'lucide-react'
import { CONTROLLER_PHONE } from '../lib/farmerApi'
import { useFarmer } from './FarmerProvider'
import { LangToggle, ThemeToggle } from './components'

const NAV = [
  { to: '/farmer', labelKey: 'nav.home', icon: Home, end: true },
  { to: '/farmer/book', labelKey: 'nav.book', icon: PlusCircle },
  { to: '/farmer/bookings', labelKey: 'nav.bookings', icon: CalendarCheck },
  { to: '/farmer/settings', labelKey: 'nav.settings', icon: Settings },
]

/** Mobile-first farmer shell: brand bar, language/theme toggles, bottom nav. */
export default function FarmerLayout() {
  const { t, lang, setLang, theme, setTheme, farmer } = useFarmer()

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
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

      <main className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:pb-12">
        <Outlet />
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
