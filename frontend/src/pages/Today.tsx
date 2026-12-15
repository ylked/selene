import { Undo2, Baby, BookOpen, CalendarPlus, CircleCheck, Droplet, Info, Pencil, Pill, Sparkles, Thermometer, TriangleAlert } from 'lucide-react'
import { Link } from 'react-router'
import type { DayLogOut, Me, Prediction } from '../api'
import { CycleRing } from '../components/CycleRing'
import { ViewSwitcher } from '../components/ViewSwitcher'
import { Group, LinkRow, PageSkeleton, PageTop, Row } from '../components/ui'
import { addDays, cToF, fmtDay, fmtLong, fmtRange, fmt } from '../dates'
import { useCalendar, useDeletePeriod, useInsights, useLog, usePeriods, usePrediction, useSavePeriod } from '../hooks'
import { fmtNum, useI18n, type MessageKey, type T } from '../i18n'
import { useViewing } from '../viewing'

export default function Today({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data: pred, error } = usePrediction()
  const { data: periods } = usePeriods()
  const today = pred?.today
  const { data: log } = useLog(today ?? '')
  const { data: insights } = useInsights()
  const savePeriod = useSavePeriod()
  const deletePeriod = useDeletePeriod()
  const { subject } = useViewing()
  const readOnly = !!subject  // someone else's shared cycle: look, don't touch

  if (error) return <main className="page"><p role="alert" className="notice notice-error">{t('common.error', { msg: error.message })}</p></main>
  if (!pred || !today) return <PageSkeleton />

  // a period still waiting for its end date (open periods count as ongoing for 10 days)
  const open = pred.period_ongoing ? periods?.find((p) => p.start_date <= today && p.end_date === null) : undefined
  const ending = !!open
  // one-tap undo for the hero button: ended today or yesterday by mistake, or started today by mistake
  const yesterday = addDays(today, -1)
  const recentlyEnded = !open ? periods?.findLast((p) => p.end_date === today || p.end_date === yesterday) : undefined
  const startedToday = open && open.start_date === today ? open : undefined
  const goal = me.settings.goal
  const fertilityShown = !pred.hormonal && !pred.pregnant && pred.fertility_today !== 'unknown'
  const upcoming = insights?.patterns.filter((p) => p.upcoming) ?? []

  async function togglePeriod() {
    if (open) await savePeriod.mutateAsync({ id: open.id, start_date: open.start_date, end_date: today! })
    else await savePeriod.mutateAsync({ start_date: today!, end_date: null })
  }

  return (
    <main className="page today">
      <PageTop eyebrow={fmtLong(today, locale)} title={subject ? t('share.cycle_of', { name: subject.name }) : t('today.title')} />
      <ViewSwitcher tracksCycle={me.settings.tracks_cycle} />

      <WeekStrip today={today} readOnly={readOnly} />

      <div className="hero">
        <CycleRing pred={pred}>
          <RingText pred={pred} t={t} />
        </CycleRing>
        <div className="hero-pills">
          <PhasePill pred={pred} t={t} />
          {fertilityShown && pred.phase !== 'period' && <FertilityPill level={pred.fertility_today} t={t} />}
        </div>
        {!readOnly && <>
        <div className="actions" style={{ inlineSize: '100%' }}>
          {recentlyEnded ? (
            // just ended: the main action becomes the undo (a new period cannot start the day after anyway)
            <button type="button" className="btn btn-primary" disabled={savePeriod.isPending}
              onClick={() => savePeriod.mutate({ id: recentlyEnded.id, start_date: recentlyEnded.start_date, end_date: null })}>
              <Undo2 aria-hidden="true" />
              {t('today.undo_end')}
            </button>
          ) : (
            <button type="button" className="btn btn-primary" onClick={togglePeriod} disabled={savePeriod.isPending}>
              <Droplet aria-hidden="true" />
              {ending ? t('today.period_ended') : t('today.period_started')}
            </button>
          )}
          <Link className="btn btn-tinted" to={`/log/${today}`} viewTransition>
            {log ? <Pencil aria-hidden="true" /> : <CalendarPlus aria-hidden="true" />}
            {log ? t('today.edit_today') : t('today.log_today')}
          </Link>
        </div>
        {recentlyEnded && <p className="hint" role="status">{t('today.ended_on', { d: fmtDay(recentlyEnded.end_date!, locale) })}</p>}
        {startedToday && (
          <button type="button" className="btn-plain" disabled={deletePeriod.isPending} onClick={() => deletePeriod.mutate(startedToday.id)}>
            {t('today.undo_start')}
          </button>
        )}
        {(savePeriod.error || deletePeriod.error) && (
          <p role="alert" className="notice notice-error">{t('common.error', { msg: (savePeriod.error ?? deletePeriod.error)!.message })}</p>
        )}
        </>}
      </div>

      {pred.pregnant && (
        <Card icon={<Baby />} title={t('today.pregnancy_title')} tone="period">
          <p>{t('today.pregnancy_text')}</p>
        </Card>
      )}
      {!pred.pregnant && pred.late_days > 0 && (
        <Card icon={<TriangleAlert />} title={t('today.late_title')} tone="warn">
          <p>{t('today.late_text')}</p>
          {pred.late_days >= 7 && <p>{t('today.late_text_long')}</p>}
        </Card>
      )}
      {pred.hormonal && (
        <Card icon={<Pill />} title={t('phase.hormonal')}>
          <p className="muted">{t('today.hormonal_text')}</p>
        </Card>
      )}
      {fertilityShown && pred.fertile_mucus_recent && (
        <Card icon={<Sparkles />} tone="fertile">
          <p>{t('today.mucus_note')}</p>
        </Card>
      )}

      {pred.next_period_start && !pred.pregnant && (
        <Group>
          {pred.late_days === 0 && (
            <Row
              icon={<Droplet />}
              title={t('today.next_period')}
              value={fmtDay(pred.next_period_start, locale)}
              sub={pred.next_period_range && t('today.likely_between', {
                a: fmt(pred.next_period_range[0], locale, { day: 'numeric', month: 'short' }),
                b: fmt(pred.next_period_range[1], locale, { day: 'numeric', month: 'short' }),
              })}
            />
          )}
          {!pred.hormonal && pred.fertile_start && pred.fertile_end && (
            <Row
              icon={<Sparkles />}
              iconTone="teal"
              title={t('today.fertile_window')}
              value={fmtRange(pred.fertile_start, pred.fertile_end, locale)}
              sub={pred.peak_start && pred.peak_end && t('today.peak_days', {
                a: fmt(pred.peak_start, locale, { day: 'numeric', month: 'short' }),
                b: fmt(pred.peak_end, locale, { day: 'numeric', month: 'short' }),
              })}
            />
          )}
          {!pred.hormonal && pred.ovulation_date && pred.ovulation_source && (
            <Row
              icon={pred.ovulation_confirmed ? <CircleCheck /> : <Thermometer />}
              iconTone={pred.ovulation_confirmed ? 'green' : 'teal'}
              title={t('today.ovulation')}
              value={fmtDay(pred.ovulation_date, locale)}
              sub={t(`ovsrc.${pred.ovulation_source}` as MessageKey)}
            />
          )}
        </Group>
      )}

      {fertilityShown && goal === 'avoid' && (
        <Card icon={<Info />} tone="warn"><p>{t('today.avoid_warning')}</p></Card>
      )}
      {fertilityShown && goal === 'conceive' && (
        <Card icon={<Info />}><p>{t('today.conceive_tip')}</p></Card>
      )}

      {upcoming.length > 0 && !pred.pregnant && (
        <Card icon={<Sparkles />} title={t('today.patterns_soon')}>
          <ul className="tag-list">
            {upcoming.slice(0, 6).map((p) => (
              <li key={p.kind + p.key} className="tag">{t(`${p.kind}.${p.key}` as MessageKey)}</li>
            ))}
          </ul>
          <p className="muted small">{t('today.patterns_basis', { n: upcoming[0].cycles_tracked })}</p>
        </Card>
      )}

      <section className="card" aria-labelledby="today-log">
        <div className="section-head" style={{ padding: 0 }}>
          <h2 id="today-log">{t('today.today_log')}</h2>
          {!readOnly && <Link className="btn-plain" to={`/log/${today}`} viewTransition>{log ? t('common.edit') : t('common.add')}</Link>}
        </div>
        <LogSummary log={log ?? null} t={t} unit={me.settings.temp_unit} locale={locale} />
      </section>

      {(pred.stats.irregular || (pred.stats.cycles_used < 2 && pred.cycle_day !== null) ||
        (fertilityShown && pred.ovulation_source === 'calendar' && goal !== 'track')) && (
        <div className="card">
          {pred.stats.cycles_used < 2 && pred.cycle_day !== null && <p className="small muted">{t('today.first_cycles')}</p>}
          {pred.stats.irregular && <p className="small muted">{t('today.irregular')}</p>}
          {fertilityShown && pred.ovulation_source === 'calendar' && goal !== 'track' && <p className="small muted">{t('today.calendar_only')}</p>}
        </div>
      )}

      <Group>
        <LinkRow to="/about" icon={<BookOpen />} iconTone="gray" title={t('today.how')} />
      </Group>
      <p className="disclaimer">{t('today.disclaimer')}</p>
    </main>
  )
}

