import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { Profile } from '../domain/types'
import type { PassInfo } from './StudyPass'
import { api } from './api'
import { homes, stamp } from './ui'

export type ConnectionStatus = { readAt?: number | null; savedAt?: number | null; hasStatus?: boolean }
export type ConnectionsData = {
  pass: PassInfo | null
  oauth: boolean
  providers: (ConnectionStatus & {
    id: string
    scope: string[]
    host: string
    domain?: string
    createdAt: number
  })[]
  keys: (ConnectionStatus & {
    id: string
    label: string
    canWrite: number
    createdAt: number
    expiresAt: number
    lastUsed?: number
  })[]
  passkeys: { credentialId: string; createdAt: number }[]
}

// Proof belongs to a particular grant. A different assistant, a handover pass
// or a copied prompt must never appear as a successful connection.
export function connectionProof(links: ConnectionsData, host: string, paused = false, oauth = links.oauth) {
  const grants = links.providers
    .filter((g) => g.host === host || (host === 'Gemini' && g.host === 'Google Connected Apps'))
    .map((g) => ({ name: g.host, write: g.scope.includes('study:write'), ...g }))
  const choices = oauth ? grants : links.keys.map((k) => ({ ...k, name: k.label, write: !!k.canWrite }))
  const grant = choices.sort((a, b) => b.createdAt - a.createdAt)[0]
  if (!grant) return null
  const permission = !grant.write ? 'Read only' : paused ? 'AI saves paused' : ''
  const activity = grant.savedAt
    ? 'Saved'
    : grant.readAt
      ? 'Connected'
      : oauth
        ? 'Access approved'
        : 'Key created'
  return { name: grant.name, activity, permission, savedAt: grant.savedAt }
}

export function useConnections(profile: Profile, watch: boolean) {
  const [status, setStatus] = useState<ConnectionsData>()
  const [error, failed] = useState(false)
  const [refresh, check] = useState(0)
  useEffect(() => {
    let cancelled = false,
      running = false,
      pending = false
    async function read() {
      if (cancelled || document.hidden) return
      // Returning from consent can race a request made just before approval.
      // Coalesce focus and visibility events, then read once more after it finishes.
      if (running) {
        pending = true
        return
      }
      running = true
      pending = false
      try {
        const links = await api<ConnectionsData>('/api/connections')
        if (!cancelled) {
          setStatus(links)
          failed(false)
        }
      } catch {
        if (!cancelled) failed(true)
      } finally {
        running = false
        if (pending && !cancelled) void read()
      }
    }
    void read()
    const timer = watch ? window.setInterval(read, 15000) : undefined
    window.addEventListener('focus', read)
    document.addEventListener('visibilitychange', read)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', read)
      document.removeEventListener('visibilitychange', read)
    }
  }, [profile.id, watch, refresh])
  return { status, error, check }
}

export function ConnectionStatusLine({
  profile,
  host,
  watch,
  oauth,
  intro,
  guide,
}: {
  profile: Profile
  host: string
  watch: boolean
  oauth: boolean
  intro: string
  guide?: React.ReactNode
}) {
  const { status, error, check } = useConnections(profile, watch)
  const proof = status && connectionProof(status, host, profile.preferences.pauseSaves, oauth)
  if (guide && (!proof || error))
    return error ? (
      <>
        <p role="alert">
          Couldn’t check access.{' '}
          <button className="textlink" onClick={() => check((i) => i + 1)}>
            Check again
          </button>
        </p>
        {guide}
      </>
    ) : status ? (
      guide
    ) : (
      <p role="status">Checking access…</p>
    )
  let advice = intro
  if (error) {
    advice = 'Check your connection again before relying on your tutor to save this lesson.'
  } else if (proof) {
    if (proof.activity === 'Access approved' || proof.activity === 'Key created') {
      advice =
        oauth && (host === 'ChatGPT' || host === 'Gemini')
          ? 'Start a new chat, type @ and select Grademy. Then ask “What should I practise today?”'
          : oauth && host === 'Claude'
            ? 'In Claude, turn on Grademy under + → Connectors. Ask “Which subjects can you see in Grademy?”'
            : 'Ask your tutor “Which subjects can you see in Grademy?”'
    } else if (proof.permission === 'Read only') {
      advice =
        'Your tutor can read your work. To save a new lesson yourself, ask for a recap and paste it into History.'
    } else if (proof.permission === 'AI saves paused') {
      advice =
        'Your tutor can still read your work. You can let it save new lessons again in Teaching preferences.'
    } else if (proof.savedAt) {
      advice = 'You can review what your tutor saved in Grademy or ask what to practise next in your chat.'
    } else {
      advice = 'Tell your tutor what you’re studying and ask it to save the lesson when you finish.'
    }
  }
  const showStatus = error || watch || proof
  const label = error
    ? 'Couldn’t check access'
    : !status
      ? 'Checking access…'
      : !proof
        ? 'Waiting for access'
        : [
            proof.name,
            proof.activity + (proof.savedAt ? ' ' + stamp(proof.savedAt, profile.timezone) : ''),
            proof.permission,
          ]
            .filter(Boolean)
            .join(' · ')
  return (
    <>
      <p className="setup-intro" role="status">
        {advice}
      </p>
      {guide && (
        <a className="solid start" href={homes[host]} target="_blank" rel="noreferrer">
          Open {host} <span aria-hidden="true">↗</span>
        </a>
      )}
      {guide && (
        <details>
          <summary>Set up again</summary>
          {guide}
        </details>
      )}
      {showStatus && (
        <div className="connection-line row">
          <small role="status">{label}</small>
          <button className="icon" aria-label="Check connection" onClick={() => check((i) => i + 1)}>
            <RefreshCw size={14} />
          </button>
        </div>
      )}
    </>
  )
}
