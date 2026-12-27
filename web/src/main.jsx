import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { initISTTimeSync } from './lib/dateUtils'

// Sync live IST (GMT+05:30) from the server immediately so booking restrictions
// ignore any local OS date/time change.
initISTTimeSync()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
