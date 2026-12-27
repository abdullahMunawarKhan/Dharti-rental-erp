import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Crosshair, Loader2, Moon, Plus, Sun, X } from 'lucide-react'
import { formatDate } from '../lib/format'
import { getLiveTimestampMs } from '../lib/dateUtils'
import { statusTone } from '../lib/farmerApi'

/* ------------------------------------------------------------------ shells */
export function Modal({ open, onClose, title, children, footer }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-sm sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl sm:rounded-2xl dark:bg-slate-900 dark:ring-1 dark:ring-slate-700">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="thin-scrollbar overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="border-t border-slate-100 px-5 py-4 dark:border-slate-800">{footer}</div>
        ) : null}
      </div>
    </div>
  )
}

export function Card({ className = '', children }) {
  return (
    <div
      className={`rounded-2xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] dark:border-slate-800 dark:bg-slate-900 ${className}`}
    >
      {children}
    </div>
  )
}

/* ------------------------------------------------------------- global bits */
export function LangToggle({ lang, setLang }) {
  return (
    <div className="inline-flex rounded-full border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
      {[
        ['hi', 'हिं'],
        ['en', 'EN'],
      ].map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => setLang(value)}
          className={`rounded-full px-2.5 py-1 text-xs font-bold transition-colors ${
            lang === value ? 'bg-brand-600 text-white' : 'text-slate-600 dark:text-slate-300'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

export function ThemeToggle({ theme, setTheme }) {
  const Icon = theme === 'dark' ? Sun : Moon
  return (
    <button
      type="button"
      onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      aria-label="Toggle dark mode"
      className="grid h-9 w-9 place-items-center rounded-full border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}

const callTones = {
  brand: 'bg-brand-600 text-white hover:bg-brand-700',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700',
  ghost:
    'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
}

/** A phone button that opens the dialer (tel:). */
export function CallLink({ phone, tone = 'brand', className = '', children }) {
  return (
    <a
      href={`tel:${phone}`}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${callTones[tone]} ${className}`}
    >
      {children}
    </a>
  )
}

const pillTones = {
  available:
    'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30',
  pending:
    'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
  info: 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30',
  repair:
    'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30',
  neutral: 'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-700 dark:text-slate-300 dark:ring-slate-600',
}

export function StatusPill({ status, t }) {
  const tone = pillTones[statusTone(status)] ?? pillTones.neutral
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${tone}`}>
      {t(`status.${status}`)}
    </span>
  )
}

/* ------------------------------------------------------------------- forms */
export const inputCls =
  'w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-slate-900 outline-none placeholder:font-normal placeholder:text-slate-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-brand-500/20'

export function Field({ label, children }) {
  return (
    <label className="block">
      <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
        {label}
      </span>
      <div className="mt-1.5">{children}</div>
    </label>
  )
}

/* ------------------------------------------------------------- map picker */
export function MapPicker({ lat, lng, onChange, t }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const has = lat != null && lng != null
  const src = has ? `https://maps.google.com/maps?q=${lat},${lng}&z=15&output=embed` : null

  function locate() {
    if (!navigator.geolocation) {
      setError(t('field.errorLocation'))
      return
    }
    setBusy(true)
    setError('')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChange(Number(pos.coords.latitude.toFixed(6)), Number(pos.coords.longitude.toFixed(6)))
        setBusy(false)
      },
      () => {
        setError(t('field.errorLocation'))
        setBusy(false)
      },
      { enableHighAccuracy: true, timeout: 10000 },
    )
  }

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
        {src ? (
          <iframe title="map" src={src} className="h-40 w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        ) : (
          <div className="grid h-40 place-items-center bg-slate-50 px-4 text-center text-xs text-slate-400 dark:bg-slate-800 dark:text-slate-500">
            {t('field.locationHint')}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={locate}
        disabled={busy}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-100 disabled:opacity-60 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crosshair className="h-4 w-4" />}
        {busy ? t('field.locating') : t('field.useMyLocation')}
      </button>
      {has ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {t('field.coords', { lat, lng })}
        </p>
      ) : null}
      {error ? <p className="text-xs font-medium text-red-600">{error}</p> : null}
    </div>
  )
}

/* -------------------------------------------------------- address form I/O */
export function fieldToForm(field) {
  return {
    label: field?.label ?? '',
    village_id: field?.village_id ?? null,
    unit: 'acres',
    area: field ? String(Number(field.area_acres)) : '',
    crop: field?.crop ?? null,
    map_lat: field?.map_lat != null ? Number(field.map_lat) : null,
    map_lng: field?.map_lng != null ? Number(field.map_lng) : null,
  }
}

