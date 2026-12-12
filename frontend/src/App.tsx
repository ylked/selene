import { CalendarDays, ChartLine, House, Settings as Cog } from 'lucide-react'
import { useEffect, useMemo } from 'react'
import { createBrowserRouter, NavLink, Outlet, useOutletContext } from 'react-router'
import type { Me } from './api'
import { useMe } from './hooks'
import { I18nContext, translate, type Locale } from './i18n'
import Calendar from './pages/Calendar'
import DayLog from './pages/DayLog'
import Insights from './pages/Insights'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import Periods from './pages/Periods'
import Settings from './pages/Settings'
import Today from './pages/Today'

function Shell() {
  const { data: me, error, isLoading } = useMe()
  const locale: Locale = me?.settings.locale ?? 'fr'
  const i18n = useMemo(() => ({ locale, t: (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(locale, k, v) }), [locale])

  useEffect(() => {
    document.documentElement.lang = locale
    const theme = me?.settings.theme ?? 'system'
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
  }, [locale, me?.settings.theme])

  if (isLoading) return <div className="splash" aria-busy="true" />
  if (error || !me) {
    return (
      <main className="page">
        <p role="alert" className="notice notice-error">{translate(locale, 'common.error', { msg: error?.message ?? '' })}</p>
      </main>
    )
  }

  const { t } = i18n
  return (
    <I18nContext.Provider value={i18n}>
      {me.settings.onboarded ? <Outlet context={me} /> : <Onboarding settings={me.settings} />}
      {me.settings.onboarded && (
        <nav className="tabbar" aria-label="Navigation">
          <NavLink to="/" end><House aria-hidden="true" /><span>{t('nav.today')}</span></NavLink>
          <NavLink to="/calendar"><CalendarDays aria-hidden="true" /><span>{t('nav.calendar')}</span></NavLink>
          <NavLink to="/insights"><ChartLine aria-hidden="true" /><span>{t('nav.insights')}</span></NavLink>
          <NavLink to="/settings"><Cog aria-hidden="true" /><span>{t('nav.settings')}</span></NavLink>
        </nav>
      )}
    </I18nContext.Provider>
  )
}

const useMeCtx = () => useOutletContext<Me>()
const WithMe = ({ C }: { C: React.ComponentType<{ me: Me }> }) => <C me={useMeCtx()} />

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <WithMe C={Today} /> },
      { path: 'calendar', element: <Calendar /> },
      { path: 'log/:date', element: <WithMe C={DayLog} /> },
      { path: 'periods', element: <Periods /> },
      { path: 'insights', element: <WithMe C={Insights} /> },
      { path: 'settings', element: <WithMe C={Settings} /> },
      { path: '*', element: <WithMe C={Today} /> },
    ],
  },
])
