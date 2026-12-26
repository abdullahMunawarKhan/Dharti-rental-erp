import { BrowserRouter, Route, Routes } from 'react-router-dom'
import Advisory from './components/Advisory'
import Analytics from './components/Analytics'
import BeforeAfter from './components/BeforeAfter'
import ControllerDashboard from './components/ControllerDashboard'
import FarmerApp from './components/FarmerApp'
import FleetHealth from './components/FleetHealth'
import Footer from './components/Footer'
import Hero from './components/Hero'
import Modules from './components/Modules'
import Navbar from './components/Navbar'
import Services from './components/Services'
import ProtectedRoute from './components/ProtectedRoute'
import Login from './pages/Login'
import Signup from './pages/Signup'
import AdminLayout from './components/layouts/AdminLayout'
import ManagerLayout from './components/layouts/ManagerLayout'
import FarmerProvider from './farmer/FarmerProvider'
import FarmerLayout from './farmer/FarmerLayout'
import FarmerHome from './farmer/pages/Home'
import FarmerOnboarding from './farmer/pages/Onboarding'
import FarmerBook from './farmer/pages/Book'
import FarmerBookings from './farmer/pages/Bookings'
import FarmerSettings from './farmer/pages/Settings'
import AdminDashboard from './admin/pages/AdminDashboard'
import Financials from './admin/pages/Financials'
import AdminFleetHealth from './admin/pages/FleetHealth'
import Reports from './admin/pages/Reports'
import DispatchBoard from './manager/pages/DispatchBoard'
import Bookings from './manager/pages/Bookings'
import Farmers from './manager/pages/Farmers'
import Operators from './manager/pages/Operators'
import Resources from './manager/pages/Resources'
import SmallTools from './manager/pages/SmallTools'
// Job Logs module disabled for now — re-enable when we revisit it.
// import JobLogs from './manager/pages/JobLogs'
import OutboxAlerts from './manager/pages/OutboxAlerts'
import Billing from './pages/Billing'
import { LangProvider } from './lib/i18n'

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
      </BrowserRouter>
    </LangProvider>
  )
}

export default App
