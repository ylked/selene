import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import type { Finding, Me, Pattern } from '../api'
import { BarChart, CountBars, LineChart } from '../components/Charts'
import { PageSkeleton, PageTop, Section } from '../components/ui'
import { ViewSwitcher } from '../components/ViewSwitcher'
import { useViewing } from '../viewing'
import { cToF, fmt } from '../dates'
import { useInsights, usePrediction, useStats } from '../hooks'
import { fmtNum, useI18n, type MessageKey, type T } from '../i18n'

export default function Insights({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data: stats } = useStats()
  const { data: pred } = usePrediction()
  const { data: insights } = useInsights()
  const { subject } = useViewing()
  if (!stats || !pred) return <PageSkeleton />

  const s = pred.stats
  const unit = me.settings.temp_unit
  const conv = (c: number) => (unit === 'F' ? cToF(c) : c)
  const short = (d: string) => fmt(d, locale, { day: 'numeric', month: 'short' })
  const days = (n: number) => t('common.d', { n: fmtNum(n, locale) })
  const complete = stats.cycles.filter((c) => c.length !== null).slice(0, 12).reverse()
  const hormonal = me.settings.hormonal_contraception

  return (
    <main className="page">
      <PageTop title={t('insights.title')} eyebrow={subject ? t('share.cycle_of', { name: subject.name }) : undefined} />
      <ViewSwitcher tracksCycle={me.settings.tracks_cycle} />

      <div className="tiles">
        <Tile label={t('insights.avg_cycle')} value={fmtNum(s.cycle_length, locale)} unit={t('common.d', { n: '' }).trim()}
          sub={s.cycles_used ? `${s.cycle_length_sd != null ? `± ${fmtNum(s.cycle_length_sd, locale)} · ` : ''}${t('insights.last_n', { n: s.cycles_used })}` : t('insights.no_data')} />
        <Tile label={t('insights.avg_period')} value={fmtNum(s.period_length, locale)} unit={t('common.d', { n: '' }).trim()} />
        <Tile label={t('insights.variation')} value={s.variation != null ? String(s.variation) : '–'} unit={s.variation != null ? t('common.d', { n: '' }).trim() : ''} sub={t('insights.variation_sub')} />
        {!hormonal && (
          <Tile label={t('insights.luteal')} value={String(pred.luteal_used)} unit={t('common.d', { n: '' }).trim()}
            sub={pred.luteal_source === 'personal' ? t('insights.luteal_sub_personal', { n: s.luteal_cycles }) : t('insights.luteal_sub_default')} />
        )}
      </div>

      <Section title={t('insights.health')} foot={hormonal ? undefined : t('insights.health_source')}>
        <div className="list">
          {hormonal ? (
            <p className="finding"><Info className="finding-icon" aria-hidden="true" /><span className="finding-text">{t('insights.health_hormonal')}</span></p>
          ) : (
            <>
              {insights?.health.map((f) => <FindingRow key={f.topic} f={f} t={t} locale={locale} />)}
              {s.cycles_used < 3 && (
                <p className="finding"><Info className="finding-icon" aria-hidden="true" /><span className="finding-text">{t('insights.health_need')}</span></p>
              )}
            </>
          )}
        </div>
        {!hormonal && insights?.health.some((f) => f.status !== 'normal') && <p className="section-foot">{t('insights.health_advice')}</p>}
      </Section>

      <Section title={t('insights.patterns')} foot={t('insights.patterns_desc')}>
        <div className="list">
          {insights && insights.patterns.length > 0 ? (
            insights.patterns.slice(0, 8).map((p) => <PatternRow key={p.kind + p.key} p={p} t={t} />)
          ) : (
            <p className="finding"><Info className="finding-icon" aria-hidden="true" /><span className="finding-text">{t('insights.patterns_empty')}</span></p>
          )}
        </div>
      </Section>

      <Section title={t('insights.cycle_history')} foot={t('insights.cycle_history_desc')}>
        <div className="card">
          {complete.length === 0 ? (
            <p className="muted">{t('insights.no_data')}</p>
          ) : (
            <>
              <BarChart
                ariaLabel={t('insights.cycle_history')}
                band={[24, 38]}
                bandLabel="24–38"
                data={complete.map((c) => ({
                  label: fmt(c.start, locale, { month: 'narrow' }),
                  value: c.length!,
                  muted: c.excluded,
                  title: `${short(c.start)} · ${days(c.length!)}${c.excluded ? ` · ${t('insights.excluded')}` : ''}`,
                }))}
              />
              {complete.some((c) => c.excluded) && <p className="hint">{t('insights.excluded_hint')}</p>}
              <details className="chart-table">
                <summary>{t('insights.show_table')}</summary>
                <table>
                  <thead>
                    <tr><th scope="col">{t('insights.start')}</th><th scope="col">{t('insights.length')}</th><th scope="col">{t('insights.period_len')}</th><th scope="col">{t('insights.ovulation')}</th></tr>
                  </thead>
                  <tbody>
                    {stats.cycles.map((c) => (
                      <tr key={c.start}>
                        <td>{fmt(c.start, locale, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                        <td>{c.length ? days(c.length) : '…'}{c.excluded ? ` (${t('insights.excluded')})` : ''}</td>
                        <td>{c.period_length ? days(c.period_length) : '–'}</td>
                        <td>{c.ovulation ? short(c.ovulation) : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          )}
        </div>
      </Section>

      {!hormonal && (
        <Section title={t('insights.temperature')} foot={t('insights.temperature_desc')}>
          <div className="card">
            {stats.temperatures.length < 2 ? (
              <p className="muted">{t('insights.no_temperature')}</p>
            ) : (
              <>
                <LineChart
                  ariaLabel={t('insights.temperature')}
                  marker={stats.ovulation_date}
                  markerLabel={t('insights.ovulation')}
                  reference={stats.coverline != null ? conv(stats.coverline) : null}
                  referenceLabel={t('insights.coverline')}
                  data={stats.temperatures.map((p) => ({
                    x: p.date,
                    value: conv(p.value),
                    muted: p.disturbed,
                    title: `${short(p.date)} · ${fmtNum(conv(p.value), locale, 2)} °${unit}${p.disturbed ? ` · ${t('insights.disturbed')}` : ''}`,
                  }))}
                />
                <details className="chart-table">
                  <summary>{t('insights.show_table')}</summary>
                  <table>
                    <thead><tr><th scope="col">{t('insights.date')}</th><th scope="col">°{unit}</th></tr></thead>
                    <tbody>
                      {stats.temperatures.map((p) => (
                        <tr key={p.date}><td>{short(p.date)}</td><td>{fmtNum(conv(p.value), locale, 2)}{p.disturbed ? ` (${t('insights.disturbed')})` : ''}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </>
            )}
          </div>
        </Section>
      )}

      <Section title={t('insights.symptoms')}>
        <div className="card">
          {stats.symptoms.length === 0 ? <p className="muted">{t('insights.no_data')}</p> : (
            <CountBars label={(n) => t('insights.times', { n })}
              items={stats.symptoms.slice(0, 8).map(([k, n]) => ({ key: k, label: t(`symptom.${k}` as MessageKey), count: n }))} />
          )}
        </div>
      </Section>

      <Section title={t('insights.moods')}>
        <div className="card">
          {stats.moods.length === 0 ? <p className="muted">{t('insights.no_data')}</p> : (
            <CountBars label={(n) => t('insights.times', { n })}
              items={stats.moods.slice(0, 8).map(([k, n]) => ({ key: k, label: t(`mood.${k}` as MessageKey), count: n }))} />
          )}
        </div>
      </Section>
    </main>
  )
}

function Tile({ label, value, unit, sub }: { label: string; value: string; unit?: string; sub?: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}{unit && <small>{unit}</small>}</span>
      {sub && <span className="tile-sub">{sub}</span>}
    </div>
  )
}

function FindingRow({ f, t, locale }: { f: Finding; t: T; locale: 'fr' | 'en' }) {
  const v = f.value == null ? '' : fmtNum(f.value, locale)
  const Icon = f.status === 'normal' ? CircleCheck : f.status === 'borderline' ? Info : CircleAlert
  return (
    <div className={`finding ${f.status}`}>
      <Icon className="finding-icon" aria-hidden="true" />
      <div>
        <p className="finding-title">{t(`finding.${f.topic}.${f.code}` as MessageKey, { v })}</p>
        <p className="finding-text">{t(`finding.${f.topic}.${f.code}.text` as MessageKey, { v })}</p>
      </div>
    </div>
  )
}

function PatternRow({ p, t }: { p: Pattern; t: T }) {
  const key = `pattern.${p.anchor}${p.lo === p.hi ? '_one' : ''}` as MessageKey
  return (
    <div className="row">
      <span className="row-body">
        <span className="row-title">{t(`${p.kind}.${p.key}` as MessageKey)}</span>
        <span className="row-sub">{t(key, { lo: p.lo, hi: p.hi })}</span>
      </span>
      <span className="row-value small">{t('pattern.count', { k: p.cycles_with, n: p.cycles_tracked })}</span>
    </div>
  )
}
