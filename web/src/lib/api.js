import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * Thin fetch wrapper around the Dharti backend.
 *
 *  - Base URL comes from VITE_API_URL (default http://localhost:8000).
 *  - Every call carries the Supabase session token as `Authorization: Bearer …`
 *    so the FastAPI `require(...)` guard can check `profiles.role`.
 *  - If the backend is unreachable (or not yet built), it transparently falls
 *    back to a seeded in-memory mock so every dashboard route is demoable.
 *
 * All monetary figures in the mock data are INTEGER PAISE (₹1,000 = 100000).
 */

export const API_BASE_URL =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
  'http://localhost:8000'

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** Bearer header for the current Supabase session (empty when not signed in). */
async function authHeader() {
  if (!supabase) return {}
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

const mockDb = {
  /* ------------------------------------------------------------------ Admin */
  '/admin/dashboard': {
    owner: { name: 'Abdullah Khan', role: 'Owner / Admin', villages: 40, farmers: 1200 },
    todayCounts: { available: 8, inProgress: 7, underRepair: 2, bookings: 14, missedCalls: 6, recovered: 5 },
    revenue: { today: 4200000, week: 21800000, month: 87400000 },
    netProfit: { today: 1180000, month: 22600000, margin: 26 },
    netProfitPerMachine: [
      { id: 'TR-01', name: 'Tractor #1', type: 'Tractor + Rotavator', hours: 96, revenue: 14200000, diesel: 3100000, repairs: 620000, spares: 240000, net: 10240000 },
      { id: 'TR-02', name: 'Tractor #2', type: 'Tractor + Rotavator', hours: 104, revenue: 16100000, diesel: 3450000, repairs: 410000, spares: 180000, net: 12060000 },
      { id: 'SD-01', name: 'Seed Drill #1', type: 'Seed Drill', hours: 78, revenue: 11800000, diesel: 2260000, repairs: 300000, spares: 120000, net: 9120000 },
      { id: 'CH-01', name: 'Combine Harvester #1', type: 'Combine Harvester', hours: 142, revenue: 24800000, diesel: 6200000, repairs: 1450000, spares: 780000, net: 16370000 },
      { id: 'SR-01', name: 'Straw Reaper #1', type: 'Straw Reaper', hours: 54, revenue: 6400000, diesel: 1620000, repairs: 220000, spares: 90000, net: 4470000 },
    ],
    khataDues: [
      { village: 'Sanwer', farmers: 42, amount: 1850000, ageDays: 24 },
      { village: 'Betma', farmers: 28, amount: 1220000, ageDays: 16 },
      { village: 'Manpur', farmers: 19, amount: 740000, ageDays: 9 },
      { village: 'Depalpur', farmers: 11, amount: 410000, ageDays: 5 },
    ],
    emis: [
      { id: 'EMI-1', name: 'Tractor Loan — Mahindra 575 DI', amount: 650000, dueAt: '2026-01-05', status: 'due' },
      { id: 'EMI-2', name: 'Harvester Loan — Kartar 4000', amount: 1420000, dueAt: '2025-12-28', status: 'paid' },
      { id: 'EMI-3', name: 'Rotavator Loan — Shaktiman', amount: 380000, dueAt: '2026-01-10', status: 'due' },
    ],
    subsidy: {
      machine: 'Combine Harvester #1',
      scheme: 'State Farm Mechanisation Scheme',
      total: 190000000,
      sanctioned: 76000000,
      percent: 40,
      stages: [
        { name: 'Applied', done: true },
        { name: 'Verified', done: true },
        { name: 'Credited', done: false },
      ],
    },
  },

  '/admin/financials': {
    summary: { invoiced: 87400000, collected: 71200000, outstanding: 16200000, payroll: 9640000 },
    invoices: [
      { id: 'INV-2412-018', farmer: 'Ramesh Patil', village: 'Sanwer', service: 'Tractor + Rotavator', basis: '4 hrs', amount: 400000, mode: 'UPI', status: 'paid', date: '2026-12-24' },
      { id: 'INV-2412-017', farmer: 'Sunita Bai', village: 'Betma', service: 'Seed Drill', basis: '3 acres', amount: 270000, mode: 'Khata', status: 'unpaid', date: '2026-12-24' },
      { id: 'INV-2412-016', farmer: 'Kailash Yadav', village: 'Manpur', service: 'Combine Harvester', basis: '2 acres', amount: 400000, mode: 'Cash', status: 'paid', date: '2026-12-23' },
      { id: 'INV-2412-015', farmer: 'Govind Singh', village: 'Depalpur', service: 'Small Tools', basis: '1 day', amount: 30000, mode: 'Cash', status: 'partial', date: '2026-12-22' },
      { id: 'INV-2412-014', farmer: 'Anil Verma', village: 'Sanwer', service: 'Tractor + Rotavator', basis: '6 hrs', amount: 600000, mode: 'Khata', status: 'unpaid', date: '2026-12-21' },
    ],
    modes: [
      { mode: 'UPI', count: 86, amount: 38200000 },
      { mode: 'Cash', count: 54, amount: 19400000 },
      { mode: 'Khata', count: 41, amount: 29600000 },
    ],
    payroll: [
      { id: 'OP-01', name: 'Ramesh Yadav', role: 'Operator', shift: 'Day', jobs: 18, rate: 45000, overtime: 60000, net: 870000, status: 'paid' },
      { id: 'OP-02', name: 'Suresh Patel', role: 'Operator', shift: 'Day', jobs: 16, rate: 45000, overtime: 30000, net: 750000, status: 'paid' },
      { id: 'OP-03', name: 'Mahesh Kumar', role: 'Operator', shift: 'Night', jobs: 14, rate: 50000, overtime: 45000, net: 745000, status: 'due' },
    ],
  },

  '/admin/fleet-health': {
    breakdowns: [
      { id: 'BR-01', machine: 'Combine Harvester #1', issue: 'Snapped belt', reportedBy: 'Operator — Suresh', at: '2026-12-26T07:42:00', priority: 'high', status: 'breakdown', queuedFarmers: 3 },
      { id: 'BR-02', machine: 'Tractor #3', issue: 'Hydraulic leak', reportedBy: 'Operator — Mahesh', at: '2026-12-25T16:10:00', priority: 'medium', status: 'under_repair', queuedFarmers: 1 },
      { id: 'BR-03', machine: 'Straw Reaper #1', issue: 'Blade chipping', reportedBy: 'Operator — Anil', at: '2026-12-24T09:05:00', priority: 'low', status: 'resolved', queuedFarmers: 0 },
    ],
    serviceDue: [
      { id: 'SD-01', machine: 'Harvester #1', dueAt: 420, current: 500, overdueHrs: 80, status: 'overdue' },
      { id: 'SD-02', machine: 'Tractor #2', dueAt: 250, current: 236, overdueHrs: 0, status: 'due' },
      { id: 'SD-03', machine: 'Seed Drill #1', dueAt: 300, current: 268, overdueHrs: 0, status: 'ok' },
    ],
    spares: [
      { id: 'SP-01', part: 'Belt — Combine Harvester', stock: 0, minStock: 4, status: 'reorder' },
      { id: 'SP-02', part: 'Rotavator Blades', stock: 6, minStock: 12, status: 'reorder' },
      { id: 'SP-03', part: 'Hydraulic Oil (20L)', stock: 9, minStock: 5, status: 'ok' },
      { id: 'SP-04', part: 'Air Filter — Tractor', stock: 14, minStock: 8, status: 'ok' },
    ],
    dieselAnomalies: [
      { id: 'DA-01', machine: 'Tractor #3', expectedL: 42, actualL: 61, variance: '+45%', at: '2026-12-23', status: 'pending' },
      { id: 'DA-02', machine: 'Harvester #1', expectedL: 88, actualL: 96, variance: '+9%', at: '2026-12-21', status: 'ok' },
    ],
    reassign: { from: 'Combine Harvester #1', to: 'Combine Harvester #2', queuedFarmers: 3 },
  },

  '/admin/reports': {
    generatedAt: '2026-12-26T09:00:00',
    daily: { revenue: 4200000, jobs: 14, diesel: 610000, breakdowns: 2, uptime: 92, utilisation: 71 },
    weekly: [
      { day: 'Mon', revenue: 3800000 },
      { day: 'Tue', revenue: 5200000 },
      { day: 'Wed', revenue: 4600000 },
      { day: 'Thu', revenue: 6100000 },
      { day: 'Fri', revenue: 4400000 },
      { day: 'Sat', revenue: 7200000 },
      { day: 'Sun', revenue: 5100000 },
    ],
    seasonal: [
      { season: 'Monsoon (Soybean)', share: 58, revenue: 48600000 },
      { season: 'Winter (Wheat)', share: 42, revenue: 35200000 },
    ],
    villageShare: [
      { village: 'Sanwer', share: 34 },
      { village: 'Betma', share: 26 },
      { village: 'Manpur', share: 22 },
      { village: 'Depalpur', share: 18 },
    ],
    highlights: [
      'Combine Harvester #2 crossed 96 engine hrs this week — highest utilisation.',
      'Seed Drill demand up 18% after the 100 mm rain advisory in Sanwer cluster.',
      'Small Tools deposits recovered 100% with 0 damage deductions this month.',
    ],
  },

  /* ---------------------------------------------------------------- Manager */
  '/manager/dispatch': {
    kpis: { available: 8, onJob: 7, underRepair: 2, unassigned: 3 },
    machines: [
      { id: 'TR-01', name: 'Tractor #1', type: 'Tractor + Rotavator', operator: 'Ramesh Yadav', village: 'Sanwer', window: '7:00 AM – 11:00 AM', status: 'in_progress' },
      { id: 'TR-02', name: 'Tractor #2', type: 'Tractor + Rotavator', operator: 'Suresh Patel', village: 'Village X', window: '7:00 AM – 11:00 AM', status: 'in_progress' },
      { id: 'SD-01', name: 'Seed Drill #1', type: 'Seed Drill', operator: 'Mahesh Kumar', village: 'Village X', window: '11:30 AM – 2:00 PM', status: 'scheduled' },
      { id: 'CH-01', name: 'Combine Harvester #1', type: 'Combine Harvester', operator: 'Suresh Patel', village: 'Betma', window: '11:20 AM – 3:00 PM', status: 'under_repair' },
      { id: 'CH-02', name: 'Combine Harvester #2', type: 'Combine Harvester', operator: '—', village: '—', window: 'Unassigned', status: 'available' },
      { id: 'SR-01', name: 'Straw Reaper #1', type: 'Straw Reaper', operator: 'Anil Verma', village: 'Manpur', window: '2:00 PM – 5:00 PM', status: 'scheduled' },
    ],
    locks: [
      { id: 'LK-01', machine: 'Seed Drill #1', conflict: 'Village Betma · 6:30 AM request', heldBy: 'Tractor #2 batch (Village X)', status: 'pending' },
      { id: 'LK-02', machine: 'Combine Harvester #2', conflict: 'Depalpur · 8:00 AM request', heldBy: 'Reassign queue from Harvester #1', status: 'pending' },
    ],
  },

  '/manager/bookings': {
    inbound: [
      { id: 'C-01', name: 'Ramesh Patil', phone: '+91 98765 43210', village: 'Sanwer', at: '2026-12-26T07:42:00', need: 'Tractor + Rotavator', channel: 'Call', status: 'pending' },
      { id: 'C-02', name: 'Sunita Bai', phone: '+91 98765 11223', village: 'Betma', at: '2026-12-26T08:15:00', need: 'Seed Drill', channel: 'Call', status: 'scheduled' },
    ],
    voiceNotes: [
      { id: 'V-01', name: 'Kailash Yadav', duration: '0:42', at: '2026-12-26T08:03:00', transcript: 'Combine Harvester for 2 acres in Manpur, tomorrow morning please.', status: 'pending' },
      { id: 'V-02', name: 'Anil Verma', duration: '0:18', at: '2026-12-25T17:50:00', transcript: 'Need small tools — battery sprayer for one day.', status: 'resolved' },
    ],
    missed: [
      { id: 'M-01', name: 'Kailash Yadav', village: 'Manpur', tries: 3, at: '2026-12-26T09:03:00', status: 'pending' },
      { id: 'M-02', name: 'Govind Singh', village: 'Depalpur', tries: 1, at: '2026-12-26T09:20:00', status: 'pending' },
      { id: 'M-03', name: 'Ramesh Patil', village: 'Sanwer', tries: 2, at: '2026-12-26T07:42:00', status: 'resolved' },
    ],
    smartBatch: {
      machineA: 'Tractor #2',
      machineB: 'Seed Drill #1',
      village: 'Village X',
      finishAt: '11:00 AM',
      saveKm: 12,
      saveDieselL: 9,
      saveCost: 240000,
      farmer: 'Ramesh Patil',
    },
  },

  '/manager/farmers': {
    total: 1200,
    villages: 40,
    list: [
      {
        id: 'F-01', name: 'Ramesh Patil', phone: '+91 98765 43210', village: 'Sanwer', joined: '2024-06-12', status: 'active', dues: 240000,
        fields: [
          { khasra: 'Khasra 112/2', bigha: 7.5, acres: 4.5, crop: 'Soybean' },
          { khasra: 'Khasra 118/1', bigha: 3.3, acres: 2.0, crop: 'Wheat' },
        ],
      },
      {
        id: 'F-02', name: 'Sunita Bai', phone: '+91 98765 11223', village: 'Betma', joined: '2025-01-04', status: 'active', dues: 90000,
        fields: [{ khasra: 'Khasra 88/1', bigha: 3.3, acres: 2.0, crop: 'Wheat' }],
      },
      {
        id: 'F-03', name: 'Kailash Yadav', phone: '+91 98765 55411', village: 'Manpur', joined: '2023-11-20', status: 'pending', dues: 0,
        fields: [
          { khasra: 'Khasra 45/3', bigha: 10.8, acres: 6.5, crop: 'Soybean' },
          { khasra: 'Khasra 45/4', bigha: 5.0, acres: 3.0, crop: 'Wheat' },
        ],
      },
      {
        id: 'F-04', name: 'Govind Singh', phone: '+91 98765 77890', village: 'Depalpur', joined: '2024-09-15', status: 'active', dues: 410000,
        fields: [{ khasra: 'Khasra 09/2', bigha: 6.7, acres: 4.0, crop: 'Soybean' }],
      },
    ],
  },

  '/manager/tools': {
    dailyRate: 30000,
    depositPerUnit: 100000,
    lateFeePerDay: 15000,
    items: [
      { id: 'ST-SP-01', name: 'Battery Sprayer — 16L', category: 'Sprayer', status: 'available', holder: null, dueAt: null },
      { id: 'ST-SP-02', name: 'Battery Sprayer — 12L', category: 'Sprayer', status: 'pending', holder: 'Anil Verma', dueAt: '2026-12-26' },
      { id: 'ST-PU-01', name: 'Water Pump — 1.5 HP', category: 'Pump', status: 'available', holder: null, dueAt: null },
      { id: 'ST-PU-02', name: 'Water Pump — 2 HP', category: 'Pump', status: 'available', holder: null, dueAt: null },
    ],
    checkouts: [
      { id: 'CO-01', tool: 'Battery Sprayer — 12L', farmer: 'Anil Verma', village: 'Sanwer', out: '2026-12-24', due: '2026-12-26', deposit: 100000, lateDays: 0, damage: 0, status: 'pending' },
      { id: 'CO-02', tool: 'Battery Sprayer — 16L', farmer: 'Govind Singh', village: 'Depalpur', out: '2026-12-20', due: '2026-12-22', deposit: 100000, lateDays: 2, damage: 20000, status: 'overdue' },
      { id: 'CO-03', tool: 'Water Pump — 1.5 HP', farmer: 'Sunita Bai', village: 'Betma', out: '2026-12-18', due: '2026-12-20', deposit: 100000, lateDays: 0, damage: 0, status: 'completed' },
    ],
  },

  '/manager/job-logs': {
    jobs: [
      {
        id: 'J-01', machine: 'Combine Harvester #1', operator: 'Suresh Patel', farmer: 'Ramesh Patil', village: 'Sanwer', field: 'Khasra 112/2',
        startHrs: 1240.0, endHrs: 1246.5, areaAcres: 4.5, dieselL: 38, startedAt: '2026-12-26T07:00:00', endedAt: '2026-12-26T10:30:00',
        photo: true, signOff: true, status: 'completed',
      },
      {
        id: 'J-02', machine: 'Tractor #2', operator: 'Ramesh Yadav', farmer: 'Kailash Yadav', village: 'Manpur', field: 'Khasra 45/3',
        startHrs: 862.0, endHrs: null, areaAcres: 6.5, dieselL: 44, startedAt: '2026-12-26T11:20:00', endedAt: null,
        photo: false, signOff: false, status: 'in_progress',
      },
      {
        id: 'J-03', machine: 'Seed Drill #1', operator: 'Mahesh Kumar', farmer: 'Sunita Bai', village: 'Betma', field: 'Khasra 88/1',
        startHrs: 410.5, endHrs: 413.0, areaAcres: 2.0, dieselL: 14, startedAt: '2026-12-25T06:30:00', endedAt: '2026-12-25T09:00:00',
        photo: true, signOff: false, status: 'pending',
      },
    ],
    breakdowns: [
      { id: 'BR-01', machine: 'Combine Harvester #1', issue: 'Snapped belt', at: '2026-12-26T07:42:00', status: 'breakdown' },
    ],
  },

  '/manager/outbox': {
    stats: { queued: 4, sent: 128, failed: 2 },
    messages: [
      { id: 'MSG-01', to: 'Ramesh Patil', phone: '+91 98765 43210', channel: 'WhatsApp', template: 'Booking Confirmed', body: 'नमस्ते रमेश जी, आपकी ट्रैक्टर + रोटावेटर बुकिंग कल सुबह 7:00 बजे कन्फर्म है।', at: '2026-12-26T07:50:00', status: 'sent' },
      { id: 'MSG-02', to: 'Kailash Yadav', phone: '+91 98765 55411', channel: 'SMS', template: 'Smart Batch Suggestion', body: 'नमस्ते, कल शाम का स्लॉट लेने पर 12 किमी की आवाजाही और डीज़ल बचेगा। कृपया कन्फर्म करें।', at: '2026-12-26T08:05:00', status: 'queued' },
      { id: 'MSG-03', to: 'Sunita Bai', phone: '+91 98765 11223', channel: 'WhatsApp', template: 'Machine Reassigned', body: 'आपकी सेवा अब हार्वेस्टर #2 से होगी। कृपया सुबह 7 बजे तैयार रहें।', at: '2026-12-26T08:20:00', status: 'queued' },
      { id: 'MSG-04', to: 'Govind Singh', phone: '+91 98765 77890', channel: 'SMS', template: 'Deposit Reminder', body: 'स्मॉल टूल्स जमा राशि ₹1,000 आपके खाते में वापस कर दी गई है।', at: '2026-12-25T18:40:00', status: 'sent' },
      { id: 'MSG-05', to: 'Anil Verma', phone: '+91 98765 33221', channel: 'WhatsApp', template: 'Late Fee Notice', body: 'बैटरी स्प्रेयर देर से लौटाने पर ₹300 विलंब शुल्क लगेगा।', at: '2026-12-25T18:45:00', status: 'failed' },
    ],
  },
}

function resolveMock(path) {
  const clean = (path.split('?')[0].replace(/\/+$/, '')) || '/'
  return mockDb[clean]
}

/** Core request helper with transparent mock fallback for non-admin routes. */
export async function request(path, { method = 'GET', body, headers, signal } = {}) {
  const url = `${API_BASE_URL}${path}`
  const isAdminRoute = path === '/admin' || path.startsWith('/admin/') || path.startsWith('/admin?')
  const allowMock = !isAdminRoute || import.meta.env?.VITE_USE_ADMIN_MOCK === 'true'
  // A FormData body (file upload) must keep the browser's multipart boundary,
  // so we leave Content-Type unset and never JSON-stringify it.
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData
  try {
    const res = await fetch(url, {
      method,
      signal,
      headers: {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(await authHeader()),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    })
    if (!res.ok) {
      const detail = await res.json().catch(() => null)
      const error = new Error(detail?.detail || `Request failed with ${res.status}`)
      error.status = res.status
      throw error
    }
    if (res.status === 204) return null
    return await res.json()
  } catch (error) {
    const mock = resolveMock(path)
    if (allowMock && mock !== undefined && method === 'GET') {
      await delay(120)
      return mock
    }
    if (allowMock && mock !== undefined && method !== 'GET') {
      await delay(120)
      return { ok: true, path, method, body }
    }
    throw error
  }
}

export const api = {
  get: (path, options) => request(path, { ...options, method: 'GET' }),
  post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => request(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => request(path, { ...options, method: 'DELETE' }),
}

/** Convenience hook: fetch a path once and expose { data, loading, error, reload }. */
export function useApi(path) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [nonce, setNonce] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    request(path)
      .then((result) => {
        if (!active) return
        setData(result)
        setError(null)
      })
      .catch((err) => {
        if (active) setError(err)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [path, nonce])

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  return { data, loading, error, reload }
}
