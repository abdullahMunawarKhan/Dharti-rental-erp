import {
  ClipboardList,
  LayoutDashboard,
  PhoneIncoming,
  Send,
  SprayCan,
  Users,
} from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { DashboardShell } from './dashboard-ui'

/** Dispatch Manager / Staff console — live allocation, farmers and operators. */
const MANAGER_NAV = [
  { to: '/manager', label: 'Dispatch Board', icon: LayoutDashboard, end: true },
  { to: '/manager/bookings', label: 'Bookings', icon: PhoneIncoming },
  { to: '/manager/farmers', label: 'Farmers', icon: Users },
  { to: '/manager/tools', label: 'Small Tools', icon: SprayCan },
  { to: '/manager/job-logs', label: 'Job Logs', icon: ClipboardList },
  { to: '/manager/outbox', label: 'Outbox & Alerts', icon: Send },
]

export default function ManagerLayout() {
  return (
    <DashboardShell nav={MANAGER_NAV} role="Dispatch Console">
      <Outlet />
    </DashboardShell>
  )
}
