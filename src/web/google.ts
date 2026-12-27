import { api } from './api'

const slot = 'grademy-google-flow'
const callback = '/auth/callback'

export type GoogleTicket = {
  purpose: 'signup' | 'link'
  ticket: string
  email: string
  name?: string
}
type Return = { ticket?: GoogleTicket; problem?: string }
type Start = { intent: 'login' | 'link'; flow: string; destination: string; until: number }

// Only the provider URL leaves the origin. An assistant approval request or invitation
// stays in this tab and can never choose a different site for the return trip.
function localPath(value: string) {
  const url = new URL(value, location.origin)
  return url.origin === location.origin && ['/app', '/authorize'].includes(url.pathname)
    ? url.pathname + url.search + url.hash
    : '/app'
}
export async function startGoogle(intent: Start['intent']) {
  const { url, flow } = await api<{ url: string; flow: string }>('/api/auth/google/start', { intent })
  const destination = intent === 'link' ? '/app#security' : localPath(location.href)
  try {
    sessionStorage.setItem(slot, JSON.stringify({ intent, destination, flow, until: Date.now() + 600_000 }))
  } catch {
    throw new Error('Allow storage in this tab to continue with Google, or use another sign-in method.')
  }
  location.assign(url)
}

// Call once, outside React. Clear the code and any provider error from history before
// loading analytics, invitations, the consent page, or an authenticated dashboard.
export function resumeGoogle(): Promise<Return> | undefined {
  if (location.pathname !== callback) return
  const url = new URL(location.href)
  let start: Start | undefined
  let destination = '/app'
  try {
    const value = sessionStorage.getItem(slot)
    sessionStorage.removeItem(slot)
    const saved = value && (JSON.parse(value) as Start)
    if (saved && saved.until > Date.now() && saved.flow && saved.destination) {
      destination = localPath(saved.destination)
      start = saved
    }
  } catch {
    // A blocked or cleared tab cannot resume a sign-in.
  }
  history.replaceState(null, '', destination)
  if (!start) return Promise.resolve({ problem: 'Start Google sign-in again in this tab.' })
  const code = url.searchParams.get('code')
  if (!code || url.searchParams.has('error') || url.hash)
    return Promise.resolve({ problem: 'Google sign-in was cancelled.' })
  return api<GoogleTicket | { profile: unknown }>('/api/auth/google/finish', { flow: start.flow, code })
    .then((data) => ('ticket' in data ? { ticket: data } : {}))
    .catch((e) => ({ problem: e instanceof Error ? e.message : 'Google sign-in didn’t finish. Try again.' }))
}
