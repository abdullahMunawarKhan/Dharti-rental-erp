import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Sprout } from 'lucide-react'
import { farmerWrite } from '../../lib/farmerApi'
import { useFarmer } from '../FarmerProvider'
import { Card, FieldForm, fieldFormToBody, fieldToForm } from '../components'

/**
 * First-run screen: shown when the farmer has no saved address yet. Adds the
 * first field (with optional GPS pin) then drops the farmer on the home page.
 */
export default function Onboarding() {
  const { t, villages, reload } = useFarmer()
  const navigate = useNavigate()
  const [form, setForm] = useState(() => fieldToForm(null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    if (!form.label.trim()) {
      setError(t('field.labelRequired'))
      return
    }
    setBusy(true)
    setError('')
    try {
      await farmerWrite.addField(fieldFormToBody(form))
      await reload()
      sessionStorage.removeItem('farmer_onboard_done')
      navigate('/farmer', { replace: true })
    } catch (e) {
      setError(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-5 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100 dark:bg-brand-500/10 dark:ring-brand-500/20">
          <Sprout className="h-7 w-7" />
        </span>
        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          {t('onboard.title')}
        </h1>
        <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500 dark:text-slate-400">
          {t('onboard.subtitle')}
        </p>
      </div>

      <Card className="p-5">
        <FieldForm value={form} onChange={setForm} villages={villages} t={t} />
        {error ? (
          <p className="mt-3 text-sm font-semibold text-red-600">{error}</p>
        ) : null}
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-3 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {busy ? t('common.saving') : t('onboard.save')}
        </button>
        <button
          type="button"
          onClick={() => {
            sessionStorage.setItem('farmer_onboard_done', '1')
            navigate('/farmer', { replace: true })
          }}
          className="mt-2 inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
        >
          {t('onboard.skip')}
        </button>
      </Card>
    </div>
  )
}
