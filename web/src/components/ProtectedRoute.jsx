import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { dashboardPathForRole, supabase } from '../lib/supabase'

function Checking() {
  return (
    <div className="grid min-h-screen place-items-center bg-slate-50">
      <div className="flex flex-col items-center gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-brand-600" />
        <p className="text-sm font-medium text-slate-500">Checking your access…</p>
      </div>
    </div>
  )
}

/**
 * Guards a route: requires an active Supabase session AND a `profiles.role`
 * contained in `allowedRoles`. Otherwise it redirects to the correct home
 * dashboard (or `/login` for unsupported roles / no session).
 */
export default function ProtectedRoute({ allowedRoles = [], children }) {
  const [state, setState] = useState({ status: 'loading' })

  useEffect(() => {
    let active = true

    async function check() {
      if (!supabase) {
        if (active) setState({ status: 'no-session' })
        return
      }

      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!session?.user) {
        if (active) setState({ status: 'no-session' })
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('id, name, phone, role')
        .eq('id', session.user.id)
        .single()

      if (active) setState({ status: 'ready', role: profile?.role ?? null })
    }

    check()
    return () => {
      active = false
    }
  }, [])

  if (state.status === 'loading') return <Checking />
  if (state.status === 'no-session') return <Navigate to="/login" replace />

  const role = String(state.role ?? '').toLowerCase()
  const allowed = allowedRoles.map((r) => String(r).toLowerCase())

  if (allowed.includes(role)) return children

  const home = dashboardPathForRole(role)
  return <Navigate to={home ?? '/login'} replace />
}
