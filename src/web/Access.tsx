import { invitationRole } from '../domain/sharing'
import { inviteFromHash, invitationTitle, useInvitation } from './Invitation'
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, Fingerprint, KeyRound, ShieldCheck } from 'lucide-react'
import {
  startRegistration,
  startAuthentication,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from '@simplewebauthn/browser'
import { Header, Footer } from './Site'
import { Copy, ErrorLine, useTask, assistants } from './ui'
import { api, selectAccount } from './api'
import type { Profile, Role } from '../domain/types'

export const supportsPasskeys = () =>
  window.isSecureContext &&
  'PublicKeyCredential' in window &&
  !['127.0.0.1', '[::1]'].includes(location.hostname)
export const addPasskey = async () => {
  const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>('/api/auth/passkey/options', {
    purpose: 'register',
  })
  const response = await startRegistration({ optionsJSON })
  await api('/api/auth/passkey/verify', { purpose: 'register', response })
}
async function withPasskey() {
  const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>('/api/auth/passkey/options', {
    purpose: 'login',
  })
  const response = await startAuthentication({ optionsJSON })
  return await api<{ profile: Profile }>('/api/auth/passkey/verify', { purpose: 'login', response })
}
export function SignInKey({
  value,
  next,
  allowPasskey = true,
}: {
  value: string
  next: () => void
  allowPasskey?: boolean
}) {
  const [added, setAdded] = useState(false)
  const { run, busy, error } = useTask()
  return (
    <div className="stack">
      <h2>Keep your sign-in key safe</h2>
      <p>
        This is your way back in on another device. Save it in your password manager now. We can’t email you a
        replacement.
      </p>
      <code className="auth-key">{value}</code>
      <Copy label="Copy my sign-in key" value={value} />
      <small>Anyone with this key can sign in. Never paste it into an AI chat.</small>
      {allowPasskey && supportsPasskeys() && (
        <button
          disabled={busy || added}
          className="outline"
          onClick={() =>
            run(async () => {
              await addPasskey()
              setAdded(true)
            })
          }
        >
          <Fingerprint size={18} /> {added ? 'Passkey added' : 'Add a passkey for faster sign-in'}
        </button>
      )}
      <ErrorLine message={error} />
      <button className="textlink" disabled={busy} onClick={next}>
        I’ve saved my key <ArrowRight size={17} />
      </button>
    </div>
  )
}
function AccessPage({ children }: { children: ReactNode }) {
  return (
    <div className="public">
      <Header />
      <main className="auth">{children}</main>
      <Footer />
    </div>
  )
}
export function SignIn({ onUser }: { onUser: (user: Profile, isNew: boolean) => void }) {
  const params = new URLSearchParams(location.search)
  const [create, setCreate] = useState(params.get('intent') === 'create')
  const token = inviteFromHash()
  const { invitation, problem, retry } = useInvitation(token)
  const [selection, setRole] = useState<Role>()
  const role = selection ?? (invitation ? invitationRole[invitation.scope] : 'student')
  const [issued, set] = useState<{ profile: Profile; key: string }>()
  const { run, busy, error, say } = useTask()
  function done(p: Profile, isNew = false) {
    selectAccount(p.id)
    onUser(p, isNew)
  }
  if (issued)
    return (
      <AccessPage>
        <SignInKey value={issued.key} next={() => done(issued.profile, true)} />
      </AccessPage>
    )
  return (
    <AccessPage>
      <div className="stack">
        <div className="choice">
          {['Sign in', 'New account'].map((text, i) => (
            <button
              key={text}
              aria-pressed={create === (i === 1)}
              onClick={() => {
                setCreate(i === 1)
                say('')
              }}
            >
              {text}
            </button>
          ))}
        </div>
        <h1>
          {invitation ? invitationTitle[invitation.scope] : create ? 'Keep your place.' : 'Welcome back.'}
        </h1>
        {location.pathname === '/authorize' && (
          <p className="callout">
            An assistant wants to connect. Sign in to review the request before sharing anything.
          </p>
        )}
        {location.hash.startsWith('#invite=') && (
          <p className="callout">
            {!token ? (
              'This invitation link is incomplete. Ask for a new one.'
            ) : problem ? (
              <>
                {problem} <button onClick={retry}>Check again</button>
              </>
            ) : invitation ? (
              <>
                {create ? 'Create a free account' : 'Sign in or choose New account'} to request access. The
                sender must approve you before you can see anything.
              </>
            ) : (
              'Checking this invitation…'
            )}
          </p>
        )}
        {create ? (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              void run(async () => {
                const issued = await api<{ key: string; profile: Profile }>('/api/auth/create', {
                  name: String(f.get('name') || '').trim() || 'Learner',
                  role,
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                  adult: f.has('adult'),
                })
                selectAccount(issued.profile.id)
                const host = params.get('ai')
                if (assistants.some((a) => a === host)) {
                  const { id, ...data } = issued.profile
                  try {
                    issued.profile = await api<Profile>('/api/profile', {
                      ...data,
                      preferences: { ...data.preferences, host },
                    })
                  } catch {
                    /* Keep the key visible if saving the optional preference fails. */
                  }
                }
                set(issued)
              })
            }}
          >
            <p className="dim">
              {invitation
                ? 'We’ve suggested a role for this invitation. You can change it here. No email or AI subscription required.'
                : 'Keep one private record across your AI tools. No email address or subscription required.'}
            </p>
            <label>
              First name or nickname
              <input name="name" autoComplete="nickname" maxLength={64} placeholder="Optional" />
            </label>
            <label>
              How will you use grademy?
              <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
                <option value="student">I’m studying</option>
                <option value="parent">I’m a parent</option>
                <option value="teacher">I’m a teacher or tutor</option>
              </select>
            </label>
            <label className="tick">
              <input type="checkbox" name="adult" required />
              <span>
                I’m 18 or over and agree to the{' '}
                <a target="_blank" rel="noreferrer" href="/terms">
                  beta terms
                </a>
                . I’ve read the{' '}
                <a target="_blank" rel="noreferrer" href="/privacy">
                  privacy notice
                </a>
                .
              </span>
            </label>
            <button className="solid" disabled={busy}>
              {busy ? 'Creating…' : 'Create free account'} <ArrowRight size={17} />
            </button>
          </form>
        ) : (
          <>
            <p className="dim">Use your passkey or the private key you saved when you set up grademy.</p>
            {supportsPasskeys() && (
              <button
                className="solid"
                disabled={busy}
                onClick={() => run(async () => done((await withPasskey()).profile))}
              >
                <Fingerprint size={18} /> Sign in with a passkey
              </button>
            )}
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const key = new FormData(e.currentTarget).get('key')
                void run(async () =>
                  done((await api<{ profile: Profile }>('/api/auth/key', { key })).profile),
                )
              }}
            >
              <label>
                Sign-in key
                <input
                  type="password"
                  name="key"
                  autoComplete="current-password"
                  placeholder="GM-…"
                  required
                  maxLength={130}
                />
              </label>
              <button className="outline" disabled={busy}>
                <KeyRound size={17} /> Use my sign-in key
              </button>
            </form>
            <button
              className="textlink"
              onClick={() => {
                say('')
                setCreate(true)
              }}
            >
              Create a free account <ArrowRight size={16} />
            </button>
            <small>
              <a href="/support">Having trouble signing in?</a>
            </small>
          </>
        )}
        <ErrorLine message={error} />
      </div>
    </AccessPage>
  )
}

