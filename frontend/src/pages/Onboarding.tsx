import { ChevronLeft, HeartPulse, Shield, ShieldOff, Sparkles, Target } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Settings } from '../api'
import { Stepper } from '../components/ui'
import { todayIn } from '../dates'
import { useSavePeriod, useSaveSettings } from '../hooks'
import { useI18n } from '../i18n'

const STEPS = 5

export default function Onboarding({ settings }: { settings: Settings }) {
  const { t } = useI18n()
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || settings.timezone
  const today = todayIn(tz)
  const [step, setStep] = useState(0)
  const [start, setStart] = useState('')
  const [unknown, setUnknown] = useState(false)
  const [cycle, setCycle] = useState(settings.cycle_length)
  const [period, setPeriod] = useState(settings.period_length)
  const [goal, setGoal] = useState<Settings['goal']>(settings.goal)
  const [hormonal, setHormonal] = useState(settings.hormonal_contraception)
  const saveSettings = useSaveSettings()
  const savePeriod = useSavePeriod()
  const [error, setError] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const ids = { start: useId(), unknown: useId() }

  useEffect(() => {
    document.title = `${t('onboarding.welcome')} · Selene`
    if (step > 0) heading.current?.focus({ preventScroll: true })
  }, [step, t])

  async function finish() {
    setError(null)
    try {
      if (start && !unknown) await savePeriod.mutateAsync({ start_date: start, end_date: null })
      await saveSettings.mutateAsync({
        cycle_length: cycle, period_length: period, goal, hormonal_contraception: hormonal, timezone: tz, onboarded: true,
      })
    } catch (err) {
      setError((err as Error).message)
    }
  }

  const busy = saveSettings.isPending || savePeriod.isPending
  const canNext = step !== 1 || unknown || (start !== '' && start <= today)
  const next = () => (step === STEPS - 1 ? finish() : setStep((s) => s + 1))
  // a partner who only follows someone's shared cycle skips every question about their own
  const followOnly = () =>
    saveSettings.mutateAsync({ tracks_cycle: false, onboarded: true, timezone: tz }).catch((e: Error) => setError(e.message))

  return (
    <main className="welcome">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', minBlockSize: 44 }}>
          {step > 0 && (
            <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={() => setStep((s) => s - 1)}>
              <ChevronLeft aria-hidden="true" />
            </button>
          )}
          <div className="steps" aria-hidden="true" style={{ flex: 1 }}>
            {Array.from({ length: STEPS }, (_, i) => <span key={i} className={i <= step ? 'on' : ''} />)}
          </div>
          {step > 0 && <span style={{ inlineSize: 44 }} />}
        </div>

        {step === 0 && (
          <div className="step welcome-hero" style={{ paddingTop: '4vh' }} key="s0">
            <img src="/icons/icon-192.png" alt="" width="96" height="96" className="app-icon" />
            <h1 ref={heading} tabIndex={-1}>{t('onboarding.welcome')}</h1>
            <p className="lead">{t('onboarding.intro')}</p>
            <p className="muted small" style={{ maxInlineSize: '32ch' }}>{t('onboarding.partner_hint')}</p>
          </div>
        )}

        {step === 1 && (
          <div className="step" key="s1">
            <h1 ref={heading} tabIndex={-1}>{t('onboarding.last_start')}</h1>
            <p className="muted">{t('onboarding.last_start_hint')}</p>
            <div className="field">
              <label htmlFor={ids.start} className="visually-hidden">{t('onboarding.last_start')}</label>
              <input id={ids.start} type="date" max={today} value={start} disabled={unknown} onChange={(e) => setStart(e.target.value)} />
            </div>
            <div className="list">
              <div className="row">
                <label className="row-body row-title" htmlFor={ids.unknown}>{t('onboarding.dont_know')}</label>
                <input id={ids.unknown} type="checkbox" role="switch" {...({ switch: '' } as object)} checked={unknown} onChange={(e) => setUnknown(e.target.checked)} />
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="step" key="s2">
            <h1 ref={heading} tabIndex={-1}>{t('onboarding.cycle_length')}</h1>
            <Stepper label={t('onboarding.cycle_length')} value={cycle} min={15} max={90} onChange={setCycle} unit={t('common.days', { n: '' })} />
            <p className="muted">{t('onboarding.cycle_length_hint')}</p>
            <h2 style={{ fontSize: '1.25rem', marginTop: 8 }}>{t('onboarding.period_length')}</h2>
            <Stepper label={t('onboarding.period_length')} value={period} min={1} max={15} onChange={setPeriod} />
            <p className="muted">{t('onboarding.period_length_hint')}</p>
          </div>
        )}

        {step === 3 && (
          <fieldset className="step" key="s3" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ padding: 0 }}><h1 ref={heading} tabIndex={-1}>{t('onboarding.goal')}</h1></legend>
            <div className="choice-list">
              {([['track', HeartPulse], ['conceive', Sparkles], ['avoid', Target]] as const).map(([g, Icon]) => (
                <div className="choice" key={g}>
                  <input type="radio" id={`goal-${g}`} name="goal" checked={goal === g} onChange={() => setGoal(g)} />
                  <label htmlFor={`goal-${g}`}>
                    <Icon aria-hidden="true" />
                    <span>{t(`goal.${g}`)}<small>{t(`goal.${g}.desc`)}</small></span>
                  </label>
                </div>
              ))}
            </div>
          </fieldset>
        )}

        {step === 4 && (
          <fieldset className="step" key="s4" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend style={{ padding: 0 }}><h1 ref={heading} tabIndex={-1}>{t('onboarding.contraception')}</h1></legend>
            <p className="muted">{t('onboarding.contraception_hint')}</p>
            <div className="choice-list">
              <div className="choice">
                <input type="radio" id="hc-no" name="hc" checked={!hormonal} onChange={() => setHormonal(false)} />
                <label htmlFor="hc-no"><ShieldOff aria-hidden="true" /><span>{t('onboarding.no')}</span></label>
              </div>
              <div className="choice">
                <input type="radio" id="hc-yes" name="hc" checked={hormonal} onChange={() => setHormonal(true)} />
                <label htmlFor="hc-yes"><Shield aria-hidden="true" /><span>{t('onboarding.yes')}</span></label>
              </div>
            </div>
          </fieldset>
        )}
      </div>

      <div className="welcome-foot">
        {error && <p role="alert" className="notice notice-error">{t('common.error', { msg: error })}</p>}
        <button type="button" className="btn btn-primary btn-block" disabled={busy || !canNext} onClick={next}>
          {busy ? t('common.saving') : step === STEPS - 1 ? t('onboarding.start') : t('common.next')}
        </button>
        {step === 0 && (
          <button type="button" className="btn btn-tinted btn-block" disabled={busy} onClick={followOnly}>
            {t('onboarding.partner_only')}
          </button>
        )}
      </div>
    </main>
  )
}
