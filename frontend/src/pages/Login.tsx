import { BellRing, FlaskConical, ShieldCheck } from 'lucide-react'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { detectLocale, translate } from '../i18n'

export default function Login() {
  const [params] = useSearchParams()
  const locale = detectLocale()
  const t = (k: Parameters<typeof translate>[1]) => translate(locale, k)
  const error = params.get('error')
  const next = params.get('next') ?? '/'
  const href = `/api/auth/login?next=${encodeURIComponent(next.startsWith('/') && !next.startsWith('//') ? next : '/')}`
  useEffect(() => {
    document.title = 'Selene'
    document.documentElement.lang = locale
  }, [locale])

  return (
    <main className="welcome">
      <div className="welcome-hero">
        <img src="/icons/icon-192.png" alt="" width="96" height="96" className="app-icon" />
        <h1>{t('app.name')}</h1>
        <p className="lead">{t('login.tagline')}</p>
        <ul className="features">
          <li><ShieldCheck aria-hidden="true" /><p><strong>{t('login.f1.title')}</strong><span>{t('login.f1.text')}</span></p></li>
          <li><FlaskConical aria-hidden="true" /><p><strong>{t('login.f2.title')}</strong><span>{t('login.f2.text')}</span></p></li>
          <li><BellRing aria-hidden="true" /><p><strong>{t('login.f3.title')}</strong><span>{t('login.f3.text')}</span></p></li>
        </ul>
      </div>
      <div className="welcome-foot">
        {error && (
          <p role="alert" className="notice notice-error">
            {t(error === 'forbidden' ? 'login.error.forbidden' : 'login.error.oidc')}
          </p>
        )}
        <a className="btn btn-primary btn-block" href={href}>{t('login.button')}</a>
      </div>
    </main>
  )
}
