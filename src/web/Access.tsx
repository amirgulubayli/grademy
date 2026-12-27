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
import { startGoogle, type GoogleTicket } from './google'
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
      <h2>Save your sign-in key</h2>
      <p>Keep it in a password manager. We can’t email you a replacement.</p>
      <code className="auth-key">{value}</code>
      <Copy label="Copy my sign-in key" value={value} />
      <small>This key signs you in. Never paste it into chat.</small>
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
          <Fingerprint size={18} /> {added ? 'Passkey added' : 'Add a passkey'}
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
export function LinkGoogle({
  profile,
  ticket,
  problem,
}: {
  profile: Profile
  ticket?: GoogleTicket
  problem?: string
}) {
  const { run, busy, error } = useTask()
  function finish() {
    if (location.pathname === '/app' && location.hash === '#security') location.reload()
    else location.replace('/app#security')
  }
  return (
    <AccessPage>
      <div className="stack">
        <h1>Link Google</h1>
        {ticket && !problem && (
          <>
            <p>
              Use <strong>{ticket.email}</strong> to sign in to <strong>{profile.name}</strong> on grademy?
            </p>
            <button
              className="solid"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('/api/auth/google/link', { ticket: ticket.ticket })
                  finish()
                })
              }
            >
              Link Google
            </button>
          </>
        )}
        <ErrorLine message={error || problem || ''} />
        <button className="textlink" disabled={busy} onClick={finish}>
          {problem ? 'Back to account' : 'Cancel'}
        </button>
      </div>
    </AccessPage>
  )
}
export function SignIn({
  onUser,
  google,
  pending,
  problem: googleProblem,
}: {
  onUser: (user: Profile, isNew: boolean) => void
  google: boolean
  pending?: GoogleTicket
  problem?: string
}) {
  const params = new URLSearchParams(location.search)
  const [create, setCreate] = useState(!!pending || params.get('intent') === 'create')
  const [ticket, setTicket] = useState(pending)
  const [manual, setManual] = useState(!google)
  const [notice, setNotice] = useState(googleProblem)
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
        {!ticket && (
          <div className="choice">
            {['Sign in', 'New account'].map((text, i) => (
              <button
                key={text}
                aria-pressed={create === (i === 1)}
                onClick={() => {
                  setCreate(i === 1)
                  setManual(!google)
                  setNotice(undefined)
                  say('')
                }}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        <h1>
          {invitation
            ? invitationTitle[invitation.scope]
            : create
              ? 'Create your account'
              : 'Sign in to grademy'}
        </h1>
        {location.pathname === '/authorize' && (
          <p className="callout">Sign in to review the connection request.</p>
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
        {google && !ticket && !manual && (
          <>
            <button className="google-signin" disabled={busy} onClick={() => run(() => startGoogle('login'))}>
              <span aria-hidden="true" />
              Continue with Google
            </button>
            {!create && supportsPasskeys() && (
              <button
                className="outline"
                disabled={busy}
                onClick={() => run(async () => done((await withPasskey()).profile))}
              >
                <Fingerprint size={18} /> Sign in with a passkey
              </button>
            )}
            <button
              className="textlink"
              disabled={busy}
              onClick={() => {
                setManual(true)
                setNotice(undefined)
                say('')
              }}
            >
              <KeyRound size={17} /> {create ? 'Create with a sign-in key' : 'Use a sign-in key'}
            </button>
          </>
        )}
        {ticket && (
          <div className="google-who">
            <strong>{ticket.email}</strong>
            <button
              className="textlink"
              disabled={busy}
              onClick={() => {
                setTicket(undefined)
                say('')
              }}
            >
              Change
            </button>
          </div>
        )}
        {google && manual && !ticket && (
          <button
            className="textlink start"
            disabled={busy}
            onClick={() => {
              setManual(false)
              say('')
            }}
          >
            All sign-in options
          </button>
        )}
        {(manual || ticket) &&
          (create ? (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                void run(async () => {
                  const issued = await api<{ key?: string; profile: Profile }>('/api/auth/create', {
                    name: String(f.get('name') || '').trim() || 'Learner',
                    role,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                    terms: f.has('terms'),
                    googleTicket: ticket?.ticket,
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
                  if (issued.key) set({ profile: issued.profile, key: issued.key })
                  else done(issued.profile, true)
                })
              }}
            >
              <label>
                First name or nickname
                <input
                  name="name"
                  defaultValue={ticket?.name}
                  autoComplete="nickname"
                  maxLength={64}
                  placeholder="Optional"
                />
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
                <input type="checkbox" name="terms" required />
                <span>
                  I agree to the{' '}
                  <a target="_blank" rel="noreferrer" href="/terms">
                    beta terms
                  </a>{' '}
                  and have read the{' '}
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
              {!google && supportsPasskeys() && (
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
            </>
          ))}
        {ticket && (
          <button
            className="textlink"
            disabled={busy}
            onClick={() => {
              setTicket(undefined)
              setCreate(false)
              setManual(false)
              say('')
              setNotice('Sign in first, then link Google in Sign-in and security.')
            }}
          >
            Already have an account?
          </button>
        )}
        {!create && (
          <small>
            <a href="/support">Having trouble signing in?</a>
          </small>
        )}
        {notice && !error && (
          <p className="callout" role="status">
            {notice}
          </p>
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
                <b>{offer.clientName}</b> is an unverified name. Only continue if you started this request and
                recognise the return address.
              </p>
              {offer.redirectIsLoopback && (
                <p className="callout">A local app on this device will receive the connection.</p>
              )}
              <ul>
                <li>
                  Read subjects, deadlines, preferences and study history, including answers and feedback.
                </li>
                {offer.scope.includes('study:write') && (
                  <li>Save and edit study material, questions, plans and results.</li>
                )}
                {offer.scope.includes('offline_access') && <li>Stay connected between visits.</li>}
              </ul>
              <small>
                Revoke access in Account → AI connections. The app cannot manage sharing or sign-in.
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
