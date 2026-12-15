import { useQuery } from '@tanstack/react-query'
import { Eye, HeartHandshake, HeartPulse } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { api, ApiError, type Me, type ShareReceived } from '../api'
import { useAcceptInvite, useSaveSettings } from '../hooks'
import { useI18n } from '../i18n'
import { clearInvite, pendingInvite, useViewing } from '../viewing'

/** Landing page of an invite link (/share#token): preview, accept, and for a new account, how to use Selene. */
export default function Join({ me }: { me: Me }) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [token] = useState(pendingInvite)
  const { setViewing } = useViewing()
  const accept = useAcceptInvite()
  const save = useSaveSettings()
  const [accepted, setAccepted] = useState<ShareReceived | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const preview = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api.get<{ name: string; own: boolean }>(`/api/shares/invite?token=${encodeURIComponent(token!)}`),
    enabled: !!token,
    retry: false,
    staleTime: Infinity,
  })

  useEffect(() => {
    document.title = `${t('share.join_title')} · Selene`
    heading.current?.focus({ preventScroll: true })
  }, [t, accepted])

  const leave = () => {
    clearInvite()
    navigate('/', { replace: true })
  }

  async function onAccept() {
    const r = await accept.mutateAsync(token!)
    clearInvite()
    if (me.settings.onboarded) {
      setViewing(r.owner_id)
      navigate('/', { replace: true })
    } else setAccepted(r)
  }

  async function onlyFollow() {
    setViewing(accepted!.owner_id)
    await save.mutateAsync({ tracks_cycle: false, onboarded: true, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || me.settings.timezone })
    navigate('/', { replace: true })
  }

  let body: React.ReactNode
  if (accepted) {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>{t('share.joined', { name: accepted.name })}</h1>
        <p className="lead">{t('share.joined_question')}</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={onlyFollow}>
            <Eye aria-hidden="true" />{t('share.only_follow', { name: accepted.name })}
          </button>
          <button type="button" className="btn btn-tinted" onClick={() => { setViewing(null); navigate('/', { replace: true }) }}>
            <HeartPulse aria-hidden="true" />{t('share.also_mine')}
          </button>
        </div>
      </>
    )
  } else if (!token || (preview.error instanceof ApiError && preview.error.status === 404)) {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>{t('share.invalid_title')}</h1>
        <p className="lead">{t('share.invalid_text')}</p>
        <button type="button" className="btn btn-tinted" onClick={leave}>{t('common.continue')}</button>
      </>
    )
  } else if (preview.data?.own) {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>{t('share.own_title')}</h1>
        <p className="lead">{t('share.own_text')}</p>
        <button type="button" className="btn btn-tinted" onClick={leave}>{t('common.continue')}</button>
      </>
    )
  } else if (preview.data) {
    body = (
      <>
        <h1 ref={heading} tabIndex={-1}>{t('share.invite_title', { name: preview.data.name })}</h1>
        <p className="lead">{t('share.invite_text', { name: preview.data.name })}</p>
        <div className="actions">
          <button type="button" className="btn btn-primary" disabled={accept.isPending} onClick={() => onAccept().catch(() => undefined)}>
            {t('share.accept')}
          </button>
          <button type="button" className="btn btn-tinted" onClick={leave}>{t('share.decline')}</button>
        </div>
      </>
    )
  } else if (preview.error) {
    body = <p role="alert" className="notice notice-error">{t('common.error', { msg: preview.error.message })}</p>
  } else {
    body = <p className="muted" aria-busy="true">{t('common.loading')}</p>
  }

  return (
    <main className="welcome">
      <div className="step welcome-hero" style={{ paddingTop: '6vh' }}>
        <span className="app-icon join-icon" aria-hidden="true"><HeartHandshake /></span>
        {body}
        {accept.error && <p role="alert" className="notice notice-error">{t('common.error', { msg: accept.error.message })}</p>}
      </div>
    </main>
  )
}
