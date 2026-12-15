import { useQueryClient } from '@tanstack/react-query'
import {
  Bell, BellRing, BookOpen, Clock, Download, EyeOff, Globe, History, LogOut, Mail, Moon, Pill, Sparkles,
  Target, Thermometer, Trash2, Upload, Droplet, CalendarDays, Shield,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { api, type Me, type Settings as S } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { SharingSection } from '../components/Sharing'
import { ButtonRow, Group, LinkRow, PageTop, Row, Segmented, SwitchRow } from '../components/ui'
import { useSaveSettings } from '../hooks'
import { useI18n, type MessageKey } from '../i18n'
import { currentSubscription, disablePush, enablePush, isIOS, isStandalone, pushSupported } from '../pwa'

export default function Settings({ me }: { me: Me }) {
  const { t } = useI18n()
  const save = useSaveSettings()
  const s = me.settings
  const set = <K extends keyof S>(k: K, v: S[K]) => save.mutate({ [k]: v } as Partial<S>)
  const ids = { goal: useId(), locale: useId(), tz: useId(), ntime: useId(), pill: useId(), daily: useId(), updays: useId() }
  const timezones = useMemo(() => {
    try {
      return Intl.supportedValuesOf('timeZone')
    } catch {
      return [s.timezone]
    }
  }, [s.timezone])
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone

  return (
    <main className="page settings">
      <PageTop title={t('settings.title')} />
      {save.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: save.error.message })}</p>}

      {s.tracks_cycle && <Group label={t('settings.cycle')} foot={t('settings.cycle_hint')}>
        <Row icon={<Target />} title={<label htmlFor={ids.goal}>{t('settings.goal')}</label>}>
          <select id={ids.goal} value={s.goal} onChange={(e) => set('goal', e.target.value as S['goal'])}>
            {(['track', 'conceive', 'avoid'] as const).map((g) => <option key={g} value={g}>{t(`goal.${g}`)}</option>)}
          </select>
        </Row>
        <SwitchRow icon={<Shield />} iconTone="blue" label={t('settings.hormonal')} sub={t('settings.hormonal_hint')}
          checked={s.hormonal_contraception} onChange={(v) => set('hormonal_contraception', v)} />
        <NumberRow icon={<CalendarDays />} label={t('settings.cycle_length')} value={s.cycle_length} min={15} max={90} onCommit={(v) => set('cycle_length', v)} />
        <NumberRow icon={<Droplet />} label={t('settings.period_length')} value={s.period_length} min={1} max={15} onCommit={(v) => set('period_length', v)} />
        <NumberRow icon={<Sparkles />} iconTone="teal" label={t('settings.luteal_length')} value={s.luteal_length} min={8} max={20} onCommit={(v) => set('luteal_length', v)} />
        <SwitchRow icon={<Pill />} iconTone="gray" label={t('settings.track_pill')} checked={s.track_pill} onChange={(v) => set('track_pill', v)} />
      </Group>}

      <SharingSection me={me} />

      <Group label={t('settings.notifications')}>
        <DevicePush />
        <Row icon={<Clock />} iconTone="gray" title={<label htmlFor={ids.ntime}>{t('settings.notify_time')}</label>}>
          <input id={ids.ntime} type="time" required value={s.notify_time} onChange={(e) => e.target.value && set('notify_time', e.target.value)} />
        </Row>
        {s.tracks_cycle && <SwitchRow label={t('settings.notify_period_upcoming')} checked={s.notify_period_upcoming} onChange={(v) => set('notify_period_upcoming', v)} />}
        {(s.notify_period_upcoming || !s.tracks_cycle) && (
          <NumberRow label={t('settings.period_upcoming_days')} value={s.period_upcoming_days} min={1} max={7} onCommit={(v) => set('period_upcoming_days', v)} />
        )}
        {s.tracks_cycle && <>
        <SwitchRow label={t('settings.notify_period_late')} checked={s.notify_period_late} onChange={(v) => set('notify_period_late', v)} />
        {!s.hormonal_contraception && (
          <SwitchRow label={t('settings.notify_fertile')} checked={s.notify_fertile} onChange={(v) => set('notify_fertile', v)} />
        )}
        {s.track_pill && (
          <>
            <SwitchRow label={t('settings.notify_pill')} checked={s.notify_pill} onChange={(v) => set('notify_pill', v)} />
            {s.notify_pill && (
              <Row title={<label htmlFor={ids.pill}>{t('settings.pill_time')}</label>}>
                <input id={ids.pill} type="time" required value={s.pill_time} onChange={(e) => e.target.value && set('pill_time', e.target.value)} />
              </Row>
            )}
          </>
        )}
        <SwitchRow label={t('settings.notify_daily_log')} checked={s.notify_daily_log} onChange={(v) => set('notify_daily_log', v)} />
        {s.notify_daily_log && (
          <Row title={<label htmlFor={ids.daily}>{t('settings.daily_log_time')}</label>}>
            <input id={ids.daily} type="time" required value={s.daily_log_time} onChange={(e) => e.target.value && set('daily_log_time', e.target.value)} />
          </Row>
        )}
        </>}
        <SwitchRow icon={<EyeOff />} iconTone="gray" label={t('settings.discreet')} sub={t('settings.discreet_hint')} checked={s.discreet_notifications} onChange={(v) => set('discreet_notifications', v)} />
        {me.email_available && (
          <SwitchRow icon={<Mail />} iconTone="blue" label={t('settings.email')} sub={t('settings.email_hint')} checked={s.email_notifications} onChange={(v) => set('email_notifications', v)} />
        )}
      </Group>

      <Group label={t('settings.appearance')} foot={t('settings.saved_auto')}>
        <Row icon={<Globe />} iconTone="blue" title={<label htmlFor={ids.locale}>{t('settings.language')}</label>}>
          <select id={ids.locale} value={s.locale} onChange={(e) => set('locale', e.target.value as S['locale'])}>
            <option value="fr">Français</option>
            <option value="en">English</option>
          </select>
        </Row>
        <Row icon={<Moon />} iconTone="gray" title={t('settings.theme')}>
          <Segmented legend={t('settings.theme')} options={['system', 'light', 'dark'] as const} value={s.theme}
            label={(v) => t(`settings.theme.${v}` as MessageKey)} onChange={(v) => set('theme', v)} />
        </Row>
        <Row icon={<Thermometer />} title={t('settings.temp_unit')}>
          <Segmented legend={t('settings.temp_unit')} options={['C', 'F'] as const} value={s.temp_unit} label={(v) => `°${v}`} onChange={(v) => set('temp_unit', v)} />
        </Row>
        <Row icon={<Clock />} iconTone="gray" title={<label htmlFor={ids.tz}>{t('settings.timezone')}</label>}>
          <select id={ids.tz} value={s.timezone} onChange={(e) => set('timezone', e.target.value)}>
            {timezones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}
          </select>
        </Row>
        {deviceTz && deviceTz !== s.timezone && (
          <ButtonRow tone="accent" title={t('settings.detect_tz', { tz: deviceTz })} onClick={() => set('timezone', deviceTz)} />
        )}
      </Group>

      <Group>
        {s.tracks_cycle && <LinkRow to="/periods" icon={<History />} title={t('settings.periods')} />}
        <LinkRow to="/about" icon={<BookOpen />} iconTone="gray" title={t('settings.about')} />
      </Group>

      <DataSection />
      <AccountSection me={me} />
    </main>
  )
}

