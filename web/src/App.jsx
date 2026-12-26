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
import { LangProvider } from './lib/i18n'

function App() {
  return (
    <LangProvider>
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
    </LangProvider>
  )
}

export default App
