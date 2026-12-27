import { createRoot } from 'react-dom/client'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import type { Profile } from '../domain/types'
import { api, selectAccount } from './api'
import { resumeGoogle } from './google'
import { Brand, ErrorLine, errorText } from './ui'
import { Landing, Policy, Setup } from './Site'
import './base.css'

const Dashboard = lazy(() => import('./Dashboard'))
const SignIn = lazy(() => import('./Access').then((m) => ({ default: m.SignIn })))
const Consent = lazy(() => import('./Access').then((m) => ({ default: m.Consent })))
const LinkGoogle = lazy(() => import('./Access').then((m) => ({ default: m.LinkGoogle })))
const googleReturn = resumeGoogle()
const path = location.pathname.replace(/\/+$/, '') || '/'
const pageTitles: Record<string, string> = {
  '/setup': 'Connect your AI',
  '/app': 'Sign in',
  '/authorize': 'Review access',
  '/privacy': 'Privacy',
  '/terms': 'Beta terms',
  '/support': 'Help',
}
if (path !== '/') document.title = (pageTitles[path] ?? 'Page unavailable') + ' · grademy'

function Opening({ problem }: { problem?: string }) {
  return (
    <main className="public">
      <div className="auth stack">
        <Brand />
        {problem ? (
          <>
            <ErrorLine message={problem} />
            <button className="textlink start" onClick={() => location.reload()}>
              Try again
            </button>
            {path === '/app' && (
              <a className="textlink start" href="/setup">
                Open AI setup
              </a>
            )}
          </>
        ) : (
          <p aria-live="polite">Opening grademy…</p>
        )}
      </div>
    </main>
  )
}
function App() {
  const [user, set] = useState<Profile | null | undefined>(),
    [problem, say] = useState(''),
    [google, setGoogle] = useState(false),
    [returned, setReturned] = useState<Awaited<typeof googleReturn>>(),
    [fresh, created] = useState(false)
  function open(user: Profile | null, isNew = false) {
    selectAccount(user?.id || '')
    created(isNew)
    set(user)
  }
  useEffect(() => {
    if (!['/', '/app', '/authorize', '/setup'].includes(path)) return
    // Setup can start before sign-in. The OAuth consent screen then signs the
    // learner in through another tab, without interrupting their selected prompt.
    let request = 0
    function readSession() {
      const expected = ++request
      void Promise.resolve(googleReturn)
        .then(async (result) => {
          const v = await api<{ profile: Profile | null; google?: boolean }>('/api/auth/session')
          if (expected !== request) return
          setGoogle(!!v.google)
          setReturned(result)
          open(v.profile)
        })
        .catch((e) => {
          if (expected === request) say(errorText(e))
        })
    }
    function onReturn() {
      if (!document.hidden) readSession()
    }
    readSession()
    if (path === '/setup') {
      window.addEventListener('focus', onReturn)
      document.addEventListener('visibilitychange', onReturn)
    }
    return () => {
      request++
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [])
  if (path === '/') return <Landing profile={user || null} />
  if (path === '/setup') return <Setup profile={user || null} />
  if (['/terms', '/privacy', '/support'].includes(path)) return <Policy path={path} />
  if (path !== '/app' && path !== '/authorize')
    return <Opening problem="We couldn’t find that page. Use the Grademy logo to return home." />
  if (user === undefined) return <Opening problem={problem} />
  return (
    <Suspense fallback={<Opening />}>
      {!user ? (
        <SignIn
          google={google}
          pending={returned?.ticket?.purpose === 'signup' ? returned.ticket : undefined}
          problem={returned?.problem}
          onUser={(profile, isNew) => {
            setReturned(undefined)
            open(profile, isNew)
          }}
        />
      ) : returned?.ticket?.purpose === 'link' || returned?.problem ? (
        <LinkGoogle profile={user} ticket={returned?.ticket} problem={returned?.problem} />
      ) : path === '/authorize' ? (
        <Consent profile={user} />
      ) : (
        <Dashboard key={user.id} profile={user} fresh={fresh} />
      )}
    </Suspense>
  )
}
class Boundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  render() {
    return this.state.error ? (
      <Opening problem="The page couldn’t open. Refresh to get your latest saved work." />
    ) : (
      this.props.children
    )
  }
}
createRoot(document.getElementById('root')!).render(
  <Boundary>
    <App />
  </Boundary>,
)
