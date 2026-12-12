import { useSearchParams } from 'react-router'
import { detectLocale, translate } from '../i18n'

export default function Login() {
  const [params] = useSearchParams()
  const locale = detectLocale()
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k)
  const error = params.get('error')
  const next = params.get('next') ?? '/'
  const href = `/api/auth/login?next=${encodeURIComponent(next.startsWith('/') && !next.startsWith('//') ? next : '/')}`
  return (
    <main className="login">
      <img src="/icons/icon-192.png" alt="" width="96" height="96" className="login-logo" />
      <h1>{t('app.name')}</h1>
      <p className="login-title">{t('login.title')}</p>
      <p className="muted">{t('login.subtitle')}</p>
      {error && (
        <p role="alert" className="notice notice-error">
          {t(error === 'forbidden' ? 'login.error.forbidden' : 'login.error.oidc')}
        </p>
      )}
      <a className="btn btn-primary btn-large" href={href}>
        {t('login.button')}
      </a>
    </main>
  )
}
