import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { addDays, addMonths, fmt, monthGrid, monthStart, weekdayNames } from '../dates'
import { useCalendar, usePrediction } from '../hooks'
import { useI18n, type MessageKey } from '../i18n'

const TAG_LABEL: Record<string, MessageKey> = {
  period: 'calendar.legend.period',
  period_predicted: 'calendar.legend.predicted',
  fertile: 'calendar.legend.fertile',
  ovulation: 'calendar.legend.ovulation',
  logged: 'calendar.legend.logged',
}

export default function Calendar() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { data: pred } = usePrediction()
  const today = pred?.today ?? new Date().toISOString().slice(0, 10)
  const [month, setMonth] = useState(() => monthStart(today))
  const weeks = monthGrid(month)
  const from = addDays(month, -7)
  const to = addDays(addMonths(month, 1), 7)
  const { data } = useCalendar(from, to)
  const days = data?.days ?? {}
  const maxLoggable = addDays(today, 1)

  return (
    <main className="page">
      <header className="cal-header">
        <button type="button" className="icon-btn" aria-label={t('calendar.prev')} onClick={() => setMonth(addMonths(month, -1))}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <h1 aria-live="polite">{fmt(month, locale, { month: 'long', year: 'numeric' })}</h1>
        <button type="button" className="icon-btn" aria-label={t('calendar.next')} onClick={() => setMonth(addMonths(month, 1))}>
          <ChevronRight aria-hidden="true" />
        </button>
      </header>
      {month !== monthStart(today) && (
        <p className="center">
          <button type="button" className="btn btn-small" onClick={() => setMonth(monthStart(today))}>
            {t('calendar.today')}
          </button>
        </p>
      )}

      <table className="cal">
        <thead>
          <tr>
            {weekdayNames(locale).map((w, i) => (
              <th key={i} scope="col">{w}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, wi) => (
            <tr key={wi}>
              {week.map((d, di) => {
                if (!d) return <td key={di} />
                const tags = days[d] ?? []
                const label = [fmt(d, locale, { weekday: 'long', day: 'numeric', month: 'long' }), ...tags.map((x) => t(TAG_LABEL[x]))].join(', ')
                const cls = ['cal-day', ...tags.map((x) => `is-${x}`), d === today ? 'is-today' : ''].join(' ')
                return (
                  <td key={di}>
                    <button
                      type="button"
                      className={cls}
                      aria-label={label}
                      aria-current={d === today ? 'date' : undefined}
                      disabled={d > maxLoggable}
                      onClick={() => navigate(`/log/${d}`)}
                    >
                      <span>{Number(d.slice(8))}</span>
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="legend">
        {Object.entries(TAG_LABEL).map(([k, v]) => (
          <li key={k}>
            <span className={`legend-swatch is-${k}`} aria-hidden="true" />
            {t(v)}
          </li>
        ))}
      </ul>
      <p className="center">
        <Link to="/periods" className="btn">{t('calendar.manage_periods')}</Link>
      </p>
    </main>
  )
}
