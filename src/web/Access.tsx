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
import { Sketch } from './StudySketches'
import { readSetup, setupLink } from './setup'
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
      <p>
        Save this key in a password manager so you can sign in on another device. We can’t send you a
        replacement.
      </p>
      <code className="auth-key">{value}</code>
      <Copy label="Copy my sign-in key" value={value} />
      <small>Anyone with this key can sign in as you. Keep it out of your AI chats.</small>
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
function AccessPage({ children, backToSetup }: { children: ReactNode; backToSetup?: string }) {
  return (
    <div className="public public-page">
      <Header backToSetup={backToSetup} />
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
              Use <strong>{ticket.email}</strong> to sign in to <strong>{profile.name}</strong> on Grademy?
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
  function openManual(signup: boolean) {
    setCreate(signup)
    setManual(true)
    setNotice(undefined)
    say('')
  }
  const googleFirst = google && !ticket && !manual
  const reviewing = location.pathname === '/authorize'
  const fromSetup =
    !reviewing && !location.hash && params.get('setup') === '1' ? readSetup(location.search) : undefined
  if (issued)
    return (
      <AccessPage>
        <SignInKey value={issued.key} next={() => done(issued.profile, true)} />
      </AccessPage>
    )
  return (
    <AccessPage backToSetup={fromSetup && setupLink(fromSetup)}>
      <div className={googleFirst ? 'stack google-first' : 'stack'}>
        {manual && !google && !ticket && (
          <div className="choice">
            {['Sign in', 'New account'].map((text, i) => (
              <button
                key={text}
                aria-pressed={create === (i === 1)}
                onClick={() => {
                  setCreate(i === 1)
                  setNotice(undefined)
                  say('')
                }}
              >
                {text}
              </button>
            ))}
          </div>
        )}
        {googleFirst && <Sketch kind={fromSetup || reviewing ? 'chat' : 'pencil'} />}
        <h1>
          {invitation
            ? invitationTitle[invitation.scope]
            : create
              ? 'Create your account'
              : googleFirst
                ? reviewing
                  ? 'Connect your tutor'
                  : 'Welcome to Grademy'
                : google
                  ? 'Use your saved key'
                  : 'Sign in to Grademy'}
        </h1>
        {googleFirst && !location.hash.startsWith('#invite=') && (
          <p className="auth-intro">
            {reviewing
              ? 'Sign in or create a free account. You’ll review permissions before connecting.'
              : fromSetup
                ? `Sign in or create a free account to continue with ${fromSetup.host}.`
                : 'Sign in or create a free account to keep your progress across chats.'}
          </p>
        )}
        {manual && google && !ticket && (
          <p className="auth-intro">
            {create
              ? 'We’ll give you a private key to save in your password manager. You’ll need it to sign in again.'
              : 'Use the key you saved when you created your Grademy account.'}
          </p>
        )}
        {location.hash.startsWith('#invite=') && (
          <p className="callout">
            {!token ? (
              'Part of the invitation link is missing. Ask the person who invited you to send it again.'
            ) : problem ? (
              <>
                {problem} <button onClick={retry}>Check again</button>
              </>
            ) : invitation ? (
              <>
                {create ? 'Create a free account' : 'Sign in'} to request access. The person who invited you
                will review your request before anything is shared.
              </>
            ) : (
              'Checking this invitation…'
            )}
          </p>
        )}
        {googleFirst && (
          <>
            {notice && !error && (
              <p className="callout" role="status">
                {notice}
              </p>
            )}
            <button className="google-signin" disabled={busy} onClick={() => run(() => startGoogle('login'))}>
              <span aria-hidden="true" />
              {busy ? 'Opening Google…' : 'Continue with Google'}
            </button>
            <button className="textlink" disabled={busy} onClick={() => openManual(true)}>
              Create an account without Google <ArrowRight size={15} />
            </button>
            <button className="textlink" disabled={busy} onClick={() => openManual(false)}>
              Use a saved key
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
              setNotice(undefined)
              setCreate(params.get('intent') === 'create')
              say('')
            }}
          >
            Back to sign-in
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
                How will you use Grademy?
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
                <button className="solid" disabled={busy}>
                  <KeyRound size={17} /> Use my sign-in key
                </button>
              </form>
              {supportsPasskeys() && (
                <button
                  className="textlink"
                  disabled={busy}
                  onClick={() => run(async () => done((await withPasskey()).profile))}
                >
                  <Fingerprint size={18} /> Use a saved passkey
                </button>
              )}
            </>
          ))}
        {ticket && (
          <button
            className="textlink"
            disabled={busy}
            onClick={() => {
              setTicket(undefined)
              setCreate(false)
              setManual(true)
              say('')
              setNotice(
                'Sign in with your usual method, then link Google in Sign-in and security to keep your existing work.',
              )
            }}
          >
            Already have an account?
          </button>
        )}
        {manual && !create && (
          <details>
            <summary>Lost your sign-in key?</summary>
            <p>
              Try a linked Google account or a saved passkey. If you’re still signed in elsewhere, keep that
              session open.
            </p>
            <p>
              Within 15 minutes of signing in, you can replace the key under Account → Sign-in and security.
              After that, download a backup from Account → Your data before signing out.
            </p>
            <a href="/support">Sign-in help</a>
          </details>
        )}
        {!googleFirst && notice && !error && (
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
        <a href="/app">Return to Grademy</a>
      </div>
    </AccessPage>
  )
}
