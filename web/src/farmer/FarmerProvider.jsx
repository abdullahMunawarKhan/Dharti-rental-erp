import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { AlertCircle, LogOut } from 'lucide-react'
import Loader from '../components/Loader'
import { supabase } from '../lib/supabase'
import { translator } from '../i18n/farmerTranslations'
import * as db from '../lib/farmerApi'

const FarmerContext = createContext(null)

export function useFarmer() {
  const ctx = useContext(FarmerContext)
  if (!ctx) throw new Error('useFarmer must be used inside FarmerProvider')
  return ctx
}

const LANG_KEY = 'farmer_lang'
const THEME_KEY = 'farmer_theme'

const EMPTY = {
  loading: true,
  error: null,
  farmer: null,
  fields: [],
  bookings: [],
  changes: [],
  machines: [],
  tools: [],
  villages: [],
  settings: {},
}

/**
 * Loads the logged-in farmer's world once and shares it with every
 * `/farmer/*` screen: profile, saved addresses, bookings, booking changes,
 * the village/machine/tool catalogue, app settings, plus the language and
 * theme preferences (persisted to localStorage and `farmers.preferred_lang`).
 */
export default function FarmerProvider() {
  const [data, setData] = useState(EMPTY)
  const [lang, setLangState] = useState(() => localStorage.getItem(LANG_KEY) || 'hi')
  const [theme, setThemeState] = useState(() => localStorage.getItem(THEME_KEY) || 'light')

  // Theme → <html class="dark"> (Tailwind `dark:` variant), removed on unmount.
  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
  }, [theme])
  useEffect(() => () => document.documentElement.classList.remove('dark'), [])

  const load = useCallback(async () => {
    if (!supabase) {
      setData({ ...EMPTY, loading: false, error: 'error.noFarmer' })
      return
    }
    const {
      data: { session },
    } = await supabase.auth.getSession()
    if (!session?.user) {
      setData({ ...EMPTY, loading: false })
      return
    }
    try {
      const [farmer, villages, machines, tools, settings] = await Promise.all([
        db.fetchFarmer(),
        db.fetchVillages(),
        db.fetchMachines(),
        db.fetchTools(),
        db.fetchSettings(),
      ])
      if (!farmer) {
        setData({ ...EMPTY, loading: false, error: 'error.noFarmer' })
        return
      }
      const [fields, bookings] = await Promise.all([
        db.fetchFields(farmer.id),
        db.fetchBookings(farmer.id),
      ])
      const changes = await db.fetchBookingChanges(bookings.map((b) => b.id))
      setData({ loading: false, error: null, farmer, villages, machines, tools, settings, fields, bookings, changes })
      // Adopt the saved server preference only if the farmer never chose here.
      if (!localStorage.getItem(LANG_KEY) && farmer.preferred_lang) {
        setLangState(farmer.preferred_lang)
        localStorage.setItem(LANG_KEY, farmer.preferred_lang)
      }
    } catch {
      setData({ ...EMPTY, loading: false, error: 'error.load' })
    }
  }, [])

  useEffect(() => {
    load()
    if (!supabase) return undefined
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) load()
      else setData({ ...EMPTY, loading: false })
    })
    return () => sub?.subscription?.unsubscribe()
  }, [load])

  const setLang = useCallback((next) => {
    setLangState(next)
    localStorage.setItem(LANG_KEY, next)
    // Fire-and-forget: remember the choice on the farmer row for the mobile app.
    db.farmerWrite.updateProfile({ preferred_lang: next }).catch(() => {})
  }, [])

  const setTheme = useCallback((next) => {
    setThemeState(next)
    localStorage.setItem(THEME_KEY, next)
  }, [])

  const signOut = useCallback(async () => {
    if (supabase) await supabase.auth.signOut()
    window.location.assign('/login')
  }, [])

  const t = useMemo(() => translator(lang), [lang])

  const value = useMemo(
    () => ({ ...data, lang, theme, setLang, setTheme, signOut, t, reload: load }),
    [data, lang, theme, setLang, setTheme, signOut, t, load],
  )

  if (data.loading) return <FarmerGate loading />
  if (data.error) return <FarmerGate message={t(data.error)} onRetry={load} />

  return (
    <FarmerContext.Provider value={value}>
      <Outlet />
    </FarmerContext.Provider>
  )
}

function FarmerGate({ loading = false, message, onRetry }) {
  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    window.location.assign('/login')
  }

  return (
    <div className="grid min-h-screen place-items-center bg-slate-50 px-6">
      <div className="w-full max-w-sm text-center">
        {loading ? (
          <Loader label="Loading…" />
        ) : (
          <>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-200">
              <AlertCircle className="h-6 w-6" />
            </span>
            <p className="mt-4 text-sm font-semibold text-slate-700">{message}</p>
            <div className="mt-6 space-y-2">
              {onRetry ? (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"
                >
                  Try again
                </button>
              ) : null}
              <button
                type="button"
                onClick={signOut}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
