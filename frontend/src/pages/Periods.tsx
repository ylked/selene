import { Droplet, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'

const PAGE = 12
import type { Period } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { PageTop } from '../components/ui'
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
  const [shown, setShown] = useState(PAGE)
  const today = pred?.today ?? ''
  const fmtD = (d: string) => fmt(d, locale, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <main className="page">
      <PageTop
        title={t('periods.title')}
        action={
          <button type="button" className="icon-btn filled" aria-label={t('periods.add')} onClick={() => setEditing({ start_date: today, end_date: null })}>
            <Plus aria-hidden="true" />
          </button>
        }
      />
      {del.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: del.error.message })}</p>}
      {periods && periods.length === 0 && <p className="muted">{t('periods.empty')}</p>}
      {periods && periods.length > 0 && (
        <div className="list">
          {/* newest first (the API order); each row shows the cycle it started */}
          {periods.slice(0, shown).map((p, i) => (
            <div className="row" key={p.id}>
              <span className="row-icon" aria-hidden="true"><Droplet /></span>
              <span className="row-body">
                <span className="row-title">{fmtD(p.start_date)}</span>
                <span className="row-sub">
                  {p.end_date ? `${fmt(p.end_date, locale, { day: 'numeric', month: 'short' })} · ${t('common.days', { n: diffDays(p.end_date, p.start_date) + 1 })}` : t('periods.ongoing')}
                  {i > 0 && ` · ${t('periods.cycle_of', { n: diffDays(periods[i - 1].start_date, p.start_date) })}`}
                </span>
              </span>
              <button type="button" className="icon-btn" aria-label={`${t('common.edit')} ${fmtD(p.start_date)}`} onClick={() => setEditing(p)}>
                <Pencil aria-hidden="true" size={19} />
              </button>
              <button type="button" className="icon-btn" aria-label={`${t('common.delete')} ${fmtD(p.start_date)}`} onClick={() => setDeleting(p)}>
                <Trash2 aria-hidden="true" size={19} />
              </button>
            </div>
          ))}
        </div>
      )}
      {periods && periods.length > shown && (
        <button type="button" className="btn btn-tinted" onClick={() => setShown((n) => n + PAGE)}>
          {t('periods.more', { n: Math.min(PAGE, periods.length - shown) })}
        </button>
      )}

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
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="field">
            <label htmlFor="p-start">{t('periods.start')}</label>
            <input id="p-start" type="date" required max={today} value={editing?.start_date ?? ''}
              onChange={(e) => setEditing((x) => ({ ...x, start_date: e.target.value }))} />
          </div>
          {/* a switch, because a native date field cannot be emptied on iOS */}
          <div className="inline-row">
            <label htmlFor="p-ongoing">{t('periods.ongoing_switch')}</label>
            <input id="p-ongoing" type="checkbox" role="switch" {...({ switch: '' } as object)} checked={!editing?.end_date}
              onChange={(e) => setEditing((x) => ({ ...x, end_date: e.target.checked ? null : (x?.start_date && x.start_date > today ? x.start_date : today) }))} />
          </div>
          {editing?.end_date && (
            <div className="field">
              <label htmlFor="p-end">{t('periods.end')}</label>
              <input id="p-end" type="date" required min={editing.start_date} max={today} value={editing.end_date}
                onChange={(e) => e.target.value && setEditing((x) => ({ ...x, end_date: e.target.value }))} />
            </div>
          )}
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
