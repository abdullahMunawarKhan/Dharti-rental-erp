import { Suspense } from 'react'
import { FileBarChart, LayoutDashboard, ReceiptIndianRupee, Wallet, Wrench } from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { PageLoader } from '../Loader'
import { DashboardShell } from './dashboard-ui'
import { useLang } from '../../lib/i18n'

/** Owner / Admin console — revenue, unit economics, fleet health and reports. */
const ADMIN_NAV = [
  { to: '/admin', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/financials', key: 'nav.financials', icon: ReceiptIndianRupee },
  { to: '/admin/billing', key: 'nav.billing', icon: Wallet },
  { to: '/admin/fleet-health', key: 'nav.fleetHealth', icon: Wrench },
  { to: '/admin/reports', key: 'nav.reports', icon: FileBarChart },
]

export default function AdminLayout() {
  const { t } = useLang()
  const nav = ADMIN_NAV.map((item) => ({ ...item, label: t(item.key) }))
  return (
    <DashboardShell nav={nav} role={t('console.owner')}>
      <Suspense fallback={<PageLoader />}>
        <Outlet />
      </Suspense>
    </DashboardShell>
  )
}
