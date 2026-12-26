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
import { useLang } from '../../lib/i18n'

/** Dispatch Manager / Staff console — live allocation, farmers and operators. */
const MANAGER_NAV = [
  { to: '/manager', key: 'nav.dispatchBoard', icon: LayoutDashboard, end: true },
  { to: '/manager/bookings', key: 'nav.bookings', icon: PhoneIncoming },
  { to: '/manager/farmers', key: 'nav.farmers', icon: Users },
  { to: '/manager/tools', key: 'nav.smallTools', icon: SprayCan },
  { to: '/manager/job-logs', key: 'nav.jobLogs', icon: ClipboardList },
  { to: '/manager/outbox', key: 'nav.outbox', icon: Send },
]

export default function ManagerLayout() {
  const { t } = useLang()
  const nav = MANAGER_NAV.map((item) => ({ ...item, label: t(item.key) }))
  return (
    <DashboardShell nav={nav} role={t('console.dispatch')}>
      <Outlet />
    </DashboardShell>
  )
}