export function fieldFormToBody(form) {
  const area = Number(form.area)
  const body = {
    label: String(form.label ?? '').trim(),
    village_id: form.village_id ?? null,
    crop: form.crop || null,
  }
  if (area > 0) {
    if (form.unit === 'bigha') body.original_bigha = area
    else body.area_acres = area
  }
  if (form.map_lat != null && form.map_lng != null) {
    body.map_lat = form.map_lat
    body.map_lng = form.map_lng
  }
  return body
}

/** Best-effort reverse geocode of a pin → { village, label } for the address form, or null. */
async function detectVillage(lat, lng, villages) {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&lat=${lat}&lon=${lng}`,
      { headers: { Accept: 'application/json' } },
    )
    if (!res.ok) return null
    const data = await res.json()
    const address = data?.address ?? {}
    const places = [
      ...Object.values(address).map((part) => String(part).toLowerCase()),
      String(data?.display_name ?? '').toLowerCase(),
    ]
    const village = villages.find((v) => places.some((p) => p.includes(v.name.toLowerCase()))) ?? null
    // The most local place name makes the best default address label.
    const label =
      [address.village, address.hamlet, address.suburb, address.town, address.city_district, address.city, address.county].find(
        (part) => typeof part === 'string' && part.trim(),
      ) ??
      village?.name ??
      ''
    return { village, label: String(label).trim() }
  } catch {
    return null
  }
}

export function FieldForm({ value, onChange, villages, t }) {
  // Live ref so an async patch merges with the *latest* form, not a stale render's props.
  const latest = useRef(value)
  latest.current = value
  const set = (patch) => onChange({ ...latest.current, ...patch })
  // '' | 'detecting' | 'notFound' — feedback while the pin is being reverse-geocoded.
  const [villageState, setVillageState] = useState('')

  async function pinLocation(lat, lng) {
    set({ map_lat: lat, map_lng: lng })
    setVillageState('detecting')
    const found = await detectVillage(lat, lng, villages)
    setVillageState(found?.village ? '' : 'notFound')
    const patch = { map_lat: lat, map_lng: lng }
    if (found?.village) patch.village_id = found.village.id
    // Only auto-fill the label while the farmer hasn't typed one of their own.
    if (found?.label && !String(latest.current.label ?? '').trim()) patch.label = found.label
    set(patch)
  }

  return (
    <div className="space-y-4">
      <Field label={t('field.label')}>
        <input
          value={value.label}
          onChange={(e) => set({ label: e.target.value })}
          placeholder={t('field.labelPlaceholder')}
          className={inputCls}
        />
      </Field>

      <Field label={t('field.village')}>
        <select
          value={value.village_id ?? ''}
          onChange={(e) => set({ village_id: e.target.value ? Number(e.target.value) : null })}
          className={inputCls}
        >
          <option value="">{t('field.selectVillage')}</option>
          {villages.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
        {villageState === 'detecting' ? (
          <span className="mt-1 block text-xs text-slate-400">{t('field.detectingVillage')}</span>
        ) : null}
        {villageState === 'notFound' ? (
          <span className="mt-1 block text-xs text-amber-600 dark:text-amber-400">
            {t('field.villageNotFound')}
          </span>
        ) : null}
      </Field>

      <Field label={t('field.area')}>
        <div className="flex gap-2">
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.1"
            value={value.area}
            onChange={(e) => set({ area: e.target.value })}
            placeholder="0"
            className={inputCls}
          />
          <div className="inline-flex shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            {[
              ['acres', t('field.acres')],
              ['bigha', t('field.bigha')],
            ].map(([unit, label]) => (
              <button
                key={unit}
                type="button"
                onClick={() => set({ unit })}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  value.unit === unit
                    ? 'bg-brand-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </Field>

      <Field label={t('field.location')}>
        <MapPicker
          lat={value.map_lat}
          lng={value.map_lng}
          onChange={pinLocation}
          t={t}
        />
      </Field>
    </div>
  )
}

/* ---------------------------------------------------------- address picker */
export function AddressPicker({ fields, value, onChange, onAddNew, villages, t }) {
  const villageName = (id) => villages.find((v) => v.id === id)?.name ?? '—'
  return (
    <div className="space-y-2">
      {fields.map((field) => {
        const active = value === field.id
        return (
          <button
            key={field.id}
            type="button"
            onClick={() => onChange(field.id)}
            className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors ${
              active
                ? 'border-brand-500 bg-brand-50 dark:border-brand-500 dark:bg-brand-500/10'
                : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900'
            }`}
          >
            <span
              className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border ${
                active ? 'border-brand-600' : 'border-slate-300 dark:border-slate-600'
              }`}
            >
              {active ? <span className="h-2 w-2 rounded-full bg-brand-600" /> : null}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900 dark:text-slate-100">
                {field.label}
              </span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">
                {villageName(field.village_id)} · {t('field.acresValue', { value: Number(field.area_acres) })}
                {field.crop ? ` · ${t(`field.crop.${field.crop}`)}` : ''}
              </span>
            </span>
          </button>
        )
      })}
      <button
        type="button"
        onClick={onAddNew}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-brand-300 p-3 text-sm font-semibold text-brand-700 transition-colors hover:bg-brand-50 dark:border-brand-500/40 dark:text-brand-300 dark:hover:bg-brand-500/10"
      >
        <Plus className="h-4 w-4" />
        {t('field.add')}
      </button>
    </div>
  )
}

/* -------------------------------------------------------- proposal compare */
const CHANGE_LABELS = {
  preferred_date: 'book.summaryDate',
  scheduled_start: 'book.summaryDate',
  scheduled_end: 'book.summaryReturn',
  dispatch_at: 'book.summaryDelivery',
  machine_id: 'book.summaryResource',
  implement_id: 'book.summaryResource',
  operator_id: 'book.summaryResource',
  notes: 'book.summaryAddress',
}

function displayChange(key, value, machineName) {
  if (value == null || value === '') return '—'
  if (key === 'machine_id' || key === 'implement_id') return machineName?.(value) ?? `#${value}`
  if (key === 'operator_id') return `#${value}`
  if (key === 'notes') return String(value)
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return formatDate(date, { withTime: key !== 'preferred_date' })
}