function Card({ icon, title, tone, children }: { icon: React.ReactNode; title?: string; tone?: 'warn' | 'fertile' | 'period'; children: React.ReactNode }) {
  const cls = tone === 'warn' ? 'card-warn' : tone === 'fertile' ? 'card-tinted-fertile' : tone === 'period' ? 'card-tinted-period' : ''
  return (
    <section className={`card ${cls}`}>
      <div className="card-row">
        <span className="card-icon" aria-hidden="true">{icon}</span>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minInlineSize: 0 }}>
          {title && <h2>{title}</h2>}
          {children}
        </div>
      </div>
    </section>
  )
}

function WeekStrip({ today, readOnly }: { today: string; readOnly: boolean }) {
  const { t, locale } = useI18n()
  const from = addDays(today, -3)
  const to = addDays(today, 3)
  const { data } = useCalendar(from, to)
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  return (
    <nav className="week-strip" aria-label={t('calendar.title')}>
      {days.map((d) => {
        const m = data?.days[d] ?? []
        const cls = [
          'week-day',
          d === today && 'is-today',
          m.includes('period') ? 'm-period' : m.includes('period_predicted') ? 'm-predicted' : '',
          !m.includes('period') && m.includes('ovulation') ? 'm-ovulation' : !m.includes('period') && m.includes('fertile') ? 'm-fertile' : '',
          m.includes('logged') && 'm-logged',
        ].filter(Boolean).join(' ')
        const label = [fmtLong(d, locale), ...m.filter((x) => x !== 'logged' && x !== 'peak').map((x) => t(`mark.${x}` as MessageKey))].join(', ')
        return (
          <Link key={d} to={readOnly ? `/calendar?d=${d}` : `/log/${d}`} className={cls} aria-label={label} aria-current={d === today ? 'date' : undefined} viewTransition>
            <span className="wd" aria-hidden="true">{fmt(d, locale, { weekday: 'narrow' })}</span>
            <span className="dn" aria-hidden="true">{Number(d.slice(8))}</span>
            <span className="dot" aria-hidden="true" />
          </Link>
        )
      })}
    </nav>
  )
}

