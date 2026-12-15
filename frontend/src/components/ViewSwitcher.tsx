import { useId } from 'react'
import { useI18n } from '../i18n'
import { useViewing } from '../viewing'
import { Segmented } from './ui'

/** "Me | Alice" switch shown on the tracking pages when more than one cycle can be viewed. */
export function ViewSwitcher({ tracksCycle }: { tracksCycle: boolean }) {
  const { t } = useI18n()
  const { subject, received, setViewing } = useViewing()
  const id = useId()
  const options = [...(tracksCycle ? [{ id: 'me', name: t('share.me') }] : []), ...received.map((r) => ({ id: r.owner_id, name: r.name }))]
  if (options.length < 2) return null
  const value = subject?.owner_id ?? 'me'
  const pick = (v: string) => setViewing(v === 'me' ? null : v)
  if (options.length <= 3) {
    return (
      <div className="view-switch">
        <Segmented legend={t('share.whose')} options={options.map((o) => o.id)} value={value}
          label={(v) => options.find((o) => o.id === v)!.name} onChange={pick} />
      </div>
    )
  }
  return (
    <div className="view-switch field">
      <label htmlFor={id} className="visually-hidden">{t('share.whose')}</label>
      <select id={id} value={value} onChange={(e) => pick(e.target.value)}>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </div>
  )
}
