import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useApi } from './api'

/**
 * Live data for the owner/staff consoles.
 *
 * Reads still go through FastAPI (SPEC §1a) — Supabase Realtime only tells us
 * *when* to refetch. `useLiveApi` layers three things over the plain `useApi`:
 *
 *   1. Realtime: one channel subscribed to `postgres_changes` on the watched
 *      tables; any change schedules a debounced refetch. Auth-aware (only
 *      subscribed with a session) and torn down on unmount / sign-out.
 *   2. Polling: an interval refetch as a fallback for when Realtime is off.
 *   3. Manual refresh: the `reload()` from `useApi` is returned for a button.
 */

/** Tables published on `supabase_realtime`, per server/sql/001_schema.sql. */
export const LIVE_TABLES = [
  'bookings',
  'booking_changes',
  'calls',
  'job_logs',
  'invoices',
  'payments',
  'machines',
  'breakdowns',
  'tools',
  'tool_rentals',
]

// Unique per-subscription channel suffix: supabase-js reuses a channel with the
// same topic, which would re-add callbacks to an already-subscribed channel.
let channelSeq = 0

export function useLiveApi(path, { tables = [], pollMs = 0, enabled = true } = {}) {
  const { data, loading, error, reload } = useApi(path)
  const [live, setLive] = useState(false)
  const reloadRef = useRef(reload)
  reloadRef.current = reload

  const tablesKey = tables.join(',')

  // Polling fallback — safe with or without Realtime; skipped when pollMs is 0.
  useEffect(() => {
    if (!enabled || !pollMs) return undefined
    const id = setInterval(() => reloadRef.current(), pollMs)
    return () => clearInterval(id)
  }, [enabled, pollMs])

  // Realtime subscription; recreated on auth changes and cleaned up on unmount.
  useEffect(() => {
    if (!enabled || !supabase || !tablesKey) return undefined
    let active = true
    let channel = null
    let timer = null
    let subscribedUserId = null

    const schedule = () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = null
        reloadRef.current()
      }, 250)
    }

    const teardown = () => {
      if (channel) {
        supabase.removeChannel(channel)
        channel = null
      }
    }

    function subscribe(session) {
      if (!active) return
      const userId = session?.user?.id ?? null
      if (!userId) {
        subscribedUserId = null
        setLive(false)
        teardown()
        return
      }
      // `getSession()` and `onAuthStateChange`'s INITIAL_SESSION both fire on mount;
      // guard so we never re-add callbacks to an already-subscribed channel.
      if (userId === subscribedUserId && channel) return
      subscribedUserId = userId
      teardown()
      channel = supabase.channel(`live:${path}:${++channelSeq}`)
      tablesKey.split(',').forEach((table) => {
        channel.on('postgres_changes', { event: '*', schema: 'public', table }, schedule)
      })
      channel.subscribe((status) => {
        if (active) setLive(status === 'SUBSCRIBED')
      })
    }

    supabase.auth.getSession().then(({ data: s }) => subscribe(s?.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setLive(false)
      subscribe(session)
    })

    return () => {
      active = false
      if (timer) clearTimeout(timer)
      sub?.subscription?.unsubscribe()
      teardown()
    }
  }, [enabled, path, tablesKey])

  return { data, loading, error, reload, live }
}
