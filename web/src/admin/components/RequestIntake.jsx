import { useRef, useState } from 'react'
import { Loader2, Plus, RefreshCw, ScanLine, Upload } from 'lucide-react'
import { api } from '../../lib/api'
import { useLiveApi } from '../../lib/realtime'
import { useLang } from '../../lib/i18n'
import { formatDate } from '../../lib/format'
import { Toggle } from '../../components/ui'
import { Button, EmptyState, Panel, StatusPill } from '../../components/layouts/dashboard-ui'

const SERVICES = [
  { value: 'rotavator', key: 'svc.rotavator' },
  { value: 'seed_drill', key: 'svc.seed_drill' },
  { value: 'harvester', key: 'svc.harvester' },
  { value: 'straw_reaper', key: 'svc.straw_reaper' },
  { value: 'small_tool', key: 'svc.small_tool' },
]

const MODES = [
  { value: 'manual', key: 'intake.mode.manual' },
  { value: 'upload', key: 'intake.mode.upload' },
  { value: 'scan', key: 'intake.mode.scan' },
]

const SERVICE_KEYS = Object.fromEntries(SERVICES.map((s) => [s.value, s.key]))
const serviceKey = (value) => SERVICE_KEYS[value] ?? value

/**
 * Live request intake for the owner console. All three channels (manual entry,
 * an uploaded photo/voice note, a scanned slip) POST through FastAPI and appear
 * in the queue below — and in the dashboard KPIs — without a page refresh.
 */
export default function RequestIntake({ onCreated }) {
  const { t } = useLang()
  const { data: requests, reload, live } = useLiveApi('/requests?limit=8', {
    tables: ['bookings'],
    pollMs: 30000,
  })

  const [mode, setMode] = useState('manual')
  const [service, setService] = useState('rotavator')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const fileRef = useRef(null)

  const needsFile = mode === 'upload' || mode === 'scan'
  const rows = Array.isArray(requests) ? requests : []

  async function submit(event) {
    event.preventDefault()
    if (needsFile && !file) {
      setFeedback({ ok: false, text: t('intake.needFile') })
      return
    }
    if (!phone.replace(/\D/g, '')) {
      setFeedback({ ok: false, text: t('intake.needPhone') })
      return
    }
    setBusy(true)
    setFeedback(null)
    try {
      const digits = phone.replace(/\D/g, '')
      if (needsFile) {
        const form = new FormData()
        form.append('file', file)
        form.append('service', service)
        form.append('phone', digits)
        if (name.trim()) form.append('name', name.trim())
        if (date) form.append('preferred_date', date)
        if (notes.trim()) form.append('notes', notes.trim())
        await api.post(mode === 'scan' ? '/requests/scan' : '/requests/upload', form)
      } else {
        await api.post('/requests', {
          service,
          phone: digits,
          name: name.trim() || undefined,
          preferred_date: date || undefined,
          notes: notes.trim() || undefined,
        })
      }
      setFeedback({ ok: true, text: t('intake.ok') })
      setNotes('')
      setName('')
      setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      reload()
      onCreated?.()
    } catch (err) {
      setFeedback({ ok: false, text: err?.message || t('intake.fail') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Panel
      title={t('intake.title')}
      subtitle={t('intake.subtitle')}
      action={
        <div className="flex items-center gap-2">
          <StatusPill status={live ? 'available' : 'info'} label={live ? t('common.live') : t('common.polling')} live={live} />
          <Button variant="ghost" size="sm" onClick={reload} aria-label={t('intake.refreshAria')}>
            <RefreshCw className="h-3.5 w-3.5" /> {t('common.refresh')}
          </Button>
        </div>
      }
    >
      <form onSubmit={submit} className="space-y-3">
        <Toggle
          options={MODES.map((m) => ({ value: m.value, label: t(m.key) }))}
          value={mode}
          onChange={setMode}
          size="sm"
          full
        />

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('intake.service')}>
            <select
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none"
            >
              {SERVICES.map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.key)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('intake.preferredDate')}>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none"
            />
          </Field>
          <Field label={t('intake.farmerPhone')}>
            <input
              type="tel"
              inputMode="numeric"
              placeholder={t('intake.phonePlaceholder')}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-700 focus:border-brand-400 focus:outline-none"
            />
          </Field>
          <Field label={t('intake.farmerName')}>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('intake.optional')}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none"
            />
          </Field>
        </div>

        {needsFile ? (
          <Field label={mode === 'scan' ? t('intake.scanFile') : t('intake.attach')}>
            <input
              ref={fileRef}
              type="file"
              accept={mode === 'scan' ? 'image/*,application/pdf' : 'image/*,audio/*,application/pdf'}
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-brand-700 hover:file:bg-brand-100"
            />
          </Field>
        ) : null}

        <Field label={t('intake.notes')}>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={t('intake.notesPlaceholder')}
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 focus:border-brand-400 focus:outline-none"
          />
        </Field>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" size="md" disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : mode === 'scan' ? <ScanLine className="h-4 w-4" /> : mode === 'upload' ? <Upload className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {mode === 'manual' ? t('intake.add') : mode === 'upload' ? t('intake.upload') : t('intake.scan')}
          </Button>
          {feedback ? (
            <span className={`text-xs font-semibold ${feedback.ok ? 'text-emerald-700' : 'text-red-600'}`}>
              {feedback.text}
            </span>
          ) : null}
        </div>
      </form>

      <div className="mt-5 border-t border-slate-100 pt-4">
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
          {t('intake.latest')}
        </p>
        {rows.length === 0 ? (
          <EmptyState title={t('intake.empty')} hint={t('intake.emptyHint')} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {r.farmer_name || t('intake.unnamed')}
                    <span className="ml-2 font-mono text-xs font-normal text-slate-400">{r.farmer_phone}</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {t(serviceKey(r.service))} · {r.intake} · {formatDate(r.createdAt, { withTime: true })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {r.photoPath ? <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">{t('intake.file')}</span> : null}
                  <StatusPill status={r.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  )
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-500">
        {label}
      </span>
      {children}
    </label>
  )
}
