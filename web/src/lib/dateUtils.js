/**
 * Live India Standard Time (IST / Asia/Kolkata) helpers for the farmer portal.
 *
 * The booking flow must never trust a hardcoded or device-local date — every
 * "today" / "now" below is computed from the user's clock but *rendered and
 * compared in IST*, so a phone set to another timezone still books correctly.
 */
const IST_TIMEZONE = 'Asia/Kolkata'
/** IST is a fixed UTC+05:30 offset — "true" instants are built with this suffix. */
const IST_OFFSET = '+05:30'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** IST wall-clock components of a Date (defaults to the current instant). */
function istParts(date = new Date()) {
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
export function toISTInputValue(date = new Date()) {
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
  return !Number.isNaN(when.getTime()) && when.getTime() < Date.now()
}

/** Human "26 Dec, 7:35 PM IST" for the live reference indicator. */
export function formatISTClock(date = new Date()) {
  const p = istParts(date)
  let hour = Number(hour24(p.hour))
  const suffix = hour >= 12 ? 'PM' : 'AM'
  hour = hour % 12 || 12
  return `${Number(p.day)} ${MONTHS[Number(p.month) - 1]}, ${hour}:${p.minute} ${suffix} IST`
}
