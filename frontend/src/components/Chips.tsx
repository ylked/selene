import { useId } from 'react'
import { useI18n, type MessageKey } from '../i18n'

type Props<V extends string> = {
  legend: string
  className?: string
  options: readonly V[]
  prefix: string
  name: string
}

/** Multi-select: native checkboxes styled as chips. */
export function ChipGroup<V extends string>({
  legend, options, prefix, name, value, onChange, className,
}: Props<V> & { value: string[]; onChange: (v: string[]) => void }) {
  const { t } = useI18n()
  const id = useId()
  return (
    <fieldset className={`chips ${className ?? ''}`}>
      <legend>{legend}</legend>
      <div className="chip-list">
        {options.map((o) => (
          <span key={o} className="chip">
            <input
              type="checkbox"
              id={`${id}-${o}`}
              name={name}
              value={o}
              checked={value.includes(o)}
              onChange={(e) => onChange(e.target.checked ? [...value, o] : value.filter((x) => x !== o))}
            />
            <label htmlFor={`${id}-${o}`}>{t(`${prefix}.${o}` as MessageKey)}</label>
          </span>
        ))}
      </div>
    </fieldset>
  )
}

/** Single-select: native radios styled as chips, with an explicit "none" choice. */
export function RadioChips<V extends string>({
  legend, options, prefix, name, value, onChange, allowNone = true, className,
}: Props<V> & { value: string | null; onChange: (v: V | null) => void; allowNone?: boolean }) {
  const { t } = useI18n()
  const id = useId()
  const all: (V | null)[] = allowNone ? [null, ...options] : [...options]
  return (
    <fieldset className={`chips ${className ?? ''}`}>
      <legend>{legend}</legend>
      <div className="chip-list">
        {all.map((o) => (
          <span key={o ?? '_none'} className={`chip${o === null ? ' chip-none' : ''}`}>
            <input
              type="radio"
              id={`${id}-${o ?? 'none'}`}
              name={name}
              value={o ?? ''}
              checked={value === o}
              onChange={() => onChange(o)}
            />
            <label htmlFor={`${id}-${o ?? 'none'}`}>{o === null ? t('common.none') : t(`${prefix}.${o}` as MessageKey)}</label>
          </span>
        ))}
      </div>
    </fieldset>
  )
}
