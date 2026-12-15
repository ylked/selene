import { Bell, Copy, Eye, Link2, Share2, UserPlus, Users } from 'lucide-react'
import { useState } from 'react'
import type { Me, ShareGiven, ShareReceived } from '../api'
import { fmtDay } from '../dates'
import { useCreateInvite, useDeleteShare, useSaveSettings, useShareNotify, useShares } from '../hooks'
import { useI18n } from '../i18n'
import { inviteLink } from '../viewing'
import { ConfirmDialog } from './ConfirmDialog'
import { ButtonRow, Group, Row, SwitchRow } from './ui'

/** Settings → Sharing: invite someone to see your tracking, manage who can, and cycles shared with you. */
export function SharingSection({ me }: { me: Me }) {
  const { t, locale } = useI18n()
  const { data } = useShares()
  const create = useCreateInvite()
  const del = useDeleteShare()
  const notify = useShareNotify()
  const save = useSaveSettings()
  const [link, setLink] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [confirm, setConfirm] = useState<{ kind: 'revoke' | 'leave'; id: string; name: string } | null>(null)
  const err = create.error ?? del.error ?? notify.error
  const tracks = me.settings.tracks_cycle

  async function invite() {
    setStatus('')
    const r = await create.mutateAsync()
    setLink(inviteLink(r.token))
  }

  async function share() {
    if (!link) return
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Selene', text: t('share.share_text'), url: link })
        return
      } catch (e) {
        if ((e as Error).name === 'AbortError') return
      }
    }
    await copy()
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setStatus(t('share.copied'))
    } catch {
      setStatus(t('share.copy_failed'))
    }
  }

  const given = data?.given ?? []
  const received = data?.received ?? []

  return (
    <>
      {tracks && (
        <Group label={t('share.mine_label')} foot={<span role="status">{status || (err ? t('common.error', { msg: err.message }) : t('share.mine_foot'))}</span>}>
          {given.map((g: ShareGiven) =>
            g.pending ? (
              <Row key={g.id} icon={<Link2 />} iconTone="gray" title={t('share.pending')}
                sub={t('share.expires', { d: fmtDay(g.expires_at.slice(0, 10), locale) })}>
                <button type="button" className="btn-plain" onClick={() => del.mutate(g.id)}>{t('share.cancel_invite')}</button>
              </Row>
            ) : (
              <Row key={g.id} icon={<Eye />} iconTone="teal" title={g.name} sub={g.email ?? undefined}>
                <button type="button" className="btn-plain danger" onClick={() => setConfirm({ kind: 'revoke', id: g.id, name: g.name })}>
                  {t('share.revoke')}
                </button>
              </Row>
            ),
          )}
          {link ? (
            <>
              <Row icon={<Link2 />} iconTone="blue" title={t('share.link_ready')} sub={<span className="invite-link">{link}</span>} />
              <ButtonRow icon={<Share2 />} iconTone="blue" tone="accent" title={t('share.send')} onClick={share} />
              <ButtonRow icon={<Copy />} iconTone="gray" tone="accent" title={t('share.copy')} onClick={copy} />
            </>
          ) : (
            <ButtonRow icon={<UserPlus />} iconTone="blue" tone="accent" title={t('share.invite')} disabled={create.isPending}
              onClick={() => invite().catch(() => undefined)} />
          )}
        </Group>
      )}

      <Group label={t('share.received_label')} foot={received.length === 0 ? t('share.received_none') : t('share.received_foot')}>
        {received.map((r: ShareReceived) => (
          <div key={r.id} style={{ display: 'contents' }}>
            <Row icon={<Users />} iconTone="teal" title={r.name}
              sub={r.since ? t('share.since', { d: fmtDay(r.since.slice(0, 10), locale) }) : undefined}>
              <button type="button" className="btn-plain danger" onClick={() => setConfirm({ kind: 'leave', id: r.id, name: r.name })}>
                {t('share.leave')}
              </button>
            </Row>
            <SwitchRow icon={<Bell />} iconTone="amber" label={t('share.notify', { name: r.name })} sub={t('share.notify_hint')}
              checked={r.notify} onChange={(v) => notify.mutate({ id: r.id, notify: v })} />
          </div>
        ))}
        <SwitchRow label={t('share.track_mine')} sub={t('share.track_mine_hint')} checked={tracks}
          onChange={(v) => save.mutate({ tracks_cycle: v })} />
      </Group>

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.kind === 'revoke' ? t('share.revoke_title', { name: confirm.name }) : t('share.leave_title', { name: confirm?.name ?? '' })}
        confirmLabel={confirm?.kind === 'revoke' ? t('share.revoke') : t('share.leave')}
        danger
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm) del.mutate(confirm.id)
          setConfirm(null)
        }}
      >
        <p>{confirm?.kind === 'revoke' ? t('share.revoke_text', { name: confirm.name }) : t('share.leave_text', { name: confirm?.name ?? '' })}</p>
      </ConfirmDialog>
    </>
  )
}

