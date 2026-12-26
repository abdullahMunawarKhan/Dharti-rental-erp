import { FileBarChart, LayoutDashboard, ReceiptIndianRupee, Wallet, Wrench } from 'lucide-react'
import { Outlet } from 'react-router-dom'
import { DashboardShell } from './dashboard-ui'

/** Owner / Admin console — revenue, unit economics, fleet health and reports. */
const ADMIN_NAV = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/financials', label: 'Financials', icon: ReceiptIndianRupee },
  { to: '/admin/billing', label: 'Billing & Payment', icon: Wallet },
  { to: '/admin/fleet-health', label: 'Fleet Health', icon: Wrench },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart },
]

export default function AdminLayout() {
  return (
    <DashboardShell nav={ADMIN_NAV} role="Owner Console">
      <Outlet />
    </DashboardShell>
  )
}
