import { ChevronRight, Minus, Plus } from 'lucide-react'
import { useEffect, useId, useRef, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useI18n } from '../i18n'

let firstPage = true

/** Large title header. After an in-app navigation, focus moves to the title so screen readers announce the
 *  new page and keyboard users keep a logical position. */
export function PageTop({ title, eyebrow, action }: { title: string; eyebrow?: ReactNode; action?: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    document.title = `${title} · Selene`
    if (firstPage) firstPage = false
    else ref.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <header className="page-top">
      {eyebrow && <p className="eyebrow">{eyebrow}</p>}
      <div className="page-top-row">
        <h1 className="large-title" ref={ref} tabIndex={-1}>
          {title}
        </h1>
        {action}
      </div>
    </header>
  )
}

export function Section({ title, action, foot, children, id }: { title?: string; action?: ReactNode; foot?: ReactNode; children: ReactNode; id?: string }) {
  const hid = useId()
  return (
    <section className="section" aria-labelledby={title ? (id ?? hid) : undefined}>
      {title && (
        <div className="section-head">
          <h2 className="section-title" id={id ?? hid}>{title}</h2>
          {action}
        </div>
      )}
      {children}
      {foot && <p className="section-foot">{foot}</p>}
    </section>
  )
}

export function Group({ label, foot, children }: { label?: string; foot?: ReactNode; children: ReactNode }) {
  const id = useId()
  return (
    <section className="section" aria-labelledby={label ? id : undefined}>
      {label && <h2 className="group-label" id={id}>{label}</h2>}
      <div className="list">{children}</div>
      {foot && <p className="section-foot">{foot}</p>}
    </section>
  )
}

type RowProps = {
  title: ReactNode
  sub?: ReactNode
  value?: ReactNode
  icon?: ReactNode
  iconTone?: 'teal' | 'gray' | 'blue' | 'amber' | 'green'
  tone?: 'danger' | 'accent'
}

function RowInner({ title, sub, value, icon, iconTone, chevron }: RowProps & { chevron?: boolean }) {
  return (
    <>
      {icon && <span className={`row-icon ${iconTone ?? ''}`} aria-hidden="true">{icon}</span>}
      <span className="row-body">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      {value !== undefined && <span className="row-value">{value}</span>}
      {chevron && <ChevronRight className="row-chevron" aria-hidden="true" />}
    </>
  )
}

export function LinkRow({ to, ...p }: RowProps & { to: string }) {
  return (
    <Link className={`row ${p.tone ? `row-${p.tone}` : ''}`} to={to} viewTransition>
      <RowInner {...p} chevron />
    </Link>
  )
}

export function ButtonRow({ onClick, disabled, ...p }: RowProps & { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className={`row ${p.tone ? `row-${p.tone}` : ''}`} onClick={onClick} disabled={disabled}>
      <RowInner {...p} />
    </button>
  )
}

export function Row(p: RowProps & { children?: ReactNode }) {
  return (
    <div className={`row ${p.tone ? `row-${p.tone}` : ''}`}>
      <RowInner {...p} />
      {p.children}
    </div>
  )
}

/** A list row with a native switch (`<input type="checkbox" switch>`; styled fallback where unsupported). */
export function SwitchRow({ label, sub, checked, onChange, icon, iconTone }: { label: string; sub?: string; checked: boolean; onChange: (v: boolean) => void } & Pick<RowProps, 'icon' | 'iconTone'>) {
  const id = useId()
  return (
    <div className="row">
      {icon && <span className={`row-icon ${iconTone ?? ''}`} aria-hidden="true">{icon}</span>}
      <span className="row-body">
        <label className="row-title" htmlFor={id}>{label}</label>
        {sub && <span className="row-sub" id={`${id}-d`}>{sub}</span>}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        {...({ switch: '' } as object)}
        checked={checked}
        aria-describedby={sub ? `${id}-d` : undefined}
        onChange={(e) => onChange(e.target.checked)}
      />
    </div>
  )
}

/** iOS-style segmented control built on native radios. */
export function Segmented<V extends string>({ legend, options, value, onChange, label }: { legend: string; options: readonly V[]; value: V | null; onChange: (v: V) => void; label: (v: V) => string }) {
  const id = useId()
  return (
    <fieldset className="segmented">
      <legend>{legend}</legend>
      {options.map((o) => (
        <span key={o} style={{ display: 'contents' }}>
          <input type="radio" id={`${id}-${o}`} name={id} value={o} checked={value === o} onChange={() => onChange(o)} />
          <label htmlFor={`${id}-${o}`}>{label(o)}</label>
        </span>
      ))}
    </fieldset>
  )
}

export function Stepper({ value, min, max, onChange, label, unit }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string; unit?: string }) {
  const { t } = useI18n()
  const id = useId()
  return (
    <div className="stepper" role="group" aria-labelledby={id}>
      <span id={id} className="visually-hidden">{label}</span>
      <button type="button" className="icon-btn" aria-label={`${t('common.decrease')} (${label})`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}>
        <Minus aria-hidden="true" />
      </button>
      <output aria-live="polite">
        {value}
        {unit && <span className="visually-hidden"> {unit}</span>}
      </output>
      <button type="button" className="icon-btn" aria-label={`${t('common.increase')} (${label})`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}>
        <Plus aria-hidden="true" />
      </button>
    </div>
  )
}

export function Skeleton({ height, radius }: { height: number; radius?: number }) {
  return <div className="skeleton" aria-hidden="true" style={{ blockSize: height, borderRadius: radius }} />
}

export function PageSkeleton() {
  const { t } = useI18n()
  return (
    <main className="page" aria-busy="true">
      <span className="visually-hidden" role="status">{t('common.loading')}</span>
      <Skeleton height={56} radius={12} />
      <Skeleton height={320} radius={28} />
      <Skeleton height={120} />
      <Skeleton height={90} />
    </main>
  )
}