function NumberRow({ label, value, min, max, onCommit, icon, iconTone }: {
  label: string; value: number; min: number; max: number; onCommit: (v: number) => void
  icon?: React.ReactNode; iconTone?: 'teal' | 'gray' | 'blue' | 'amber' | 'green'
}) {
  const id = useId()
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const commit = () => {
    const n = Number(draft)
    if (Number.isInteger(n) && n >= min && n <= max) {
      if (n !== value) onCommit(n)
    } else setDraft(String(value))
  }
  return (
    <Row icon={icon} iconTone={iconTone} title={<label htmlFor={id}>{label}</label>}>
      <input id={id} type="number" inputMode="numeric" min={min} max={max} required value={draft}
        onChange={(e) => setDraft(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </Row>
  )
}

function DevicePush() {
  const { t } = useI18n()
  const [state, setState] = useState<'unknown' | 'on' | 'off' | 'denied'>('unknown')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!pushSupported()) return
    currentSubscription().then((s) => setState(Notification.permission === 'denied' ? 'denied' : s ? 'on' : 'off'))
  }, [])

  if (!pushSupported()) {
    return <Row icon={<Bell />} iconTone="amber" title={isIOS() && !isStandalone() ? t('settings.push_ios_hint') : t('settings.push_unsupported')} />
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
    <>
      {state === 'denied' && <Row icon={<Bell />} iconTone="amber" title={t('settings.push_denied')} />}
      {state === 'off' && (
        <ButtonRow icon={<BellRing />} iconTone="amber" tone="accent" title={t('settings.push_enable')} disabled={busy}
          onClick={() => run(async () => {
            const r = await enablePush()
            setState(r === 'granted' ? 'on' : r === 'denied' ? 'denied' : 'off')
          })} />
      )}
      {state === 'on' && (
        <>
          <Row icon={<BellRing />} iconTone="amber" title={t('settings.push_enabled')} sub={msg || undefined} />
          <ButtonRow tone="accent" title={t('settings.push_test')} disabled={busy}
            onClick={() => run(async () => {
              const r = await api.post<{ push_sent: number }>('/api/push/test')
              setMsg(t('settings.push_test_sent', { n: r.push_sent }))
            })} />
          <ButtonRow tone="danger" title={t('settings.push_disable')} disabled={busy}
            onClick={() => run(async () => {
              await disablePush()
              setState('off')
            })} />
        </>
      )}
      <p role="status" className="visually-hidden">{msg}</p>
    </>
  )
}

