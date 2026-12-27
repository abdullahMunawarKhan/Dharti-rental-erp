import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Advisory from './components/Advisory'
import Analytics from './components/Analytics'
import BeforeAfter from './components/BeforeAfter'
import ControllerDashboard from './components/ControllerDashboard'
import FarmerApp from './components/FarmerApp'
import FleetHealth from './components/FleetHealth'
import Footer from './components/Footer'
import Hero from './components/Hero'
import { FullScreenLoader } from './components/Loader'
import Modules from './components/Modules'
import Navbar from './components/Navbar'
import Services from './components/Services'
import ProtectedRoute from './components/ProtectedRoute'
import { LangProvider } from './lib/i18n'

// Route-level code splitting: each role console and auth screen loads on demand
// so visitors on `/` or `/farmer` never download admin/manager bundles.
const Login = lazy(() => import('./pages/Login'))
const Signup = lazy(() => import('./pages/Signup'))
const AdminLayout = lazy(() => import('./components/layouts/AdminLayout'))
const ManagerLayout = lazy(() => import('./components/layouts/ManagerLayout'))
const FarmerProvider = lazy(() => import('./farmer/FarmerProvider'))
const FarmerLayout = lazy(() => import('./farmer/FarmerLayout'))
const FarmerHome = lazy(() => import('./farmer/pages/Home'))
const FarmerOnboarding = lazy(() => import('./farmer/pages/Onboarding'))
const FarmerBook = lazy(() => import('./farmer/pages/Book'))
const FarmerBookings = lazy(() => import('./farmer/pages/Bookings'))
const FarmerSettings = lazy(() => import('./farmer/pages/Settings'))
const AdminDashboard = lazy(() => import('./admin/pages/AdminDashboard'))
const Financials = lazy(() => import('./admin/pages/Financials'))
const AdminFleetHealth = lazy(() => import('./admin/pages/FleetHealth'))
const Reports = lazy(() => import('./admin/pages/Reports'))
const DispatchBoard = lazy(() => import('./manager/pages/DispatchBoard'))
const Bookings = lazy(() => import('./manager/pages/Bookings'))
const Farmers = lazy(() => import('./manager/pages/Farmers'))
const Operators = lazy(() => import('./manager/pages/Operators'))
const Resources = lazy(() => import('./manager/pages/Resources'))
const SmallTools = lazy(() => import('./manager/pages/SmallTools'))
// Job Logs module disabled for now — re-enable when we revisit it.
// const JobLogs = lazy(() => import('./manager/pages/JobLogs'))
const OutboxAlerts = lazy(() => import('./manager/pages/OutboxAlerts'))
const Billing = lazy(() => import('./pages/Billing'))

/** Marketing landing page — unchanged, composed from the existing sections. */
function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <Navbar />
      <main>
        <Hero />
        <BeforeAfter />
        <Services />
        <Modules />
        <FarmerApp />
        <ControllerDashboard />
        <FleetHealth />
        <Advisory />
        <Analytics />
      </main>
      <Footer />
    </div>
  )
}

function App() {
  return (
    <LangProvider>
      <BrowserRouter>
        <Suspense fallback={<FullScreenLoader />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />

          {/* Owner / Admin console */}
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['owner', 'admin']}>
                <AdminLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<AdminDashboard />} />
            <Route path="financials" element={<Financials />} />
            <Route path="billing" element={<Billing />} />
            <Route path="fleet-health" element={<AdminFleetHealth />} />
            <Route path="reports" element={<Reports />} />
          </Route>

          {/* Dispatch Manager / Staff console */}
          <Route
            path="/manager"
            element={
              <ProtectedRoute allowedRoles={['staff', 'manager', 'owner', 'admin']}>
                <ManagerLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DispatchBoard />} />
            <Route path="bookings" element={<Bookings />} />
            <Route path="farmers" element={<Farmers />} />
            <Route path="operators" element={<Operators />} />
            <Route path="resources" element={<Resources />} />
            <Route path="tools" element={<SmallTools />} />
            {/* Job Logs module disabled for now — re-enable when we revisit it. */}
            {/* <Route path="job-logs" element={<JobLogs />} /> */}
            <Route path="billing" element={<Billing />} />
            <Route path="outbox" element={<OutboxAlerts />} />
          </Route>

          {/* Farmer portal */}
          <Route
            path="/farmer"
            element={
              <ProtectedRoute allowedRoles={['farmer']}>
                <FarmerProvider />
              </ProtectedRoute>
            }
          >
            <Route path="onboarding" element={<FarmerOnboarding />} />
            <Route element={<FarmerLayout />}>
              <Route index element={<FarmerHome />} />
              <Route path="book" element={<FarmerBook />} />
              <Route path="bookings" element={<FarmerBookings />} />
              <Route path="settings" element={<FarmerSettings />} />
            </Route>
          </Route>

          <Route path="*" element={<LandingPage />} />
        </Routes>
        </Suspense>
      </BrowserRouter>
    </LangProvider>
  )
}

export default App
