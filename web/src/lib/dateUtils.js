import { API_BASE_URL } from './api'

/**
 * Live India Standard Time (IST / GMT+05:30 / Asia/Kolkata) helpers.
 *
 * Syncs authoritative UTC time from the backend (`GET /time`, backed by
 * PostgreSQL's NTP-synced `NOW()`), then advances it with the monotonic
 * `performance.now()` clock. Changing the device/OS date or time never shifts
 * booking "today", "now", `min` constraints, or past-date validation.
 */
const IST_TIMEZONE = 'Asia/Kolkata'
/** IST is a fixed UTC+05:30 offset — "true" instants are built with this suffix. */
const IST_OFFSET = '+05:30'
const RESYNC_INTERVAL_MS = 5 * 60 * 1000
const MIN_RESYNC_GAP_MS = 60 * 1000

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

let anchor = null // { serverEpochMs, perfNow, source }
let inFlight = null
let bootStarted = false
const listeners = new Set()

function notifyListeners() {
  for (const listener of listeners) {
    try {
      listener(getLiveNow())
    } catch {
      // Ignore individual subscriber errors so all other clocks stay updated.
    }
  }
}

/** True once the monotonic clock has synced to authoritative server IST time. */
export function isISTTimeSynced() {
  return anchor !== null
}

/** Current live UTC epoch milliseconds, immune to OS wall-clock jumps once synced. */
export function getLiveTimestampMs() {
  if (anchor !== null) {
    return anchor.serverEpochMs + (performance.now() - anchor.perfNow)
  }
  return Date.now()
}

/** Current live instant as a Date (synced to server GMT+05:30 source). */
export function getLiveNow() {
  return new Date(getLiveTimestampMs())
}

/** Subscribe to live IST sync updates; returns an unsubscribe function. */
export function subscribeISTTime(listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Fetch live IST anchor from backend `/time` (falls back to HTTP Date header if needed). */
export async function syncISTTime({ force = false } = {}) {
  if (typeof fetch === 'undefined') return anchor
  if (!force && anchor !== null && performance.now() - anchor.perfNow < MIN_RESYNC_GAP_MS) {
    return anchor
  }
  if (inFlight) return inFlight

  inFlight = (async () => {
    const startedAt = performance.now()
    try {
      const res = await fetch(`${API_BASE_URL}/time`, { cache: 'no-store' })
      if (!res.ok) return anchor
      const finishedAt = performance.now()
      const midpoint = startedAt + (finishedAt - startedAt) / 2
      let serverEpochMs = null
      let source = 'server'

      const payload = await res.json().catch(() => null)
      if (payload && Number.isFinite(Number(payload.epoch_ms))) {
        serverEpochMs = Number(payload.epoch_ms)
        source = payload.source || 'server'
      } else {
        const dateHeader = res.headers.get('Date')
        const parsed = dateHeader ? Date.parse(dateHeader) : NaN
        if (!Number.isNaN(parsed)) {
          serverEpochMs = parsed
          source = 'http-date'
        }
      }

      if (serverEpochMs !== null) {
        anchor = { serverEpochMs, perfNow: midpoint, source }
        notifyListeners()
      }
      return anchor
    } catch {
      return anchor
    } finally {
      inFlight = null
    }
  })()

  return inFlight
}

/** Kick off background sync + periodic / tab-focus re-sync once per app load. */
export function initISTTimeSync() {
  if (bootStarted || typeof window === 'undefined') return
  bootStarted = true
  syncISTTime({ force: true })
  window.setInterval(() => syncISTTime({ force: true }), RESYNC_INTERVAL_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') syncISTTime()
  })
}

/** IST wall-clock components of a Date (defaults to live synced IST now). */
function istParts(date = getLiveNow()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date)
  const out = {}
  for (const part of parts) out[part.type] = part.value
  return out
}

const hour24 = (value) => (value === '24' ? '00' : value)

/** Current live IST date & time as a Date whose local fields mirror IST. */
export function getNowIST() {
  const p = istParts()
  return new Date(`${p.year}-${p.month}-${p.day}T${hour24(p.hour)}:${p.minute}:${p.second}`)
}

/** Today's live date in IST as "YYYY-MM-DD" (avoids UTC off-by-one bugs). */
export function getTodayISODate() {
  const p = istParts()
  return `${p.year}-${p.month}-${p.day}`
}

/** Current live time in IST as "HH:mm". */
export function getCurrentTimeHHMM() {
  const p = istParts()
  return `${hour24(p.hour)}:${p.minute}`
}

/** "YYYY-MM-DDTHH:mm" IST wall clock for a `<input type="datetime-local">`. */
export function toISTInputValue(date = getLiveNow()) {
  const p = istParts(date)
  return `${p.year}-${p.month}-${p.day}T${hour24(p.hour)}:${p.minute}`
}

/** Parse an IST wall-clock date (+ optional "HH:mm") into a real instant. */
export function istDateTime(dateStr, timeStr) {
  if (!dateStr) return null
  const time = /^\d{2}:\d{2}$/.test(timeStr ?? '') ? timeStr : '00:00'
  return new Date(`${dateStr}T${time}:00${IST_OFFSET}`)
}

/** True when an IST input value (or moment) is already in the past. */
export function isPast(value) {
  if (!value) return false
  const when = value instanceof Date ? value : new Date(value)
  return !Number.isNaN(when.getTime()) && when.getTime() < getLiveTimestampMs()
}

/** Human "26 Dec, 7:35 PM IST" for the live reference indicator. */
export function formatISTClock(date = getLiveNow()) {
  const p = istParts(date)
  let hour = Number(hour24(p.hour))
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]}, ${hour}:${p.minute} ${suffix} IST`
}
