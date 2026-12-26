/**
 * Farmer portal data access.
 *
 *  - READS  go straight to Supabase: the RLS policies let a logged-in farmer
 *           select only his own `farmer_fields`, `bookings`, `booking_changes`
 *           plus the shared `villages`, `machines`, `tools`, `app_settings`.
 *  - WRITES go through FastAPI's `/farmer/*` endpoints (api.js adds the Supabase
 *           Bearer token); RLS forbids browser writes.
 */
import { api } from './api'
import { supabase } from './supabase'

/**
 * Contact numbers for the "talk to us" buttons. There is no phone column in
 * `app_settings` (it only stores numbers), so these are config constants —
 * override per deployment with VITE_CONTROLLER_PHONE / VITE_AI_VOICE_NUMBER.
 */
export const CONTROLLER_PHONE = import.meta.env?.VITE_CONTROLLER_PHONE || '+919000000001'
export const AI_VOICE_NUMBER = import.meta.env?.VITE_AI_VOICE_NUMBER || '+919000000002'

export const MACHINE_SERVICES = ['rotavator', 'seed_drill', 'harvester', 'straw_reaper']

export const isMachineService = (service) => MACHINE_SERVICES.includes(service)

/**
 * The unit this service is billed in — what the farmer types alongside the
 * quantity. `billing_quantity` on a booking is in this unit. The tractor is
 * never billed on its own; only the service it pulls.
 */
export const BILLING_UNIT = {
  rotavator: 'hour',
  seed_drill: 'acre',
  harvester: 'acre',
  straw_reaper: 'acre',
}

export const billingUnit = (service) => BILLING_UNIT[service] ?? null

export const SERVICE_KEY = {
  rotavator: 'book.service.rotavator',
  seed_drill: 'book.service.seed_drill',
  harvester: 'book.service.harvester',
  straw_reaper: 'book.service.straw_reaper',
  small_tool: 'book.service.small_tool',
}

/** Booking status → theme tone used by the status pills. */
export function statusTone(status) {
  switch (status) {
    case 'confirmed':
      return 'available'
    case 'in_progress':
      return 'info'
    case 'awaiting_farmer':
      return 'pending'
    case 'draft':
      return 'pending'
    case 'done':
    case 'billed':
      return 'available'
    case 'cancelled':
      return 'repair'
    default:
      return 'neutral'
  }
}

/** The bucket a booking falls into for the tabbed list. */
export function bucketOf(status) {
  if (['confirmed', 'in_progress', 'awaiting_farmer'].includes(status)) return 'active'
  if (status === 'draft') return 'drafts'
  return 'history'
}

/** Return date/time a small-tool request asked for (stored in details JSONB). */
export function pickupDueAt(booking) {
  return booking?.details?.pickup_due_at ?? null
}

/** True when this booking is a controller edit the farmer must answer. */
export function needsFarmerAction(booking) {
  return booking?.status === 'awaiting_farmer'
}

/** Name of the machine/tool a booking points at (or null → fall back to service). */
export function resourceName(booking, machines = [], tools = []) {
  const machineId = booking?.details?.machine_id ?? booking?.machine_id
  if (machineId != null) {
    const machine = machines.find((m) => m.id === machineId)
    if (machine) return machine.name
  }
  const toolId = booking?.details?.tool_id
  if (toolId != null) {
    const tool = tools.find((x) => x.id === toolId)
    if (tool) return tool.name
  }
  return null
}

/** Latest controller-proposed change for a booking (or null). */
export function latestProposal(bookingId, changes = []) {
  return (
    changes.find((c) => c.booking_id === bookingId && c.kind === 'proposed') ?? null
  )
}

/** Client-side delivery estimate (mins) mirroring the server's travel rule. */
export function estimateEta(settings = {}, farmer, field, villages = []) {
  if (!field?.village_id || !farmer?.village_id) {
    return Number(settings.travel_same_cluster_mins ?? 30)
  }
  if (field.village_id === farmer.village_id) {
    return Number(settings.travel_same_village_mins ?? 15)
  }
  const home = villages.find((v) => v.id === farmer.village_id)
  const dest = villages.find((v) => v.id === field.village_id)
  if (home && dest && home.cluster === dest.cluster) {
    return Number(settings.travel_same_cluster_mins ?? 30)
  }
  return Number(settings.travel_other_cluster_mins ?? 60)
}

/* --------------------------------------------------------------------- reads */
async function currentUserId() {
  if (!supabase) return null
  const { data } = await supabase.auth.getSession()
  return data?.session?.user?.id ?? null
}

export async function fetchFarmer() {
  const userId = await currentUserId()
  if (!userId) return null
  const { data, error } = await supabase
    .from('farmers')
    .select('id, name, phone, village_id, preferred_lang, village:villages(id, name, cluster)')
    .eq('profile_id', userId)
    .maybeSingle()
  if (error) throw error
  return data
}

export async function fetchFields(farmerId) {
  const { data, error } = await supabase
    .from('farmer_fields')
    .select('id, farmer_id, label, village_id, area_acres, original_bigha, crop, map_lat, map_lng, created_at')
    .eq('farmer_id', farmerId)
    .order('id')
  if (error) throw error
  return data ?? []
}

export async function fetchBookings(farmerId) {
  const { data, error } = await supabase
    .from('bookings')
    .select('*')
    .eq('farmer_id', farmerId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchBookingChanges(bookingIds) {
  if (!bookingIds.length) return []
  const { data, error } = await supabase
    .from('booking_changes')
    .select('*')
    .in('booking_id', bookingIds)
    .order('created_at', { ascending: false })
  if (error) throw error
  return data ?? []
}

export async function fetchMachines() {
  const { data, error } = await supabase
    .from('machines')
    .select('id, name, type, has_engine, status')
    .order('name')
  if (error) throw error
  return data ?? []
}

export async function fetchTools() {
  const { data, error } = await supabase
    .from('tools')
    .select('id, name, kind, condition, status')
    .order('name')
  if (error) throw error
  return data ?? []
}

export async function fetchVillages() {
  const { data, error } = await supabase
    .from('villages')
    .select('id, name, cluster, bigha_to_acre')
    .order('name')
  if (error) throw error
  return data ?? []
}

export async function fetchSettings() {
  const { data, error } = await supabase.from('app_settings').select('key, value_num')
  if (error) throw error
  return Object.fromEntries((data ?? []).map((row) => [row.key, Number(row.value_num)]))
}

/* -------------------------------------------------------------------- writes */
export const farmerWrite = {
  updateProfile: (body) => api.patch('/farmer/profile', body),
  addField: (body) => api.post('/farmer/fields', body),
  updateField: (id, body) => api.patch(`/farmer/fields/${id}`, body),
  deleteField: (id) => api.delete(`/farmer/fields/${id}`),
  createBooking: (body) => api.post('/farmer/bookings', body),
  updateBooking: (id, body) => api.patch(`/farmer/bookings/${id}`, body),
  accept: (id) => api.post(`/farmer/bookings/${id}/accept`, {}),
  reject: (id, reason) => api.post(`/farmer/bookings/${id}/reject`, { reason }),
  cancel: (id) => api.post(`/farmer/bookings/${id}/cancel`, {}),
}
