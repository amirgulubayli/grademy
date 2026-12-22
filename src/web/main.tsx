import { createRoot } from 'react-dom/client'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import type { Profile } from '../domain/types'
import { api, selectAccount } from './api'
import { Brand, ErrorLine, errorText } from './ui'
import { Landing, Policy, Setup } from './Site'
import './base.css'

const Dashboard = lazy(() => import('./Dashboard'))
const SignIn = lazy(() => import('./Access').then((m) => ({ default: m.SignIn })))
const Consent = lazy(() => import('./Access').then((m) => ({ default: m.Consent })))
const path = location.pathname.replace(/\/+$/, '') || '/'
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
    [fresh, created] = useState(false)
  function open(user: Profile | null, isNew = false) {
    selectAccount(user?.id || '')
    created(isNew)
    set(user)
  }
  useEffect(() => {
    if (!['/', '/app', '/authorize', '/setup'].includes(path)) return
    let live = true
    void api<{ profile: Profile | null }>('/api/auth/session')
      .then((v) => {
        if (live) open(v.profile)
      })
      .catch((e) => {
        if (live) say(errorText(e))
      })
    return () => {
      live = false
    }
  }, [])
  if (path === '/') return <Landing profile={user || null} />
  if (path === '/setup') return <Setup profile={user || null} />
  if (['/terms', '/privacy', '/support'].includes(path)) return <Policy path={path} />
  if (path !== '/app' && path !== '/authorize')
    return <Opening problem="We couldn’t find that page. Use the grademy link to go home." />
  if (user === undefined) return <Opening problem={problem} />
  return (
    <Suspense fallback={<Opening />}>
      {!user ? (
        <SignIn onUser={open} />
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