function DataSection() {
  const { t } = useI18n()
  const qc = useQueryClient()
  const [msg, setMsg] = useState('')
  const file = useRef<HTMLInputElement>(null)

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    try {
      const data = JSON.parse(await f.text())
      const r = await api.post<{ periods_added: number; logs_imported: number }>('/api/import', data)
      setMsg(t('settings.import_done', { p: r.periods_added, l: r.logs_imported }))
      await qc.invalidateQueries()
    } catch (err) {
      setMsg(t('common.error', { msg: (err as Error).message }))
    }
  }

  return (
    <Group label={t('settings.data')} foot={<span role="status">{msg || t('settings.privacy')}</span>}>
      <a className="row row-accent" href="/api/export" download>
        <span className="row-icon green" aria-hidden="true"><Download /></span>
        <span className="row-body"><span className="row-title">{t('settings.export_json')}</span></span>
      </a>
      <a className="row row-accent" href="/api/export?format=csv" download>
        <span className="row-icon green" aria-hidden="true"><Download /></span>
        <span className="row-body"><span className="row-title">{t('settings.export_csv')}</span></span>
      </a>
      <ButtonRow icon={<Upload />} iconTone="blue" tone="accent" title={t('settings.import')} onClick={() => file.current?.click()} />
      <input ref={file} type="file" accept="application/json,.json" onChange={onImport} hidden aria-label={t('settings.import')} />
    </Group>
  )
}

function AccountSection({ me }: { me: Me }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const id = useId()

  async function logout() {
    await disablePush().catch(() => undefined)
    await api.post('/api/auth/logout').catch(() => undefined)
    location.assign('/login')
  }

  return (
    <Group label={t('settings.account')} foot={error || undefined}>
      <Row title={me.name ?? me.email ?? '—'} sub={me.name && me.email ? me.email : undefined} />
      <ButtonRow icon={<LogOut />} iconTone="gray" tone="accent" title={t('settings.logout')} onClick={logout} />
      <ButtonRow icon={<Trash2 />} tone="danger" title={t('settings.delete_account')} onClick={() => setOpen(true)} />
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
          <label htmlFor={id}>{t('settings.delete_label')}</label>
          <input id={id} autoComplete="off" autoCapitalize="characters" spellCheck={false} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
      </ConfirmDialog>
    </Group>
  )
}
