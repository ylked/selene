import { CalendarDays, ChartNoAxesColumn, Settings as Cog, Sun } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { createBrowserRouter, NavLink, Outlet, useLocation, useOutletContext } from 'react-router'
import type { Me } from './api'
import { useMe, useShares } from './hooks'
import { I18nContext, translate, type Locale } from './i18n'
import About from './pages/About'
import Calendar from './pages/Calendar'
import DayLog from './pages/DayLog'
import Insights from './pages/Insights'
import Join from './pages/Join'
import NoShare from './pages/NoShare'
import Login from './pages/Login'
import Onboarding from './pages/Onboarding'
import Periods from './pages/Periods'
import Settings from './pages/Settings'
import Today from './pages/Today'
import { pickSubject, storeViewing, storedViewing, useViewing as useViewingCtx, ViewingContext, type Viewing } from './viewing'

function Shell({ tabs = true }: { tabs?: boolean }) {
  const { data: me, error, isLoading } = useMe()
  const shares = useShares(!!me)
  const { pathname } = useLocation()
  const [stored, setStored] = useState(storedViewing)
  const received = useMemo(() => shares.data?.received ?? [], [shares.data])
  const tracksCycle = me?.settings.tracks_cycle ?? true
  const viewing = useMemo<Viewing>(() => ({
    subject: pickSubject(received, stored, tracksCycle),
    received,
    setViewing: (id) => {
      storeViewing(id)
      setStored(id ?? 'me')
    },
  }), [received, stored, tracksCycle])
  const locale: Locale = me?.settings.locale ?? 'fr'
  const i18n = useMemo(
    () => ({ locale, t: (k: Parameters<typeof translate>[1], v?: Record<string, string | number>) => translate(locale, k, v) }),
    [locale],
  )

  useEffect(() => {
    document.documentElement.lang = locale
    const theme = me?.settings.theme ?? 'system'
    if (theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = theme
  }, [locale, me?.settings.theme])

  if (isLoading || (me && shares.isLoading)) {
    return (
      <div className="splash" aria-busy="true">
        <img src="/icons/icon-192.png" alt="" />
      </div>
    )
  }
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
      <ViewingContext.Provider value={viewing}>
      {/* an invite link is answered before onboarding: a partner may not need to track anything */}
      {me.settings.onboarded || pathname === '/share' ? <Outlet context={me} /> : <Onboarding settings={me.settings} />}
      {me.settings.onboarded && tabs && (
        <nav className="tabbar" aria-label="Navigation">
          <NavLink to="/" end viewTransition><Sun aria-hidden="true" /><span>{t('nav.today')}</span></NavLink>
          <NavLink to="/calendar" viewTransition><CalendarDays aria-hidden="true" /><span>{t('nav.calendar')}</span></NavLink>
          <NavLink to="/insights" viewTransition><ChartNoAxesColumn aria-hidden="true" /><span>{t('nav.insights')}</span></NavLink>
          <NavLink to="/settings" viewTransition><Cog aria-hidden="true" /><span>{t('nav.settings')}</span></NavLink>
        </nav>
      )}
      </ViewingContext.Provider>
    </I18nContext.Provider>
  )
}

const useMeCtx = () => useOutletContext<Me>()
const WithMe = ({ C }: { C: React.ComponentType<{ me: Me }> }) => <C me={useMeCtx()} />

/** Tracking pages show the cycle being viewed: settings that shape the display come from its owner
 *  (display preferences such as language or temperature unit stay the viewer's own). */
function Tracked({ C }: { C: React.ComponentType<{ me: Me }> }) {
  const me = useMeCtx()
  const { subject } = useViewingCtx()
  if (!subject && !me.settings.tracks_cycle) return <NoShare me={me} />
  if (!subject) return <C me={me} />
  const { temp_unit: _unit, ...owner } = subject.settings
  return <C me={{ ...me, settings: { ...me.settings, ...owner } }} />
}

/** Editing pages always work on your own data, whatever cycle the tabs are showing. */
function Own({ children }: { children: React.ReactNode }) {
  const v = useViewingCtx()
  return <ViewingContext.Provider value={{ ...v, subject: null }}>{children}</ViewingContext.Provider>
}

export const router = createBrowserRouter([
  { path: '/login', element: <Login /> },
  {
    // the day log is a full-screen sheet without the tab bar
    path: '/log',
    element: <Shell tabs={false} />,
    children: [{ path: ':date', element: <Own><WithMe C={DayLog} /></Own> }],
  },
  {
    path: '/',
    element: <Shell />,
    children: [
      { index: true, element: <Tracked C={Today} /> },
      { path: 'calendar', element: <Tracked C={Calendar} /> },
      { path: 'periods', element: <Own><Periods /></Own> },
      { path: 'insights', element: <Tracked C={Insights} /> },
      { path: 'settings', element: <WithMe C={Settings} /> },
      { path: 'share', element: <WithMe C={Join} /> },
      { path: 'about', element: <About /> },
      { path: '*', element: <Tracked C={Today} /> },
    ],
  },
])