/** Side-by-side "old request vs new proposal" comparison. */
export function ProposalCompare({ change, machineName, t }) {
  const oldValues = change?.old ?? {}
  const newValues = change?.new ?? {}
  const keys = [...new Set([...Object.keys(oldValues), ...Object.keys(newValues)])].filter(
    (k) => CHANGE_LABELS[k],
  )
  const rows = keys.length ? keys : Object.keys(newValues)
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
      <div className="grid grid-cols-2 bg-slate-50 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        <div className="px-3 py-2">{t('bookings.oldRequest')}</div>
        <div className="border-l border-slate-200 px-3 py-2 dark:border-slate-700">
          {t('bookings.newProposal')}
        </div>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((key) => (
          <div key={key} className="grid grid-cols-2 text-sm">
            <div className="px-3 py-2 text-slate-500 dark:text-slate-400">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {t(CHANGE_LABELS[key])}
              </span>
              {displayChange(key, oldValues[key], machineName)}
            </div>
            <div className="border-l border-slate-200 px-3 py-2 font-semibold text-slate-900 dark:border-slate-700 dark:text-slate-100">
              <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-400 dark:text-slate-500">
                {t(CHANGE_LABELS[key])}
              </span>
              {displayChange(key, newValues[key], machineName)}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- proposal review */
/** Controller proposal comparison + accept/reject actions (used inside a Modal). */
export function ProposalReview({ change, machineName, t, onAccept, onReject, busy }) {
  return (
    <div className="space-y-4">
      <ProposalCompare change={change} machineName={machineName} t={t} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onAccept}
          disabled={busy}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-emerald-700 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {t('bookings.accept')}
        </button>
        <button
          type="button"
          onClick={onReject}
          disabled={busy}
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-bold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-60 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          {t('bookings.reject')}
        </button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ misc */
export function EmptyState({ icon: Icon, title, hint }) {
  return (
    <div className="grid place-items-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center dark:border-slate-700 dark:bg-slate-900/40">
      {Icon ? <Icon className="mb-2 h-6 w-6 text-slate-300 dark:text-slate-600" /> : null}
      <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{title}</p>
      {hint ? <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">{hint}</p> : null}
    </div>
  )
}
/* ------------------------------------------------------------------ toast */
/** Tiny self-dismissing confirmation toast. */
export function useToast() {
  const [message, setMessage] = useState('')
  const timer = useRef(null)
  const show = useCallback((text) => {
    setMessage(text)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 3200)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  const node = message ? (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-4 sm:bottom-10">
      <div className="pointer-events-auto inline-flex items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-lg">
        <CheckCircle2 className="h-4 w-4" />
        {message}
      </div>
    </div>
  ) : null
  return { show, node }
}

/* -------------------------------------------------------------- countdown */
/**
 * Live "arriving in N min" countdown. `base` is the ISO instant the ETA clock
 * starts from (dispatch time if known, else request time); `mins` the estimate.
 */
export function useCountdown(base, mins) {
  const target = base && mins != null ? new Date(base).getTime() + Number(mins) * 60000 : null
  const [remaining, setRemaining] = useState(() =>
    target ? Math.max(0, Math.round((target - getLiveTimestampMs()) / 60000)) : null,
  )
  useEffect(() => {
    if (!target) {
      setRemaining(null)
      return undefined
    }
    const tick = () => setRemaining(Math.max(0, Math.round((target - getLiveTimestampMs()) / 60000)))
    tick()
    const id = setInterval(tick, 30000)
    return () => clearInterval(id)
  }, [target])
  return remaining
}