type Offer = {
  clientName: string
  redirectHost: string
  redirectIsLoopback: boolean
  scope: string[]
  handle: string
}
export function Consent({ profile }: { profile: Profile }) {
  const [offer, set] = useState<Offer>()
  const { busy, run, error } = useTask()
  useEffect(() => {
    void run(async () => set(await api<Offer>('/api/connections/preview', { search: location.search })))
  }, [])
  const choose = (allow: boolean) =>
    run(async () => {
      const { redirect } = await api<{ redirect: string }>('/api/connections/consent', {
        handle: offer!.handle,
        allow,
      })
      location.assign(redirect)
    })
  return (
    <AccessPage>
      <div className="stack">
        <ShieldCheck size={32} />
        <h1>Connect your study record?</h1>
        <p>
          Signed in as <strong>{profile.name}</strong> · {profile.id.slice(0, 8)}
        </p>
        {offer ? (
          <>
            <div className="divided stack">
              <div>
                <small>Return address</small>
                <h2>{offer.redirectHost}</h2>
              </div>
              <p>
                The app calls itself <b>{offer.clientName}</b>. This name is unverified. Continue only if you
                recognise the return address and started this connection.
              </p>
              {offer.redirectIsLoopback && (
                <p className="callout">
                  This is a local app. A process on this device can receive the connection.
                </p>
              )}
              <ul>
                <li>
                  Read your subjects, preferences, deadlines and study history, including answers and
                  feedback.
                </li>
                {offer.scope.includes('study:write') && (
                  <li>Save and edit study material, questions, plans and results in your account.</li>
                )}
                {offer.scope.includes('offline_access') && <li>Stay connected between visits.</li>}
              </ul>
              <small>
                You can revoke this connection in Account → AI connections. It cannot share your record with
                other people or manage your sign-in.
              </small>
            </div>
            <div className="row">
              <button className="solid" disabled={busy} onClick={() => choose(true)}>
                Allow access
              </button>
              <button disabled={busy} onClick={() => choose(false)}>
                Deny
              </button>
            </div>
          </>
        ) : (
          busy && <p>Checking connection…</p>
        )}
        <ErrorLine message={error} />
        <a href="/app">Return to grademy</a>
      </div>
    </AccessPage>
  )
}
