import { Link } from 'react-router'
import type { Me } from '../api'
import { BarChart, CountBars, LineChart } from '../components/Charts'
import { cToF, fmtShort } from '../dates'
import { usePrediction, useStats } from '../hooks'
import { useI18n, type MessageKey } from '../i18n'

export default function Insights({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data: stats } = useStats()
  const { data: pred } = usePrediction()
  if (!stats || !pred) return <main className="page"><p className="muted">{t('common.loading')}</p></main>

  const st = pred.stats
  const unit = me.settings.temp_unit
  const completed = stats.cycles.filter((c) => c.length !== null).slice(0, 12).reverse()
  const temps = stats.temperatures.map((x) => ({ ...x, value: unit === 'F' ? cToF(x.value) : x.value }))
  const days = (n: number) => t(n === 1 ? 'common.day' : 'common.days', { n })

  return (
    <main className="page">
      <h1>{t('insights.title')}</h1>

      <dl className="stat-grid">
        <div className="stat"><dt>{t('insights.avg_cycle')}</dt><dd>{days(Math.round(st.cycle_length))}</dd></div>
        <div className="stat"><dt>{t('insights.avg_period')}</dt><dd>{days(Math.round(st.period_length))}</dd></div>
        <div className="stat"><dt>{t('insights.variation')}</dt><dd>{st.cycle_length_sd === null ? '–' : `± ${st.cycle_length_sd}`}</dd></div>
        <div className="stat"><dt>{t('insights.cycles_tracked')}</dt><dd>{completed.length}</dd></div>
      </dl>
      {st.irregular && <p className="notice">{t('today.irregular')}</p>}

      <section className="panel">
        <h2>{t('insights.cycle_history')}</h2>
        <p className="muted small">{t('insights.cycle_history_desc')}</p>
        {completed.length === 0 ? (
          <p className="muted">{t('insights.no_data')}</p>
        ) : (
          <>
            <BarChart
              ariaLabel={t('insights.cycle_history')}
              unit={t('common.days', { n: '' })}
              average={st.cycles_used ? st.cycle_length : undefined}
              data={completed.map((c) => ({
                label: fmtShort(c.start, locale).split(' ')[1] ?? '',
                value: c.length!,
                title: `${fmtShort(c.start, locale)} : ${days(c.length!)}`,
              }))}
            />
            <details>
              <summary>{t('insights.show_table')}</summary>
              <table className="data-table">
                <thead><tr><th scope="col">{t('insights.start')}</th><th scope="col">{t('insights.length')}</th><th scope="col">{t('calendar.legend.period')}</th></tr></thead>
                <tbody>
                  {stats.cycles.map((c) => (
                    <tr key={c.start}>
                      <td>{fmtShort(c.start, locale)}</td>
                      <td>{c.length === null ? '–' : days(c.length)}</td>
                      <td>{c.period_length === null ? '–' : days(c.period_length)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
        <p><Link to="/periods">{t('calendar.manage_periods')}</Link></p>
      </section>

      <section className="panel">
        <h2>{t('insights.temperature')}</h2>
        {temps.length < 2 ? (
          <p className="muted">{t('insights.no_temperature')}</p>
        ) : (
          <>
            <LineChart
              ariaLabel={t('insights.temperature')}
              unit={`°${unit}`}
              marker={stats.ovulation_date}
              markerLabel={t('insights.ovulation')}
              data={temps.map((x) => ({ x: x.date, value: x.value, title: `${fmtShort(x.date, locale)} : ${x.value.toFixed(2)} °${unit}` }))}
            />
            <details>
              <summary>{t('insights.show_table')}</summary>
              <table className="data-table">
                <thead><tr><th scope="col">{t('insights.date')}</th><th scope="col">°{unit}</th></tr></thead>
                <tbody>{temps.map((x) => <tr key={x.date}><td>{fmtShort(x.date, locale)}</td><td>{x.value.toFixed(2)}</td></tr>)}</tbody>
              </table>
            </details>
          </>
        )}
      </section>

      <section className="panel">
        <h2>{t('insights.symptoms')}</h2>
        {stats.symptoms.length === 0 ? (
          <p className="muted">{t('insights.no_data')}</p>
        ) : (
          <CountBars
            label={(n) => t('insights.times', { n })}
            items={stats.symptoms.slice(0, 8).map(([k, n]) => ({ key: k, label: t(`symptom.${k}` as MessageKey), count: n }))}
          />
        )}
      </section>

      <section className="panel">
        <h2>{t('insights.moods')}</h2>
        {stats.moods.length === 0 ? (
          <p className="muted">{t('insights.no_data')}</p>
        ) : (
          <CountBars
            label={(n) => t('insights.times', { n })}
            items={stats.moods.slice(0, 8).map(([k, n]) => ({ key: k, label: t(`mood.${k}` as MessageKey), count: n }))}
          />
        )}
      </section>
    </main>
  )
}
