import { useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, type Me, type Settings as S } from '../api'
import { RadioChips } from '../components/Chips'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { useSaveSettings } from '../hooks'
import { useI18n } from '../i18n'
import { currentSubscription, disablePush, enablePush, isIOS, isStandalone, pushSupported } from '../pwa'

export default function Settings({ me }: { me: Me }) {
  const { t } = useI18n()
  const save = useSaveSettings()
  const [draft, setDraft] = useState<S>(me.settings)
  const [saved, setSaved] = useState(false)
  useEffect(() => setDraft(me.settings), [me.settings])
  const set = <K extends keyof S>(k: K, v: S[K]) => {
    setSaved(false)
    setDraft((d) => ({ ...d, [k]: v }))
  }
  const timezones = useMemo(() => {
    try {
      return Intl.supportedValuesOf('timeZone')
    } catch {
      return [draft.timezone]
    }
  }, [draft.timezone])
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    await save.mutateAsync(draft)
    setSaved(true)
  }

  return (
    <main className="page settings">
      <h1>{t('settings.title')}</h1>

      <form onSubmit={submit} className="stack" aria-labelledby="prefs-title">
        <h2 id="prefs-title" className="visually-hidden">{t('settings.title')}</h2>

        <fieldset className="panel stack">
          <legend>{t('settings.appearance')}</legend>
          <div className="field">
            <label htmlFor="s-locale">{t('settings.language')}</label>
            <select id="s-locale" value={draft.locale} onChange={(e) => set('locale', e.target.value as S['locale'])}>
              <option value="fr">Français</option>
              <option value="en">English</option>
            </select>
          </div>
          <RadioChips legend={t('settings.theme')} name="theme" prefix="settings.theme" options={['system', 'light', 'dark'] as const}
            value={draft.theme} allowNone={false} onChange={(v) => v && set('theme', v)} />
          <div className="field">
            <label htmlFor="s-tz">{t('settings.timezone')}</label>
            <select id="s-tz" value={draft.timezone} onChange={(e) => set('timezone', e.target.value)}>
              {timezones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
            {deviceTz && deviceTz !== draft.timezone && (
              <button type="button" className="btn btn-small" onClick={() => set('timezone', deviceTz)}>
                {t('settings.detect_tz')} ({deviceTz})
              </button>
            )}
          </div>
        </fieldset>

        <fieldset className="panel stack">
          <legend>{t('settings.cycle')}</legend>
          <RadioChips legend={t('settings.goal')} name="goal" prefix="goal" options={['track', 'conceive', 'avoid'] as const}
            value={draft.goal} allowNone={false} onChange={(v) => v && set('goal', v)} />
          <NumberField id="s-cycle" label={t('settings.cycle_length')} min={15} max={90} value={draft.cycle_length} onChange={(v) => set('cycle_length', v)} />
          <NumberField id="s-period" label={t('settings.period_length')} min={1} max={15} value={draft.period_length} onChange={(v) => set('period_length', v)} />
          <NumberField id="s-luteal" label={t('settings.luteal_length')} min={8} max={20} value={draft.luteal_length} onChange={(v) => set('luteal_length', v)} hint={t('settings.cycle_hint')} />
          <div className="field">
            <label htmlFor="s-unit">{t('settings.temp_unit')}</label>
            <select id="s-unit" value={draft.temp_unit} onChange={(e) => set('temp_unit', e.target.value as S['temp_unit'])}>
              <option value="C">°C</option>
              <option value="F">°F</option>
            </select>
          </div>
          <Check id="s-pill" label={t('settings.track_pill')} checked={draft.track_pill} onChange={(v) => set('track_pill', v)} />
        </fieldset>

        <fieldset className="panel stack">
          <legend>{t('settings.notifications')}</legend>
          <DevicePush />
          <TimeField id="s-ntime" label={t('settings.notify_time')} value={draft.notify_time} onChange={(v) => set('notify_time', v)} />
          <Check id="s-up" label={t('settings.notify_period_upcoming')} checked={draft.notify_period_upcoming} onChange={(v) => set('notify_period_upcoming', v)} />
          {draft.notify_period_upcoming && (
            <NumberField id="s-updays" label={t('settings.period_upcoming_days')} min={1} max={7} value={draft.period_upcoming_days} onChange={(v) => set('period_upcoming_days', v)} />
          )}
          <Check id="s-late" label={t('settings.notify_period_late')} checked={draft.notify_period_late} onChange={(v) => set('notify_period_late', v)} />
          <Check id="s-fertile" label={t('settings.notify_fertile')} checked={draft.notify_fertile} onChange={(v) => set('notify_fertile', v)} />
          {draft.track_pill && (
            <>
              <Check id="s-npill" label={t('settings.notify_pill')} checked={draft.notify_pill} onChange={(v) => set('notify_pill', v)} />
              {draft.notify_pill && <TimeField id="s-piltime" label={t('settings.pill_time')} value={draft.pill_time} onChange={(v) => set('pill_time', v)} />}
            </>
          )}
          <Check id="s-daily" label={t('settings.notify_daily_log')} checked={draft.notify_daily_log} onChange={(v) => set('notify_daily_log', v)} />
          {draft.notify_daily_log && <TimeField id="s-dtime" label={t('settings.daily_log_time')} value={draft.daily_log_time} onChange={(v) => set('daily_log_time', v)} />}
          <Check id="s-discreet" label={t('settings.discreet')} checked={draft.discreet_notifications} onChange={(v) => set('discreet_notifications', v)} />
          {me.email_available && (
            <Check id="s-email" label={t('settings.email')} checked={draft.email_notifications} onChange={(v) => set('email_notifications', v)} />
          )}
        </fieldset>

        {save.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: save.error.message })}</p>}
        <div className="sticky-save">
          <span role="status" className="muted small">{saved ? t('common.saved') : ''}</span>
          <button type="submit" className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? t('common.saving') : t('common.save')}
          </button>
        </div>
      </form>

      <DataSection />
      <AccountSection me={me} />
    </main>
  )
}

