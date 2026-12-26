import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Leaf,
  Loader2,
  LogOut,
  Smartphone,
  User,
} from 'lucide-react'
import { isSupabaseConfigured, supabase, toE164 } from '../lib/supabase'

const OTP_LENGTH = 6

/**
 * Self-service registration. Users may ONLY ever become `farmer` accounts —
 * there is no role selector. Owner / staff access is granted server-side by
 * an administrator and can never be chosen here.
 */
export default function Signup() {
  const [step, setStep] = useState('details') // 'details' | 'otp' | 'done'
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('') // 10 digits as typed
  const [otp, setOtp] = useState('')
  const [e164, setE164] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendOtp(e) {
    e.preventDefault()
    setError('')

    if (!name.trim()) {
      setError('Enter your full name.')
      return
    }
    const normalized = toE164(phone)
    if (!normalized) {
      setError('Enter a valid 10-digit mobile number.')
      return
    }
    if (!supabase) {
      setError('Sign-up is not configured on this deployment.')
      return
    }

    setBusy(true)
    const { error: err } = await supabase.auth.signInWithOtp({ phone: normalized })
    setBusy(false)

    if (err) {
      setError(err.message || 'Could not send the OTP. Please try again.')
      return
    }
    setE164(normalized)
    setStep('otp')
  }

  async function verifyAndCreate(e) {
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

    const userId = data.user.id
    const cleanName = name.trim()

    // Role is hardcoded — never user-selectable.
    const { error: profileError } = await supabase
      .from('profiles')
      .insert({ id: userId, name: cleanName, phone: e164, role: 'farmer' })

    if (profileError) {
      setBusy(false)
      setError(profileError.message || 'Could not create your profile. Please contact support.')
      return
    }

    const { error: farmerError } = await supabase.from('farmers').insert({
      name: cleanName,
      phone: e164,
      profile_id: userId,
      preferred_lang: 'hi',
    })

    setBusy(false)
    if (farmerError) {
      setError(farmerError.message || 'Could not complete your registration. Please contact support.')
      return
    }

    setStep('done')
  }

  function changeNumber() {
    setStep('details')
    setOtp('')
    setError('')
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    setName('')
    setPhone('')
    setOtp('')
    setE164('')
    setError('')
    setStep('details')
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
              Farmer Registration
            </span>
          </span>
        </Link>

        <div className="my-auto w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-7">
          {step === 'done' ? (
            <CreatedConfirmation onSignOut={signOut} />
          ) : (
            <>
              <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
                {step === 'details' ? 'Create your account' : 'Verify OTP'}
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                {step === 'details'
                  ? 'Register as a farmer to book machinery. Enter your name and mobile number.'
                  : `We sent a ${OTP_LENGTH}-digit code to ${e164}.`}
              </p>

              {!isSupabaseConfigured ? (
                <p className="mt-4 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Supabase is not configured. Set VITE_SUPABASE_URL and
                  VITE_SUPABASE_ANON_KEY in web/.env.
                </p>
              ) : null}

              {step === 'details' ? (
                <form onSubmit={sendOtp} className="mt-6 space-y-4">
                  <label className="block">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Full name
                    </span>
                    <div className="mt-1.5 flex items-center rounded-xl border border-slate-200 bg-slate-50 px-3 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-100">
                      <User className="h-4 w-4 text-slate-400" />
                      <input
                        type="text"
                        autoFocus
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Ramesh Patidar"
                        className="w-full bg-transparent px-2.5 py-2.5 text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                      />
                    </div>
                  </label>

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
                        maxLength={10}
                        value={phone}
                        onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        placeholder="98765 43210"
                        className="w-full bg-transparent px-2.5 py-2.5 text-sm font-semibold tracking-wide text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400"
                      />
                    </div>
                  </label>

                  <ErrorMessage message={error} />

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
                <form onSubmit={verifyAndCreate} className="mt-6 space-y-4">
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
                    {busy ? 'Creating account…' : 'Verify & Create Account'}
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

              {step === 'details' ? (
                <p className="mt-5 text-center text-xs text-slate-500">
                  Already registered?{' '}
                  <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">
                    Sign in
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

function CreatedConfirmation({ onSignOut }) {
  return (
    <div className="text-center">
      <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
        <CheckCircle2 className="h-6 w-6" />
      </span>
      <h1 className="mt-4 text-lg font-extrabold tracking-tight text-slate-900">Account created!</h1>
      <p className="mt-2 text-sm text-slate-500">
        Your account is registered as a <strong className="font-semibold text-slate-700">Farmer</strong>.
        Admin/Staff access must be granted by the system administrator.
      </p>
      <div className="mt-6 space-y-2">
        <button
          type="button"
          onClick={onSignOut}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
        <Link
          to="/"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
        >
          Back to Home
        </Link>
      </div>
    </div>
  )
}
