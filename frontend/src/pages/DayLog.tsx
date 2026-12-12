import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import {
  emptyLog, ENERGY, FLOW, MOODS, MUCUS, OVULATION_TEST, PREGNANCY_TEST, SEX, SYMPTOMS,
  type DayLog as DayLogT, type Me,
} from '../api'
import { ChipGroup, RadioChips } from '../components/Chips'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { addDays, cToF, fmtLong, fToC } from '../dates'
import { useDeleteLog, useLog, usePrediction, useSaveLog } from '../hooks'
import { useI18n } from '../i18n'

const ISO = /^\d{4}-\d{2}-\d{2}$/

export default function DayLog({ me }: { me: Me }) {
  const { date = '' } = useParams()
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { data: pred } = usePrediction()
  const { data: existing, isLoading } = useLog(date)
  const save = useSaveLog(date)
  const del = useDeleteLog(date)
  const [log, setLog] = useState<DayLogT>(emptyLog())
  const [temp, setTemp] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [status, setStatus] = useState('')
  const unit = me.settings.temp_unit

  useEffect(() => {
    const l = existing ? { ...emptyLog(), ...existing } : emptyLog()
    setLog(l)
    setTemp(l.temperature == null ? '' : String(unit === 'F' ? cToF(l.temperature) : l.temperature))
    setStatus('')
  }, [existing, date, unit])

  if (!ISO.test(date)) return <main className="page"><p role="alert">404</p></main>
  const today = pred?.today
  const canGoNext = today ? addDays(date, 1) <= addDays(today, 1) : false
  const set = <K extends keyof DayLogT>(k: K, v: DayLogT[K]) => setLog((l) => ({ ...l, [k]: v }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const raw = temp.trim().replace(',', '.')
    const num = raw === '' ? null : Number(raw)
    const temperature = num === null || Number.isNaN(num) ? null : unit === 'F' ? fToC(num) : num
    try {
      await save.mutateAsync({ ...log, temperature, notes: log.notes?.trim() || null })
      setStatus(t('common.saved'))
      navigate(-1)
    } catch {
      /* shown below */
    }
  }

  return (
    <main className="page">
      <header className="cal-header">
        <Link className="icon-btn" to={`/log/${addDays(date, -1)}`} aria-label={t('log.prev_day')} replace>
          <ChevronLeft aria-hidden="true" />
        </Link>
        <h1>{fmtLong(date, locale)}</h1>
        {canGoNext ? (
          <Link className="icon-btn" to={`/log/${addDays(date, 1)}`} aria-label={t('log.next_day')} replace>
            <ChevronRight aria-hidden="true" />
          </Link>
        ) : (
          <span className="icon-btn" aria-hidden="true" />
        )}
      </header>

      {isLoading ? (
        <p className="muted">{t('common.loading')}</p>
      ) : (
        <form onSubmit={submit} className="stack log-form" aria-label={t('log.title')}>
          <RadioChips legend={t('log.flow')} name="flow" prefix="flow" options={FLOW} value={log.flow} onChange={(v) => set('flow', v)} />
          <p className="muted small hint">{t('log.flow_hint')}</p>
          <ChipGroup legend={t('log.symptoms')} name="symptoms" prefix="symptom" options={SYMPTOMS} value={log.symptoms} onChange={(v) => set('symptoms', v)} />
          <ChipGroup legend={t('log.moods')} name="moods" prefix="mood" options={MOODS} value={log.moods} onChange={(v) => set('moods', v)} />
          <RadioChips legend={t('log.energy')} name="energy" prefix="energy" options={ENERGY} value={log.energy} onChange={(v) => set('energy', v)} />
          <RadioChips legend={t('log.mucus')} name="mucus" prefix="mucus" options={MUCUS} value={log.mucus} onChange={(v) => set('mucus', v)} />

          <div className="field">
            <label htmlFor="temp">{t('log.temperature')} (°{unit})</label>
            <input
              id="temp" name="temperature" type="text" inputMode="decimal" autoComplete="off"
              pattern={unit === 'F' ? '^(9[3-9]|10[0-9])([.,][0-9]{1,2})?$' : '^(3[4-9]|4[0-2])([.,][0-9]{1,2})?$'}
              placeholder={unit === 'F' ? '97.70' : '36.50'} value={temp} onChange={(e) => setTemp(e.target.value)}
            />
          </div>

          {me.settings.track_pill && (
            <span className="inline-check">
              <input id="pill" type="checkbox" checked={!!log.pill_taken} onChange={(e) => set('pill_taken', e.target.checked)} />
              <label htmlFor="pill">{t('log.pill')}</label>
            </span>
          )}

          <details className="more">
            <summary>{t('log.more')}</summary>
            <div className="stack">
              <RadioChips legend={t('log.sex')} name="sex" prefix="sex" options={SEX} value={log.sex} onChange={(v) => set('sex', v)} />
              <RadioChips legend={t('log.ovulation_test')} name="ovulation_test" prefix="test" options={OVULATION_TEST} value={log.ovulation_test} onChange={(v) => set('ovulation_test', v)} />
              <RadioChips legend={t('log.pregnancy_test')} name="pregnancy_test" prefix="test" options={PREGNANCY_TEST} value={log.pregnancy_test} onChange={(v) => set('pregnancy_test', v)} />
              <div className="field">
                <label htmlFor="sleep">{t('log.sleep')}</label>
                <input id="sleep" type="number" inputMode="decimal" min={0} max={24} step={0.5}
                  value={log.sleep_hours ?? ''} onChange={(e) => set('sleep_hours', e.target.value === '' ? null : Number(e.target.value))} />
              </div>
              <div className="field">
                <label htmlFor="weight">{t('log.weight')}</label>
                <input id="weight" type="number" inputMode="decimal" min={20} max={400} step={0.1}
                  value={log.weight ?? ''} onChange={(e) => set('weight', e.target.value === '' ? null : Number(e.target.value))} />
              </div>
            </div>
          </details>

          <div className="field">
            <label htmlFor="notes">{t('log.notes')}</label>
            <textarea id="notes" name="notes" rows={3} maxLength={2000} value={log.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
          </div>

          {save.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: save.error.message })}</p>}
          <p role="status" className="visually-hidden">{status}</p>

          <div className="form-actions">
            {existing && (
              <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
                <Trash2 aria-hidden="true" size={18} /> {t('log.delete')}
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={save.isPending}>
              {save.isPending ? t('common.saving') : t('common.save')}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={t('log.delete_confirm')}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          setConfirmDelete(false)
          await del.mutateAsync()
          navigate(-1)
        }}
      />
    </main>
  )
}
