import { createClient } from '@supabase/supabase-js'

/**
 * Public Supabase client, configured from Vite env vars:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
 *
 * When the env vars are absent the client is `null` (and
 * `isSupabaseConfigured` is false) so the marketing landing page still
 * renders without a Supabase project wired up.
 */
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null

/** Map a `profiles.role` to its home dashboard, or `null` when unsupported. */
export function dashboardPathForRole(role) {
  switch (String(role ?? '').toLowerCase()) {
    case 'owner':
    case 'admin':
      return '/admin'
    case 'staff':
    case 'manager':
      return '/manager'
    case 'farmer':
      return '/farmer'
    default:
      return null
  }
}

/** Normalize an Indian mobile input to E.164 (`+91XXXXXXXXXX`), or null. */
export function toE164(input) {
  let digits = String(input ?? '').replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2)
  digits = digits.replace(/^0+/, '')
  return digits.length === 10 ? `+91${digits}` : null
}
