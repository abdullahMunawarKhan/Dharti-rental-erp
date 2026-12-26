import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Leaf,
  Loader2,
  LogOut,
  ShieldAlert,
  Smartphone,
} from 'lucide-react'
import { dashboardPathForRole, isSupabaseConfigured, supabase, toE164 } from '../lib/supabase'

const OTP_LENGTH = 6

export default function Login() {
  const navigate = useNavigate()

  const [step, setStep] = useState('phone') // 'phone' | 'otp'
  const [phone, setPhone] = useState('') // 10 digits as typed
  const [otp, setOtp] = useState('')
  const [e164, setE164] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [needsSignup, setNeedsSignup] = useState(false)
  const [blocked, setBlocked] = useState(null) // { role }
  const [checking, setChecking] = useState(true) // initial session probe

  // Read the signed-in user's role and send them to their dashboard, or
  // flag the role as unsupported.
  async function routeByRole(userId) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, name, phone, role')
      .eq('id', userId)
      .single()

    const dest = dashboardPathForRole(profile?.role)
    if (dest) {
      navigate(dest, { replace: true })
      return
    }
    setBlocked({ role: profile?.role ?? null })
  }

  // If a session already exists on mount, skip straight to the redirect.
  useEffect(() => {
    let active = true

    async function probe() {
      if (!supabase) {
        setChecking(false)
        return
      }
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!active) return
      if (session?.user) {
        await routeByRole(session.user.id)
      }
      if (active) setChecking(false)
    }

    probe()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function sendOtp(e) {
    e.preventDefault()
    setError('')
    setNeedsSignup(false)

    const normalized = toE164(phone)
    if (!normalized) {
      setError('Enter a valid 10-digit mobile number.')
      return
    }
    if (!supabase) {
      setError('Sign-in is not configured on this deployment.')
      return
    }

    setBusy(true)
    const { error: err } = await supabase.auth.signInWithOtp({
      phone: normalized,
      options: { shouldCreateUser: false },
    })
    setBusy(false)

    if (err) {
      // Unregistered numbers are rejected because we never create users on login.
      const unregistered =
        err.code === 'otp_disabled' || /signups not allowed/i.test(err.message || '')
      if (unregistered) {
        setNeedsSignup(true)
        setError('This mobile number is not registered yet. Please sign up first.')
      } else {
        setError(err.message || 'Could not send the OTP. Please try again.')
      }
      return
    }
    setE164(normalized)
    setStep('otp')
  }

  async function verifyOtp(e) {
    e.preventDefault()
    setError('')

    const token = otp.replace(/\D/g, '')
    if (token.length !== OTP_LENGTH) {
      setError(`Enter the ${OTP_LENGTH}-digit code.`)
      return
    }

    setBusy(true)
    const { data, error: err } = await supabase.auth.verifyOtp({
      phone: e164,
      token,
      type: 'sms',
    })

    if (err) {
      setBusy(false)
      setError(err.message || 'Incorrect or expired code. Please try again.')
      return
    }

    await routeByRole(data.user.id)
    setBusy(false)
  }

  function changeNumber() {
    setStep('phone')
    setOtp('')
    setError('')
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    setBlocked(null)
    setStep('phone')
    setOtp('')
    setE164('')
    setError('')
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-8">
        {/* Brand */}
        <Link to="/" className="mb-8 flex items-center gap-2.5 self-start">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-sm">
            <Leaf className="h-5 w-5" strokeWidth={2.4} />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[15px] font-extrabold tracking-tight text-slate-900">
              Dharti <span className="text-brand-600">Agri</span> Rentals
            </span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400">
              Owner &amp; Dispatch Portal
            </span>
          </span>
        </Link>

        <div className="my-auto w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-7">
          {checking ? (
            <div className="flex flex-col items-center gap-3 py-10">
              <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
              <p className="text-sm font-medium text-slate-500">Checking your session…</p>
            </div>
          ) : blocked ? (
            <BlockedRole role={blocked.role} onSignOut={signOut} />
          ) : (
            <>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {step === 'phone' ? 'Sign in' : 'Verify OTP'}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {step === 'phone'
                  ? 'Enter your registered mobile number to receive a one-time code.'
                  : `We sent a ${OTP_LENGTH}-digit code to ${e164}.`}
              </p>

              {!isSupabaseConfigured ? (
                <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Supabase is not configured. Set VITE_SUPABASE_URL and
                  VITE_SUPABASE_ANON_KEY in web/.env.
                </p>
              ) : null}

              {step === 'phone' ? (
                <form onSubmit={sendOtp} className="mt-6 space-y-4">
                  <label className="block">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Mobile number
                    </span>
                    <div className="mt-1.5 flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
                      <Smartphone className="h-4 w-4 text-slate-400" />
                      <span className="ml-2 border-r border-slate-200 pr-2.5 text-sm font-semibold text-slate-500">
                        +91
                      </span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        autoFocus
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98765 43210"
                        className="w-full bg-transparent px-2.5 py-2.5 text-sm font-semibold tracking-wide text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                      />
                    </div>
                  </label>

                  <ErrorMessage message={error} />

                  {needsSignup ? (
                    <Link
                      to="/signup"
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100"
                    >
                      Create a farmer account
                    </Link>
                  ) : null}

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {busy ? 'Sending…' : 'Send OTP'}
                  </button>
                </form>
              ) : (
                <form onSubmit={verifyOtp} className="mt-6 space-y-4">
                  <label className="block">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      One-time code
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoFocus
                      maxLength={OTP_LENGTH}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, OTP_LENGTH))}
                      placeholder="••••••"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center font-mono text-lg font-bold tracking-[0.4em] text-slate-900 outline-none focus:border-brand-400 focus:ring-2 focus:ring-brand-100 placeholder:tracking-[0.4em] placeholder:text-slate-300"
                    />
                  </label>

                  <ErrorMessage message={error} />

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                    {busy ? 'Verifying…' : 'Verify & Login'}
                  </button>

                  <button
                    type="button"
                    onClick={changeNumber}
                    className="w-full text-center text-xs font-semibold text-brand-600 hover:text-brand-700"
                  >
                    Change number
                  </button>
                </form>
              )}

              {step === 'phone' && !needsSignup ? (
                <p className="mt-5 text-center text-xs text-slate-500">
                  New to Dharti?{' '}
                  <Link to="/signup" className="font-semibold text-brand-600 hover:text-brand-700">
                    Create a farmer account
                  </Link>
                </p>
              ) : null}
            </>
          )}
        </div>

        <Link
          to="/"
          className="mt-8 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-slate-500 transition-colors hover:text-brand-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </Link>
      </div>
    </div>
  )
}

function ErrorMessage({ message }) {
  if (!message) return null
  return (
    <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700 ring-1 ring-inset ring-red-200">
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      {message}
    </p>
  )
}

function BlockedRole({ role, onSignOut }) {
  const label = role ? role.charAt(0).toUpperCase() + role.slice(1) : 'This account'
  return (
    <div className="text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-amber-50 text-amber-600 ring-1 ring-amber-200">
        <ShieldAlert className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900">
        No web portal access
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        {label} accounts don’t have access to the owner &amp; dispatch web portal. Please use the
        Dharti mobile app or contact your manager.
      </p>
      <button
        type="button"
        onClick={onSignOut}
        className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        <LogOut className="h-4 w-4" />
        Sign out
      </button>
    </div>
  )
}
