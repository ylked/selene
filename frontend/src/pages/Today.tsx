import { CalendarPlus, Droplet, Pencil } from 'lucide-react'
import { Link } from 'react-router'
import type { DayLogOut, Me, Prediction } from '../api'
import { CycleRing } from '../components/CycleRing'
import { cToF, fmtLong, fmtShort } from '../dates'
import { useLog, usePeriods, usePrediction, useSavePeriod } from '../hooks'
import { useI18n, type MessageKey, type T } from '../i18n'

export default function Today({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data: pred, error } = usePrediction()
  const { data: periods } = usePeriods()
  const today = pred?.today
  const { data: log } = useLog(today ?? '')
  const savePeriod = useSavePeriod()

  if (error) return <main className="page"><p role="alert" className="notice notice-error">{t('common.error', { msg: error.message })}</p></main>
  if (!pred || !today) return <main className="page"><p className="muted">{t('common.loading')}</p></main>

  const open = periods?.find((p) => p.start_date <= today && (p.end_date === null || p.end_date >= today))

  async function togglePeriod() {
    if (pred!.period_ongoing && open) {
      await savePeriod.mutateAsync({ id: open.id, start_date: open.start_date, end_date: today! })
    } else {
      await savePeriod.mutateAsync({ start_date: today!, end_date: null })
    }
  }

  return (
    <main className="page today">
      <header className="page-header">
        <p className="eyebrow">{fmtLong(today, locale)}</p>
        <h1 className="visually-hidden">{t('nav.today')}</h1>
      </header>

      <CycleRing pred={pred}>
        <RingText pred={pred} t={t} />
      </CycleRing>

      <div className="actions">
        <button type="button" className="btn btn-primary" onClick={togglePeriod} disabled={savePeriod.isPending}>
          <Droplet aria-hidden="true" size={18} />
          {pred.period_ongoing && open ? t('today.period_ended') : t('today.period_started')}
        </button>
        <Link className="btn" to={`/log/${today}`}>
          {log ? <Pencil aria-hidden="true" size={18} /> : <CalendarPlus aria-hidden="true" size={18} />}
          {log ? t('today.edit_today') : t('today.log_today')}
        </Link>
      </div>
      {savePeriod.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: savePeriod.error.message })}</p>}

      {pred.next_period_start && (
        <section className="cards">
          <article className="card">
            <h2>{t('today.next_period')}</h2>
            <p className="card-value">{fmtShort(pred.next_period_start, locale)}</p>
            {pred.next_period_range && pred.stats.cycles_used >= 2 && (
              <p className="muted small">
                {fmtShort(pred.next_period_range[0], locale)} – {fmtShort(pred.next_period_range[1], locale)}
              </p>
            )}
          </article>
          {pred.fertile_start && pred.fertile_end && (
            <article className="card card-fertile">
              <h2>{t('today.fertile_window')}</h2>
              <p className="card-value">
                {fmtShort(pred.fertile_start, locale)} – {fmtShort(pred.fertile_end, locale)}
              </p>
              {pred.ovulation_date && (
                <p className="muted small">
                  {t('today.ovulation')} : {fmtShort(pred.ovulation_date, locale)}
                  {pred.ovulation_confirmed && <> · <strong>{t('today.ovulation_confirmed')}</strong></>}
                </p>
              )}
            </article>
          )}
        </section>
      )}

      {pred.stats.irregular && <p className="notice">{t('today.irregular')}</p>}

      <section className="today-log">
        <h2>{t('today.today_log')}</h2>
        <LogSummary log={log ?? null} t={t} unit={me.settings.temp_unit} />
      </section>

      {me.settings.goal !== 'track' && <p className="muted small disclaimer">{t('today.disclaimer')}</p>}
    </main>
  )
}

function RingText({ pred, t }: { pred: Prediction; t: T }) {
  if (pred.cycle_day === null) return <p className="ring-sub">{t('today.no_data')}</p>
  let main: React.ReactNode
  if (pred.period_ongoing) {
    main = <p className="ring-main">{t('today.period_day', { n: pred.cycle_day })}</p>
  } else if (pred.late_days > 0) {
    main = (
      <>
        <p className="ring-label">{t('today.late')}</p>
        <p className="ring-main">{t(pred.late_days === 1 ? 'common.day' : 'common.days', { n: pred.late_days })}</p>
      </>
    )
  } else if (pred.days_until_period === 0) {
    main = <p className="ring-main">{t('today.period_today')}</p>
  } else {
    const n = pred.days_until_period ?? 0
    main = (
      <>
        <p className="ring-label">{t('today.period_in')}</p>
        <p className="ring-main">{t(n === 1 ? 'common.day' : 'common.days', { n })}</p>
      </>
    )
  }
  return (
    <>
      {main}
      <p className="ring-sub">
        {t(`phase.${pred.phase}` as MessageKey)} · {t('today.cycle_day', { n: pred.cycle_day })}
      </p>
    </>
  )
}

function LogSummary({ log, t, unit }: { log: DayLogOut | null; t: T; unit: 'C' | 'F' }) {
  if (!log) return <p className="muted">{t('today.nothing_logged')}</p>
  const items: string[] = []
  if (log.flow) items.push(`${t('log.flow')} : ${t(`flow.${log.flow}` as MessageKey)}`)
  for (const s of log.symptoms) items.push(t(`symptom.${s}` as MessageKey))
  for (const m of log.moods) items.push(t(`mood.${m}` as MessageKey))
  if (log.temperature) items.push(unit === 'F' ? `${cToF(log.temperature).toFixed(2)} °F` : `${log.temperature.toFixed(2)} °C`)
  if (log.pill_taken) items.push(t('log.pill'))
  if (!items.length && log.notes) items.push(log.notes.slice(0, 80))
  return (
    <ul className="tag-list">
      {items.map((i) => (
        <li key={i} className="tag">{i}</li>
      ))}
    </ul>
  )
}