function RingText({ pred, t }: { pred: Prediction; t: T }) {
  if (pred.cycle_day === null) {
    return (
      <>
        <p className="ring-big small">{t('today.no_data_title')}</p>
        <p className="ring-caption">{t('today.no_data')}</p>
      </>
    )
  }
  const days = (n: number) => t(n === 1 ? 'common.day' : 'common.days', { n }).replace(String(n), '').trim()
  const caption = <p className="ring-caption">{t('today.cycle_day', { n: pred.cycle_day })}</p>
  if (pred.pregnant) {
    return <><p className="ring-big small">{t('phase.pregnancy')}</p>{caption}</>
  }
  if (pred.period_ongoing) {
    return <><p className="ring-kicker">{t('today.period_day')}</p><p className="ring-big">{pred.cycle_day}</p></>
  }
  if (pred.late_days > 0) {
    return (
      <>
        <p className="ring-kicker">{t('today.late')}</p>
        <p className="ring-big">{pred.late_days}</p>
        <p className="ring-unit">{days(pred.late_days)}</p>
        {caption}
      </>
    )
  }
  const n = pred.days_until_period ?? 0
  if (n <= 1) return <><p className="ring-big small">{t(n === 0 ? 'today.period_today' : 'today.period_tomorrow')}</p>{caption}</>
  return (
    <>
      <p className="ring-kicker">{t('today.period_in')}</p>
      <p className="ring-big">{n}</p>
      <p className="ring-unit">{days(n)}</p>
      {caption}
    </>
  )
}

function PhasePill({ pred, t }: { pred: Prediction; t: T }) {
  if (pred.phase === 'none' || pred.phase === 'fertile' || pred.phase === 'pregnancy' || pred.phase === 'hormonal') return null
  const cls = pred.phase === 'period' ? 'pill-period' : pred.phase === 'ovulation' ? 'pill-fertile' : ''
  return <span className={`pill ${cls}`}>{t(`phase.${pred.phase}` as MessageKey)}</span>
}

function FertilityPill({ level, t }: { level: Prediction['fertility_today']; t: T }) {
  const cls = level === 'peak' ? 'pill-peak' : level === 'high' ? 'pill-fertile' : 'pill-low'
  return (
    <span className={`pill ${cls}`}>
      {level !== 'low' && <Sparkles aria-hidden="true" />}
      {t(`fertility.${level}` as MessageKey)}
    </span>
  )
}

function LogSummary({ log, t, unit, locale }: { log: DayLogOut | null; t: T; unit: 'C' | 'F'; locale: 'fr' | 'en' }) {
  if (!log) return <p className="muted">{t('today.nothing_logged')}</p>
  const items: string[] = []
  if (log.flow) items.push(`${t('log.flow')} · ${t(`flow.${log.flow}` as MessageKey)}`)
  for (const s of log.symptoms) items.push(t(`symptom.${s}` as MessageKey))
  for (const m of log.moods) items.push(t(`mood.${m}` as MessageKey))
  if (log.mucus) items.push(`${t('log.mucus')} · ${t(`mucus.${log.mucus}` as MessageKey)}`)
  if (log.temperature) items.push(unit === 'F' ? `${fmtNum(cToF(log.temperature), locale, 2)} °F` : `${fmtNum(log.temperature, locale, 2)} °C`)
  if (log.ovulation_test) items.push(`LH · ${t(`test.${log.ovulation_test}` as MessageKey)}`)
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
