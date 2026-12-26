import { useState } from 'react'
import { Loader2, LogOut, MapPin, Moon, Pencil, Plus, Sun, Trash2, User } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { farmerWrite } from '../../lib/farmerApi'
import { useFarmer } from '../FarmerProvider'
import {
  Card,
  EmptyState,
  FieldForm,
  fieldFormToBody,
  fieldToForm,
  inputCls,
  LangToggle,
  Modal,
  useToast,
} from '../components'

export default function Settings() {
  const { t, farmer, fields, villages, lang, setLang, theme, setTheme, reload } = useFarmer()
  const { show, node } = useToast()

  const [name, setName] = useState(farmer?.name ?? '')
  const [savingName, setSavingName] = useState(false)
  const [editor, setEditor] = useState(null) // { fieldId | null, form }
  const [busy, setBusy] = useState(false)

  async function saveName() {
    if (!name.trim()) {
      show(t('settings.nameRequired'))
      return
    }
    setSavingName(true)
    try {
      await farmerWrite.updateProfile({ name: name.trim() })
      await reload()
      show(t('settings.savedToast'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setSavingName(false)
    }
  }

  function openAdd() {
    setEditor({ fieldId: null, form: fieldToForm(null) })
  }

  function openEdit(field) {
    setEditor({ fieldId: field.id, form: fieldToForm(field) })
  }

  async function saveAddress() {
    if (!editor.form.label.trim()) {
      show(t('field.labelRequired'))
      return
    }
    setBusy(true)
    try {
      const body = fieldFormToBody(editor.form)
      if (editor.fieldId) await farmerWrite.updateField(editor.fieldId, body)
      else await farmerWrite.addField(body)
      await reload()
      setEditor(null)
      show(t('settings.savedToast'))
    } catch (e) {
      show(e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  async function removeAddress(field) {
    if (!window.confirm(t('field.deleteConfirm'))) return
    setBusy(true)
    try {
      await farmerWrite.deleteField(field.id)
      await reload()
      show(t('settings.savedToast'))
    } catch (e) {
      show(e.status === 409 ? t('field.busyDelete') : e.message || t('error.generic'))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    if (supabase) await supabase.auth.signOut()
    window.location.assign('/login')
  }

  const villageName = (id) => villages.find((v) => v.id === id)?.name ?? '—'

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
        {t('settings.title')}
      </h1>

      {/* Profile */}
      <Card className="p-5">
        <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <User className="h-4 w-4 text-brand-600" />
          {t('settings.profile')}
        </h2>
        <div className="mt-4 space-y-4">
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('settings.name')}
            </span>
            <input value={name} onChange={(e) => setName(e.target.value)} className={`mt-1.5 ${inputCls}`} />
          </label>
          <label className="block">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('settings.phone')}
            </span>
            <input value={farmer?.phone ?? ''} readOnly disabled className={`mt-1.5 ${inputCls} opacity-70`} />
            <span className="mt-1 block text-xs text-slate-400">{t('settings.phoneReadonly')}</span>
          </label>
          <div>
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              {t('settings.language')}
            </span>
            <div className="mt-1.5">
              <LangToggle lang={lang} setLang={setLang} />
            </div>
            <span className="mt-1 block text-xs text-slate-400">{t('settings.languageHint')}</span>
          </div>
          <button
            type="button"
            onClick={saveName}
            disabled={savingName}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-brand-700 disabled:opacity-60"
          >
            {savingName ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {savingName ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </Card>

      {/* Addresses */}
      <Card className="p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <MapPin className="h-4 w-4 text-brand-600" />
              {t('settings.addresses')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t('field.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-bold text-brand-700 hover:bg-brand-100 dark:border-brand-500/30 dark:bg-brand-500/10 dark:text-brand-300"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('field.add')}
          </button>
        </div>

        <div className="mt-4 space-y-2">
          {fields.length === 0 ? (
            <EmptyState icon={MapPin} title={t('field.noAddresses')} hint={t('field.noAddressesHint')} />
          ) : (
            fields.map((field) => (
              <div
                key={field.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                    {field.label}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {villageName(field.village_id)} · {t('field.acresValue', { value: Number(field.area_acres) })}
                    {field.crop ? ` · ${t(`field.crop.${field.crop}`)}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    onClick={() => openEdit(field)}
                    aria-label={t('common.edit')}
                    className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeAddress(field)}
                    aria-label={t('common.delete')}
                    className="grid h-8 w-8 place-items-center rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>

      {/* Appearance */}
      <Card className="p-5">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">{t('settings.appearance')}</h2>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{t('settings.appearanceHint')}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {[
            ['light', t('settings.theme.light'), Sun],
            ['dark', t('settings.theme.dark'), Moon],
          ].map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                theme === value
                  ? 'border-brand-500 bg-brand-50 text-brand-700 dark:border-brand-500 dark:bg-brand-500/10 dark:text-brand-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>
      </Card>

      {/* Logout */}
      <button
        type="button"
        onClick={signOut}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 py-3 text-sm font-bold text-red-600 transition-colors hover:bg-red-50 dark:border-red-500/30 dark:bg-slate-900 dark:hover:bg-red-500/10"
      >
        <LogOut className="h-4 w-4" />
        {t('settings.logout')}
      </button>

      <Modal
        open={editor != null}
        onClose={() => setEditor(null)}
        title={editor?.fieldId ? t('field.editTitle') : t('field.addTitle')}
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="inline-flex flex-1 items-center justify-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={saveAddress}
              disabled={busy}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {busy ? t('common.saving') : t('common.save')}
            </button>
          </div>
        }
      >
        {editor ? (
          <FieldForm
            value={editor.form}
            onChange={(form) => setEditor((prev) => ({ ...prev, form }))}
            villages={villages}
            t={t}
          />
        ) : null}
      </Modal>
      {node}
    </div>
  )
}
