import { useState } from 'react'
import type { Settings } from '../api'
import { RadioChips } from '../components/Chips'
import { todayIn } from '../dates'
import { useSavePeriod, useSaveSettings } from '../hooks'
import { useI18n } from '../i18n'

export default function Onboarding({ settings }: { settings: Settings }) {
  const { t } = useI18n()
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || settings.timezone
  const today = todayIn(tz)
  const [start, setStart] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [cycle, setCycle] = useState(settings.cycle_length)
  const [period, setPeriod] = useState(settings.period_length)
  const [goal, setGoal] = useState<Settings['goal']>(settings.goal)
  const saveSettings = useSaveSettings()
  const savePeriod = useSavePeriod()
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      if (start && !unknown) {
        await savePeriod.mutateAsync({ start_date: start, end_date: null })
      }
      await saveSettings.mutateAsync({ cycle_length: cycle, period_length: period, goal, timezone: tz, onboarded: true })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const busy = saveSettings.isPending || savePeriod.isPending
  return (
    <main className="page onboarding">
      <h1>{t('onboarding.title')}</h1>
      <p className="muted">{t('onboarding.intro')}</p>
      <form onSubmit={submit} className="stack">
        <div className="field">
          <label htmlFor="ob-start">{t('onboarding.last_start')}</label>
          <input id="ob-start" type="date" max={today} value={start} disabled={unknown} required={!unknown}
            onChange={(e) => setStart(e.target.value)} />
          <span className="inline-check">
            <input id="ob-unknown" type="checkbox" checked={unknown} onChange={(e) => setUnknown(e.target.checked)} />
            <label htmlFor="ob-unknown">{t('onboarding.dont_know')}</label>
          </span>
        </div>
        <div className="field">
          <label htmlFor="ob-cycle">{t('onboarding.cycle_length')}</label>
          <input id="ob-cycle" type="number" inputMode="numeric" min={15} max={90} value={cycle} required
            onChange={(e) => setCycle(Number(e.target.value))} />
        </div>
        <div className="field">
          <label htmlFor="ob-period">{t('onboarding.period_length')}</label>
          <input id="ob-period" type="number" inputMode="numeric" min={1} max={15} value={period} required
            onChange={(e) => setPeriod(Number(e.target.value))} />
        </div>
        <RadioChips legend={t('onboarding.goal')} name="goal" prefix="goal" options={['track', 'conceive', 'avoid'] as const}
          value={goal} allowNone={false} onChange={(v) => v && setGoal(v)} />
        {error && <p role="alert" className="notice notice-error">{t('common.error', { msg: error })}</p>}
        <button type="submit" className="btn btn-primary btn-large" disabled={busy}>
          {busy ? t('common.saving') : t('onboarding.start')}
        </button>
      </form>
    </main>
  )
}
