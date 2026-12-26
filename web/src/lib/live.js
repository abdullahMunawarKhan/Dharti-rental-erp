import { useEffect, useRef } from 'react'
import { supabase } from './supabase'

/**
 * Call `reload` whenever a row in `table` changes (Supabase Realtime), so a phone booking shows up
 * without a refresh. Row-level security decides which changes this user receives. Also reloads when the
 * tab becomes visible again, because browsers pause sockets in background tabs.
 */
export function useLiveReload(table, reload) {
  const latest = useRef(reload)
  useEffect(() => {
    latest.current = reload
  }, [reload])

  useEffect(() => {
    let timer
    // One save can touch several rows: reload once, shortly after the last change.
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => latest.current(), 300)
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)

    const channel = supabase
      ?.channel(`live-${table}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, refresh)
      .subscribe()

    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      if (channel) supabase.removeChannel(channel)
    }
  }, [table])
}
