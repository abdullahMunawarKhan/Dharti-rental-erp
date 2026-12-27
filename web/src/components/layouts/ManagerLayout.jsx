import { Suspense } from 'react'
import {
  // ClipboardList, // Job Logs module disabled for now
  LayoutDashboard,
  PhoneIncoming,
  Send,
  SprayCan,
  Tractor,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { PageLoader } from '../Loader'
import { DashboardShell } from './dashboard-ui'
import { useLang } from '../../lib/i18n'

/** Dispatch Manager / Staff console — live allocation, farmers and operators. */
const MANAGER_NAV = [
  { to: '/manager', key: 'nav.dispatchBoard', icon: LayoutDashboard, end: true },
  { to: '/manager/bookings', key: 'nav.bookings', icon: PhoneIncoming },
  { to: '/manager/farmers', key: 'nav.farmers', icon: Users },
  { to: '/manager/operators', key: 'nav.operators', icon: UserRound },
  { to: '/manager/resources', key: 'nav.resources', icon: Tractor },
  { to: '/manager/tools', key: 'nav.smallTools', icon: SprayCan },
  // Job Logs module disabled for now — re-enable when we revisit it.
  // { to: '/manager/job-logs', key: 'nav.jobLogs', icon: ClipboardList },
  { to: '/manager/billing', key: 'nav.billing', icon: Wallet },
  { to: '/manager/outbox', key: 'nav.outbox', icon: Send },
]

export default function ManagerLayout() {
  const { t } = useLang()
  const nav = MANAGER_NAV.map((item) => ({ ...item, label: t(item.key) }))
  return (
    <DashboardShell nav={nav} role={t('console.dispatch')}>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </DashboardShell>
  )
}