function NumberField({ id, label, value, min, max, onChange, hint }: { id: string; label: string; value: number; min: number; max: number; onChange: (v: number) => void; hint?: string }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} required value={value}
        aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => onChange(Number(e.target.value))} />
      {hint && <span id={`${id}-hint`} className="muted small">{hint}</span>}
    </div>
  )
}

function TimeField({ id, label, value, onChange }: { id: string; label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} type="time" required value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function Check({ id, label, checked, onChange }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <span className="inline-check">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>{label}</label>
    </span>
  )
}

function DevicePush() {
  const { t } = useI18n()
  const [state, setState] = useState<'unknown' | 'on' | 'off' | 'denied'>('unknown')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!pushSupported()) return
    currentSubscription().then((s) =>
      setState(Notification.permission === 'denied' ? 'denied' : s ? 'on' : 'off'),
    )
  }, [])

  if (!pushSupported()) {
    return <p className="notice">{isIOS() && !isStandalone() ? t('settings.push_ios_hint') : t('settings.push_unsupported')}</p>
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setMsg('')
    try {
      await fn()
    } catch (e) {
      setMsg(t('common.error', { msg: (e as Error).message }))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack device-push">
      {state === 'denied' && <p className="notice">{t('settings.push_denied')}</p>}
      {state === 'on' && <p className="muted">{t('settings.push_enabled')}</p>}
      <div className="actions-inline">
        {state !== 'on' ? (
          <button type="button" className="btn" disabled={busy || state === 'denied'}
            onClick={() => run(async () => {
              const r = await enablePush()
              setState(r === 'granted' ? 'on' : r === 'denied' ? 'denied' : 'off')
            })}>
            {t('settings.push_enable')}
          </button>
        ) : (
          <>
            <button type="button" className="btn" disabled={busy}
              onClick={() => run(async () => {
                const r = await api.post<{ push_sent: number }>('/api/push/test')
                setMsg(t('settings.push_test_sent', { n: r.push_sent }))
              })}>
              {t('settings.push_test')}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy}
              onClick={() => run(async () => {
                await disablePush()
                setState('off')
              })}>
              {t('settings.push_disable')}
            </button>
          </>
        )}
      </div>
      <p role="status" className="small">{msg}</p>
    </div>
  )
}

function DataSection() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [msg, setMsg] = useState('')

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const data = JSON.parse(await file.text())
      const r = await api.post<{ periods_added: number; logs_imported: number }>('/api/import', data)
      setMsg(t('settings.import_done', { p: r.periods_added, l: r.logs_imported }))
      await qc.invalidateQueries()
    } catch (err) {
      setMsg(t('common.error', { msg: (err as Error).message }))
    }
  }

  return (
    <section className="panel stack" aria-labelledby="data-title">
      <h2 id="data-title">{t('settings.data')}</h2>
      <p className="muted small">{t('settings.privacy')}</p>
      <div className="actions-inline">
        <a className="btn" href="/api/export" download>{t('settings.export_json')}</a>
        <a className="btn" href="/api/export?format=csv" download>{t('settings.export_csv')}</a>
      </div>
      <div className="field">
        <label htmlFor="import">{t('settings.import')}</label>
        <input id="import" type="file" accept="application/json,.json" onChange={onImport} />
      </div>
      <p role="status" className="small">{msg}</p>
    </section>
  )
}

function AccountSection({ me }: { me: Me }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')

  async function logout() {
    await disablePush().catch(() => undefined)
    await api.post('/api/auth/logout').catch(() => undefined)
    location.assign('/login')
  }

  return (
    <section className="panel stack" aria-labelledby="account-title">
      <h2 id="account-title">{t('settings.account')}</h2>
      <p>
        {me.name}
        {me.email && <span className="muted"> · {me.email}</span>}
      </p>
      <div className="actions-inline">
        <button type="button" className="btn" onClick={logout}>
          <LogOut aria-hidden="true" size={18} /> {t('settings.logout')}
        </button>
        <button type="button" className="btn btn-danger-outline" onClick={() => setOpen(true)}>
          {t('settings.delete_account')}
        </button>
      </div>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <ConfirmDialog
        open={open}
        title={t('settings.delete_title')}
        confirmLabel={t('common.delete')}
        danger
        confirmDisabled={confirm !== 'DELETE'}
        onClose={() => {
          setOpen(false)
          setConfirm('')
        }}
        onConfirm={async () => {
          setOpen(false)
          try {
            await disablePush().catch(() => undefined)
            await api.del('/api/account?confirm=DELETE')
            location.assign('/login')
          } catch (e) {
            setError(t('common.error', { msg: (e as Error).message }))
          }
        }}
      >
        <p>{t('settings.delete_text')}</p>
        <div className="field">
          <label htmlFor="del-confirm">{t('settings.delete_label')}</label>
          <input id="del-confirm" autoComplete="off" autoCapitalize="characters" spellCheck={false} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
      </ConfirmDialog>
    </section>
  )
}
