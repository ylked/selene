import { ChevronLeft, ChevronRight, Droplet } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router'
import {
  emptyLog, ENERGY, FLOW, MOODS, MUCUS, OVULATION_TEST, PREGNANCY_TEST, SEX, SYMPTOMS,
  type DayLog as DayLogT, type Me,
} from '../api'
import { ChipGroup, RadioChips } from '../components/Chips'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { Skeleton } from '../components/ui'
import { addDays, cToF, fmtLong, fToC } from '../dates'
import { useDeleteLog, useLog, usePrediction, useSaveLog } from '../hooks'
import { useI18n, type MessageKey } from '../i18n'

const ISO = /^\d{4}-\d{2}-\d{2}$/

export default function DayLog({ me }: { me: Me }) {
  const { date = '' } = useParams()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const location = useLocation()
  const { data: pred } = usePrediction()
  const { data: existing, isLoading } = useLog(date)
  const save = useSaveLog(date)
  const del = useDeleteLog(date)
  const [log, setLog] = useState<DayLogT>(emptyLog())
  const [temp, setTemp] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const unit = me.settings.temp_unit
  const ids = { temp: useId(), dist: useId(), notes: useId(), sleep: useId(), weight: useId(), pill: useId() }

  useEffect(() => {
    // keep only the editable fields: the API rejects unknown ones such as `date`
    const base = emptyLog()
    const l = existing ? (Object.fromEntries(Object.keys(base).map((k) => [k, existing[k as keyof DayLogT] ?? base[k as keyof DayLogT]])) as DayLogT) : base
    setLog(l)
    setTemp(l.temperature == null ? '' : (unit === 'F' ? cToF(l.temperature) : l.temperature).toFixed(2).replace('.', locale === 'fr' ? ',' : '.'))
  }, [existing, date, unit, locale])

  useEffect(() => {
    document.title = `${fmtLong(date, locale)} · Selene`
  }, [date, locale])

  const close = () => (location.key === 'default' ? navigate('/', { replace: true }) : navigate(-1))

  if (!ISO.test(date)) return <main className="page"><p role="alert">404</p></main>
  const today = pred?.today
  const canGoNext = today ? date < today : false
  const set = <K extends keyof DayLogT>(k: K, v: DayLogT[K]) => setLog((l) => ({ ...l, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const raw = temp.trim().replace(',', '.')
    const num = raw === '' ? null : Number(raw)
    const temperature = num === null || Number.isNaN(num) ? null : unit === 'F' ? fToC(num) : num
    try {
      await save.mutateAsync({
        ...log,
        temperature,
        temp_disturbed: temperature === null ? null : log.temp_disturbed || null,
        notes: log.notes?.trim() || null,
      })
      close()
    } catch {
      /* shown below */
    }
  }

  return (
    <div className="sheet-page">
      <header className="sheet-bar">
        <button type="button" className="btn-plain" onClick={close}>{t('common.cancel')}</button>
        <h1 className="sheet-title">{t('log.title')}</h1>
        <button type="submit" form="log-form" className="btn-plain strong" disabled={save.isPending || isLoading}>
          {save.isPending ? t('common.saving') : t('common.save')}
        </button>
      </header>

      <main className="sheet-body">
        <div className="day-switch">
          <button type="button" className="icon-btn" aria-label={t('log.prev_day')} onClick={() => navigate(`/log/${addDays(date, -1)}`, { replace: true })}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <p className="label" aria-live="polite">{fmtLong(date, locale)}</p>
          <button type="button" className="icon-btn" aria-label={t('log.next_day')} disabled={!canGoNext} style={{ visibility: canGoNext ? 'visible' : 'hidden' }}
            onClick={() => navigate(`/log/${addDays(date, 1)}`, { replace: true })}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>

        {isLoading ? (
          <>
            <Skeleton height={130} />
            <Skeleton height={200} />
            <Skeleton height={160} />
          </>
        ) : (
          <form id="log-form" onSubmit={submit} className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }} aria-label={t('log.title')}>
            <div className="form-card">
              <fieldset className="chips">
                <legend>{t('log.flow')}</legend>
                <div className="chip-list">
                  {([null, ...FLOW] as (string | null)[]).map((o) => {
                    const id = `flow-${o ?? 'none'}`
                    return (
                      <span key={id} className={`chip${o === null ? ' chip-none' : ''}`}>
                        <input type="radio" id={id} name="flow" checked={log.flow === o} onChange={() => set('flow', o)} />
                        <label htmlFor={id}>
                          {o && <Droplets n={FLOW.indexOf(o as (typeof FLOW)[number])} />}
                          {o === null ? t('common.none') : t(`flow.${o}` as MessageKey)}
                        </label>
                      </span>
                    )
                  })}
                </div>
              </fieldset>
              <p className="hint">{t('log.flow_hint')}</p>
            </div>

            <div className="form-card">
              <ChipGroup legend={t('log.symptoms')} name="symptoms" prefix="symptom" options={SYMPTOMS} value={log.symptoms} onChange={(v) => set('symptoms', v)} />
            </div>
            <div className="form-card">
              <ChipGroup legend={t('log.moods')} name="moods" prefix="mood" options={MOODS} value={log.moods} onChange={(v) => set('moods', v)} />
              <RadioChips legend={t('log.energy')} name="energy" prefix="energy" options={ENERGY} value={log.energy} onChange={(v) => set('energy', v)} />
            </div>

            <div className="form-card">
              <h2 className="field-label" style={{ fontSize: '1.25rem' }}>{t('log.fertility_signs')}</h2>
              <RadioChips className="teal" legend={t('log.mucus')} name="mucus" prefix="mucus" options={MUCUS} value={log.mucus} onChange={(v) => set('mucus', v)} />
              <p className="hint">{t('log.mucus_hint')}</p>

              <div className="field">
                <label htmlFor={ids.temp}>{t('log.temperature')}</label>
                <div className="temp-input">
                  <input
                    id={ids.temp} name="temperature" type="text" inputMode="decimal" autoComplete="off" aria-describedby={`${ids.temp}-h`}
                    pattern={unit === 'F' ? '^(9[3-9]|10[0-9])([.,][0-9]{1,2})?$' : '^(3[4-9]|4[0-2])([.,][0-9]{1,2})?$'}
                    placeholder={unit === 'F' ? '97.70' : locale === 'fr' ? '36,50' : '36.50'} value={temp} onChange={(e) => setTemp(e.target.value)}
                  />
                  <span className="muted" aria-hidden="true">°{unit}</span>
                </div>
                <p className="hint" id={`${ids.temp}-h`}>{t('log.temp_hint')}</p>
              </div>
              {temp.trim() !== '' && (
                <div className="inline-row">
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <label htmlFor={ids.dist}>{t('log.temp_disturbed')}</label>
                    <span className="hint" id={`${ids.dist}-h`}>{t('log.temp_disturbed_hint')}</span>
                  </span>
                  <input id={ids.dist} type="checkbox" role="switch" {...({ switch: '' } as object)} aria-describedby={`${ids.dist}-h`}
                    checked={!!log.temp_disturbed} onChange={(e) => set('temp_disturbed', e.target.checked)} />
                </div>
              )}

              <RadioChips className="teal" legend={t('log.ovulation_test')} name="ovulation_test" prefix="test" options={OVULATION_TEST} value={log.ovulation_test} onChange={(v) => set('ovulation_test', v)} />
              <p className="hint">{t('log.ovulation_test_hint')}</p>
            </div>

            {me.settings.track_pill && (
              <div className="form-card">
                <div className="inline-row">
                  <label htmlFor={ids.pill} className="field-label">{t('log.pill')}</label>
                  <input id={ids.pill} type="checkbox" role="switch" {...({ switch: '' } as object)} checked={!!log.pill_taken} onChange={(e) => set('pill_taken', e.target.checked)} />
                </div>
              </div>
            )}

            <details className="form-card more" open={!!(log.sex || log.pregnancy_test || log.sleep_hours || log.weight)}>
              <summary>{t('log.more')}<ChevronRight aria-hidden="true" size={18} /></summary>
              <RadioChips legend={t('log.sex')} name="sex" prefix="sex" options={SEX} value={log.sex} onChange={(v) => set('sex', v)} />
              <RadioChips legend={t('log.pregnancy_test')} name="pregnancy_test" prefix="test" options={PREGNANCY_TEST} value={log.pregnancy_test} onChange={(v) => set('pregnancy_test', v)} />
              <div className="field">
                <label htmlFor={ids.sleep}>{t('log.sleep')}</label>
                <input id={ids.sleep} type="number" inputMode="decimal" min={0} max={24} step={0.5}
                  value={log.sleep_hours ?? ''} onChange={(e) => set('sleep_hours', e.target.value === '' ? null : Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor={ids.weight}>{t('log.weight')}</label>
                <input id={ids.weight} type="number" inputMode="decimal" min={20} max={400} step={0.1}
                  value={log.weight ?? ''} onChange={(e) => set('weight', e.target.value === '' ? null : Number(e.target.value))} />
              </div>
            </details>

            <div className="form-card field">
              <label htmlFor={ids.notes}>{t('log.notes')}</label>
              <textarea id={ids.notes} name="notes" rows={3} maxLength={2000} value={log.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
            </div>

            {save.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: save.error.message })}</p>}

            {existing && (
              <div className="list">
                <button type="button" className="row row-danger" onClick={() => setConfirmDelete(true)}>
                  <span className="row-body"><span className="row-title">{t('log.delete')}</span></span>
                </button>
              </div>
            )}
          </form>
        )}
      </main>

      <ConfirmDialog
        open={confirmDelete}
        title={t('log.delete_confirm')}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false)
          await del.mutateAsync()
          close()
        }}
      />
    </div>
  )
}

/** 1–3 drops for light → heavy; spotting shows one small drop. */
function Droplets({ n }: { n: number }) {
  const count = Math.max(1, n)
  return (
    <span aria-hidden="true" style={{ display: 'inline-flex', gap: 0 }}>
      {Array.from({ length: count }, (_, i) => (
        <Droplet key={i} size={n === 0 ? 12 : 15} />
      ))}
    </span>
  )
}
