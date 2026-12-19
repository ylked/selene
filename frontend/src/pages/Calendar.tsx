import { Check, ChevronLeft, ChevronRight, Droplet, History } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { Me } from '../api'
import { Group, LinkRow, PageTop } from '../components/ui'
import { ViewSwitcher } from '../components/ViewSwitcher'
import { addMonths, cToF, diffDays, fmt, fmtLong, monthGrid, monthStart, weekdayNames } from '../dates'
import { useCalendar, useLog, usePeriods, usePrediction, useReplacePeriods } from '../hooks'
import { periodDays, sameSpans, spansFrom } from '../periodEdit'
import { fmtNum, useI18n, type MessageKey } from '../i18n'
import { useViewing } from '../viewing'

export default function Calendar({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data: pred } = usePrediction()
  const today = pred?.today ?? new Date().toISOString().slice(0, 10)
  const [params] = useSearchParams()
  const asked = params.get('d')
  const initial = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today
  const [month, setMonth] = useState(() => monthStart(initial))
  const [selected, setSelected] = useState<string>(initial)
  const { subject } = useViewing()
  const { data: periods } = usePeriods()
  const replace = useReplacePeriods()
  // Flow-style editing: tap days to mark or unmark them as period days, then save everything at once
  const [edit, setEdit] = useState<Set<string> | null>(null)
  const spans = edit ? spansFrom(edit, periods ?? [], today) : []
  const tooLong = spans.some((p) => diffDays(p.end_date ?? today, p.start_date) > 20)
  const unchanged = !edit || sameSpans(spans, periods ?? [])
  const toggle = (d: string) =>
    setEdit((e) => {
      const n = new Set(e)
      if (n.has(d)) n.delete(d)
      else n.add(d)
      return n
    })
  async function saveEdit() {
    await replace.mutateAsync(spans)
    setEdit(null)
  }
  const weeks = monthGrid(month)
  const from = weeks[0].find(Boolean)!
  const last = weeks[weeks.length - 1].filter(Boolean)
  const to = last[last.length - 1]!
  const { data } = useCalendar(from, to)
  const touch = useRef<{ x: number; y: number } | null>(null)

  const go = (n: number) => {
    const update = () => setMonth((m) => addMonths(m, n))
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(update)
    else update()
  }

  return (
    <main className="page">
      <PageTop title={t('calendar.title')} eyebrow={subject ? t('share.cycle_of', { name: subject.name }) : undefined} />
      <ViewSwitcher tracksCycle={me.settings.tracks_cycle} />

      <div className="cal-nav">
        <h2 className="cal-month" aria-live="polite">{fmt(month, locale, { month: 'long', year: 'numeric' })}</h2>
        {month !== monthStart(today) && (
          <button type="button" className="btn-plain" onClick={() => { setMonth(monthStart(today)); setSelected(today) }}>
            {t('calendar.today')}
          </button>
        )}
        <button type="button" className="icon-btn" aria-label={t('calendar.prev')} onClick={() => go(-1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" aria-label={t('calendar.next')} onClick={() => go(1)}>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>

      <div
        className="cal"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
        onTouchEnd={(e) => {
          const s = touch.current
          touch.current = null
          if (!s) return
          const dx = e.changedTouches[0].clientX - s.x
          const dy = e.changedTouches[0].clientY - s.y
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
        }}
      >
        <table className="cal-grid-table" style={{ inlineSize: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {weekdayNames(locale).map((w, i) => (
                <th key={i} scope="col" className="cal-wd">{w}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, wi) => (
              <tr key={wi}>
                {week.map((d, di) => {
                  if (!d) return <td key={di} />
                  if (edit) {
                    const on = edit.has(d)
                    return (
                      <td key={di} className="cal-cell">
                        <button type="button" className={`cal-day editing${on ? ' e-on' : ''}${d === today ? ' is-today' : ''}`}
                          aria-label={fmtLong(d, locale)} aria-pressed={on} disabled={d > today} onClick={() => toggle(d)}>
                          <span aria-hidden="true">{Number(d.slice(8))}</span>
                          {on && <Check className="e-check" aria-hidden="true" />}
                        </button>
                      </td>
                    )
                  }
                  const m = data?.days[d] ?? []
                  const cls = [
                    'cal-day',
                    m.includes('period') ? 'm-period' : m.includes('period_predicted') ? 'm-predicted' : '',
                    !m.includes('period') && m.includes('ovulation') ? 'm-ovulation' : !m.includes('period') && m.includes('fertile') ? 'm-fertile' : '',
                    d === today && 'is-today',
                    d === selected && 'is-selected',
                    d > today && 'is-future',
                  ].filter(Boolean).join(' ')
                  const label = [fmtLong(d, locale), ...m.filter((x) => x !== 'logged' && x !== 'peak').map((x) => t(`mark.${x}` as MessageKey)), m.includes('logged') ? t('calendar.legend.logged') : ''].filter(Boolean).join(', ')
                  return (
                    <td key={di} className="cal-cell">
                      <button type="button" className={cls} aria-label={label} aria-pressed={d === selected} aria-current={d === today ? 'date' : undefined} onClick={() => setSelected(d)}>
                        <span aria-hidden="true">{Number(d.slice(8))}</span>
                        {m.includes('logged') && <span className="ld" aria-hidden="true" />}
                      </button>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {edit ? (
        <section className="card edit-panel" aria-live="polite">
          <p className="small muted">{t('calendar.edit_hint')}</p>
          {tooLong && <p role="alert" className="notice notice-error">{t('calendar.edit_too_long')}</p>}
          {replace.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: replace.error.message })}</p>}
          <div className="edit-actions">
            <button type="button" className="btn btn-tinted" onClick={() => { setEdit(null); replace.reset() }}>{t('common.cancel')}</button>
            <button type="button" className="btn btn-primary" disabled={unchanged || tooLong || replace.isPending} onClick={() => saveEdit().catch(() => undefined)}>
              {replace.isPending ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </section>
      ) : (<>
      {!subject && periods && (
        <button type="button" className="btn btn-tinted" onClick={() => setEdit(periodDays(periods, today, me.settings.period_length))}>
          <Droplet aria-hidden="true" />{t('calendar.edit_periods')}
        </button>
      )}
      <ul className="legend" aria-label="Legend">
        <li><span className="sw sw-period" />{t('calendar.legend.period')}</li>
        <li><span className="sw sw-predicted" />{t('calendar.legend.predicted')}</li>
        {!me.settings.hormonal_contraception && (
          <>
            <li><span className="sw sw-fertile" />{t('calendar.legend.fertile')}</li>
            <li><span className="sw sw-ovulation" />{t('calendar.legend.ovulation')}</li>
          </>
        )}
        <li><span className="sw sw-logged" />{t('calendar.legend.logged')}</li>
      </ul>

      <DayPanel unit={me.settings.temp_unit} date={selected} markers={data?.days[selected] ?? []} today={today} confirmedOvulation={pred?.ovulation_confirmed ? pred.ovulation_date : null} readOnly={!!subject} />

      {!subject && (
        <Group>
          <LinkRow to="/periods" icon={<History />} title={t('calendar.manage_periods')} />
        </Group>
      )}
      </>)}
    </main>
  )
}

function DayPanel({ date, markers, today, confirmedOvulation, unit, readOnly }: { unit: 'C' | 'F'; date: string; markers: string[]; today: string; confirmedOvulation: string | null; readOnly: boolean }) {
  const { t, locale } = useI18n()
  const { data: log } = useLog(date)
  const tags: string[] = []
  if (log) {
    if (log.flow) tags.push(`${t('log.flow')} · ${t(`flow.${log.flow}` as MessageKey)}`)
    for (const s of log.symptoms) tags.push(t(`symptom.${s}` as MessageKey))
    for (const m of log.moods) tags.push(t(`mood.${m}` as MessageKey))
    if (log.mucus) tags.push(`${t('log.mucus')} · ${t(`mucus.${log.mucus}` as MessageKey)}`)
    if (log.temperature) tags.push(unit === 'F' ? `${fmtNum(cToF(log.temperature), locale, 2)} °F` : `${fmtNum(log.temperature, locale, 2)} °C`)
    if (log.ovulation_test) tags.push(`LH · ${t(`test.${log.ovulation_test}` as MessageKey)}`)
    if (log.pregnancy_test) tags.push(`${t('log.pregnancy_test')} · ${t(`test.${log.pregnancy_test}` as MessageKey)}`)
  }
  const marks = markers
    .filter((m) => m !== 'logged' && !(m === 'fertile' && markers.includes('peak')))
    .map((m) => (m === 'ovulation' && date === confirmedOvulation ? t('mark.ovulation_confirmed') : t(`mark.${m}` as MessageKey)))
  const canLog = date <= today
  return (
    <section className="card day-panel" aria-live="polite">
      <div className="section-head" style={{ padding: 0 }}>
        <h2 className="cap">{fmtLong(date, locale)}</h2>
        {canLog && !readOnly && (
          <Link className="btn-plain strong" to={`/log/${date}`} viewTransition>
            {log ? t('common.edit') : t('common.add')}
          </Link>
        )}
      </div>
      {marks.length > 0 && <p className="muted small">{marks.join(' · ')}</p>}
      {tags.length > 0 ? (
        <ul className="tag-list">{tags.map((x) => <li key={x} className="tag">{x}</li>)}</ul>
      ) : (
        canLog && <p className="muted">{t('calendar.nothing')}</p>
      )}
      {log?.notes && <p className="small">{log.notes}</p>}
    </section>
  )
}
