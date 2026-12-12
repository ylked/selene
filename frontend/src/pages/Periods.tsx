import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { Period } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { diffDays, fmt } from '../dates'
import { useDeletePeriod, usePeriods, usePrediction, useSavePeriod } from '../hooks'
import { useI18n } from '../i18n'

export default function Periods() {
  const { t, locale } = useI18n()
  const { data: periods } = usePeriods()
  const { data: pred } = usePrediction()
  const save = useSavePeriod()
  const del = useDeletePeriod()
  const [editing, setEditing] = useState<Partial<Period> | null>(null)
  const [deleting, setDeleting] = useState<Period | null>(null)
  const today = pred?.today ?? ''
  const fmtD = (d: string) => fmt(d, locale, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <main className="page">
      <h1>{t('periods.title')}</h1>
      <p>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ start_date: today, end_date: null })}>
          {t('periods.add')}
        </button>
      </p>
      {del.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: del.error.message })}</p>}
      {periods && periods.length === 0 && <p className="muted">{t('periods.empty')}</p>}
      <ul className="period-list">
        {periods?.map((p) => (
          <li key={p.id}>
            <span>
              <strong>{fmtD(p.start_date)}</strong>
              {' – '}
              {p.end_date ? fmtD(p.end_date) : <em>{t('periods.ongoing')}</em>}
              {p.end_date && <span className="muted"> · {t('common.days', { n: diffDays(p.end_date, p.start_date) + 1 })}</span>}
            </span>
            <span className="row-actions">
              <button type="button" className="icon-btn" aria-label={`${t('common.edit')} ${fmtD(p.start_date)}`} onClick={() => setEditing(p)}>
                <Pencil aria-hidden="true" size={18} />
              </button>
              <button type="button" className="icon-btn" aria-label={`${t('common.delete')} ${fmtD(p.start_date)}`} onClick={() => setDeleting(p)}>
                <Trash2 aria-hidden="true" size={18} />
              </button>
            </span>
          </li>
        ))}
      </ul>

      <ConfirmDialog
        open={editing !== null}
        title={editing?.id ? t('periods.edit') : t('periods.add')}
        confirmLabel={t('common.save')}
        confirmDisabled={!editing?.start_date}
        onClose={() => setEditing(null)}
        onConfirm={() => {
          if (editing?.start_date) {
            save.mutate({ id: editing.id, start_date: editing.start_date, end_date: editing.end_date || null })
          }
          setEditing(null)
        }}
      >
        <div className="stack">
          <div className="field">
            <label htmlFor="p-start">{t('periods.start')}</label>
            <input id="p-start" type="date" required max={today} value={editing?.start_date ?? ''}
              onChange={(e) => setEditing((x) => ({ ...x, start_date: e.target.value }))} />
          </div>
          <div className="field">
            <label htmlFor="p-end">{t('periods.end')} <span className="muted">({t('common.optional')})</span></label>
            <input id="p-end" type="date" min={editing?.start_date} max={today} value={editing?.end_date ?? ''}
              onChange={(e) => setEditing((x) => ({ ...x, end_date: e.target.value || null }))} />
          </div>
        </div>
      </ConfirmDialog>
      {save.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: save.error.message })}</p>}

      <ConfirmDialog
        open={deleting !== null}
        title={t('periods.delete_confirm')}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) del.mutate(deleting.id)
          setDeleting(null)
        }}
      >
        {deleting && <p>{fmtD(deleting.start_date)}</p>}
      </ConfirmDialog>
    </main>
  )
}
