/**
 * Shared formatting helpers.
 *
 * Money is stored across the app as INTEGER PAISE:
 *   ₹1,000  ===  100000 paise
 * So `paiseToRupees(100000)` → "₹1,000".
 */

const BIGHa_TO_ACRES = 0.6 // local Indore-region approximation, 1 bigha ≈ 0.6 acre

function groupIndian(value, decimals = 0) {
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number.isFinite(value) ? value : 0)
}

/** Convert integer paise to a formatted rupee string. */
export function paiseToRupees(paise, { symbol = true, decimals = 0 } = {}) {
  const rupees = Number(paise ?? 0) / 100
  const text = groupIndian(rupees, decimals)
  return symbol ? `₹${text}` : text
}

/** Convert a rupee amount (may be fractional) into integer paise. */
export function rupeesToPaise(rupees) {
  return Math.round(Number(rupees ?? 0) * 100)
}

/** Convert bigha into acres, rounded to 2 decimals. */
export function bighaToAcres(bigha, factor = BIGHa_TO_ACRES) {
  return Math.round(Number(bigha ?? 0) * factor * 100) / 100
}

/** Format an ISO date / Date into e.g. "12 Nov 2026" (optionally with time). */
export function formatDate(value, { withTime = false } = {}) {
  if (value === null || value === undefined || value === '') return '—'
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)

  const datePart = date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
  if (!withTime) return datePart

  const timePart = date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
  return `${datePart}, ${timePart}`
}

const STATUS_MAP = {
  available: { label: 'Available', tone: 'available' },
  active: { label: 'Active', tone: 'available' },
  paid: { label: 'Paid', tone: 'available' },
  completed: { label: 'Completed', tone: 'available' },
  sent: { label: 'Sent', tone: 'available' },
  resolved: { label: 'Resolved', tone: 'available' },
  ok: { label: 'OK', tone: 'available' },
  in_progress: { label: 'In Progress', tone: 'info' },
  'in progress': { label: 'In Progress', tone: 'info' },
  scheduled: { label: 'Scheduled', tone: 'info' },
  assigned: { label: 'Assigned', tone: 'info' },
  rented: { label: 'Rented', tone: 'info' },
  info: { label: 'Info', tone: 'info' },
  pending: { label: 'Pending', tone: 'pending' },
  on_leave: { label: 'On Leave', tone: 'pending' },
  'on leave': { label: 'On Leave', tone: 'pending' },
  on_duty: { label: 'On Duty', tone: 'info' },
  'on duty': { label: 'On Duty', tone: 'info' },
  allocated: { label: 'Allocated', tone: 'info' },
  queued: { label: 'Queued', tone: 'pending' },
  draft: { label: 'Draft', tone: 'pending' },
  due: { label: 'Due', tone: 'pending' },
  partial: { label: 'Partial', tone: 'pending' },
  reorder: { label: 'Reorder', tone: 'pending' },
  under_repair: { label: 'Under Repair', tone: 'repair' },
  'under repair': { label: 'Under Repair', tone: 'repair' },
  breakdown: { label: 'Breakdown', tone: 'repair' },
  overdue: { label: 'Overdue', tone: 'repair' },
  unpaid: { label: 'Unpaid', tone: 'repair' },
  failed: { label: 'Failed', tone: 'repair' },
  late: { label: 'Late', tone: 'repair' },
  damaged: { label: 'Damaged', tone: 'repair' },
}

/** Resolve a raw status string into a badge descriptor: { label, tone }. */
export function statusBadge(status) {
  const key = String(status ?? '').toLowerCase().trim()
  if (STATUS_MAP[key]) return { ...STATUS_MAP[key] }
  return { label: status ? String(status) : '—', tone: 'neutral' }
}
