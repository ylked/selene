import { useEffect, useId, useRef, type ReactNode } from 'react'
import { useI18n } from '../i18n'

type Props = {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel: string
  danger?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
  onClose: () => void
}

/** Native modal <dialog>: focus containment, Esc, backdrop and focus return come from the browser. */
export function ConfirmDialog({ open, title, children, confirmLabel, danger, confirmDisabled, onConfirm, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const { t } = useI18n()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={(e) => {
        const value = e.currentTarget.returnValue
        e.currentTarget.returnValue = ''
        if (value === 'confirm') onConfirm()
        else onClose()
      }}
      {...({ closedby: 'any' } as object)}
    >
      <form method="dialog">
        <h1 id={titleId}>{title}</h1>
        {children}
        <div className="dialog-actions">
          <button value="cancel" className="btn" formNoValidate autoFocus>
            {t('common.cancel')}
          </button>
          <button value="confirm" className={danger ? 'btn btn-danger' : 'btn btn-primary'} disabled={confirmDisabled}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </dialog>
  )
}
