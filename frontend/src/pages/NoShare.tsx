import { HeartHandshake, Settings as Cog } from 'lucide-react'
import type { Me } from '../api'
import { ButtonRow, Group, LinkRow, PageTop } from '../components/ui'
import { useSaveSettings } from '../hooks'
import { useI18n } from '../i18n'

/** A partner-only account that nobody has shared a cycle with yet. */
export default function NoShare({ me }: { me: Me }) {
  const { t } = useI18n()
  const save = useSaveSettings()
  return (
    <main className="page">
      <PageTop title={t('nav.today')} />
      <section className="card empty-state">
        <span className="empty-icon" aria-hidden="true"><HeartHandshake /></span>
        <h2>{t('share.none_title', { name: me.name ?? '' })}</h2>
        <p className="muted">{t('share.none_text')}</p>
      </section>
      <Group>
        <LinkRow to="/settings" icon={<Cog />} iconTone="gray" title={t('share.open_settings')} />
        <ButtonRow tone="accent" title={t('share.track_mine')} disabled={save.isPending}
          onClick={() => save.mutate({ tracks_cycle: true })} />
      </Group>
    </main>
  )
}
