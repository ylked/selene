import { BellRing, FlaskConical, ShieldCheck } from 'lucide-react'
import { useEffect } from 'react'
import { useSearchParams } from 'react-router'
import { detectLocale, translate } from '../i18n'

const REPO = 'https://github.com/ylked/selene'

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
        <a className="source-link" href={REPO} target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 16 16" aria-hidden="true" width="16" height="16">
            <path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
          </svg>
          {t('login.source')}
        </a>
      </div>
    </main>
  )
}
