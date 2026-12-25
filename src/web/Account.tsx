import { useEffect, useState } from 'react'
import { ReminderSettings } from './CheckIns'
import { ArrowRight, Fingerprint, LogOut, Plus, RefreshCw } from 'lucide-react'
import { MODES, type Profile } from '../domain/types'
import { Copy, Entry, ErrorLine, Modal, assistants, formats, stamp, useTask } from './ui'
import { api, selectAccount } from './api'
import { useStudy } from './study'
import { addPasskey, SignInKey, supportsPasskeys } from './Access'
import { SetupGuide } from './Site'
import { Portability } from './Portability'
import type { PassInfo } from './StudyPass'

type ConnectionStatus = { readAt?: number | null; savedAt?: number | null; hasStatus?: boolean }
function ConnectionProof({ status, write }: { status: ConnectionStatus; write: boolean }) {
  const {
    data: { profile },
  } = useStudy()
  const { readAt, savedAt } = status
  const permission = !write ? 'Read only' : profile.preferences.pauseSaves ? 'AI saves paused' : 'Can save'
  return (
    <small>
      {readAt || savedAt
        ? 'Connected'
        : status.hasStatus === false
          ? 'Access approved'
          : 'Waiting for first use'}{' '}
      · {permission}
      {readAt && <> · Checked {stamp(readAt, profile.timezone)}</>}
      {savedAt && <> · Saved {stamp(savedAt, profile.timezone)}</>}
    </small>
  )
}
type ConnectionsData = {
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
    expiresAt: number
    lastUsed?: number
  })[]
  passkeys: { credentialId: string; createdAt: number }[]
}
function useConnections() {
  const [links, set] = useState<ConnectionsData>()
  const task = useTask()
  async function load() {
    set(await api<ConnectionsData>('/api/connections'))
  }
  useEffect(() => {
    void task.run(load)
  }, [])
  return { links, ...task, load }
}
export function Account() {
  const { data, open } = useStudy()
  const { profile } = data
  const roleName = profile.role === 'teacher' || profile.role === 'tutor' ? 'teaching' : profile.role
  const { busy, error, run } = useTask()
  return (
    <Modal title={profile.name} close={() => open(null)}>
      <div className="stack">
        <small>
          Signed in · {roleName} · {profile.id.slice(0, 8)}
        </small>
        <div className="list">
          {profile.role !== 'student' && (
            <>
              <Entry
                title={'My ' + roleName + ' workspace'}
                detail="Open the study records shared with you"
                run={() => {
                  location.hash = ''
                  open(null)
                }}
              />
              <Entry
                title="My own study"
                detail="Open your private study dashboard"
                run={() => {
                  location.hash = 'overview'
                  open(null)
                }}
              />
            </>
          )}
          <Entry
            title="Teaching preferences"
            detail="Your profile, role, time and methods"
            run={() => open({ kind: 'preferences' })}
          />
          <Entry
            title="AI connections"
            detail="Connect or remove assistants"
            run={() => open({ kind: 'connections' })}
          />
          <Entry title="Setup guide" detail="Copy a prompt for your AI" run={() => open({ kind: 'setup' })} />
          <Entry
            title="Sign-in and security"
            detail="Add a passkey or replace your key"
            run={() => open({ kind: 'access' })}
          />
          <Entry
            title="Your data"
            detail="Back up, import or delete your record"
            run={() => open({ kind: 'data' })}
          />
        </div>
        <ReminderSettings />
        <div className="apart">
          <a href="/support" target="_blank" rel="noreferrer">
            Get help
          </a>
          <button
            className="textlink"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await api('/api/auth/logout', {})
                selectAccount('')
                location.replace('/')
              })
            }
          >
            Sign out <LogOut size={16} />
          </button>
        </div>
        <ErrorLine message={error} />
      </div>
    </Modal>
  )
}
export function Preferences() {
  const { data, open, refresh } = useStudy()
  // Keep the version the form was opened against. A background refresh
  // must never silently rebase older inputs over a privacy change elsewhere.
  const [p] = useState(data.profile)
  const stale = p.version !== data.profile.version
  const [prefs, edit] = useState(p.preferences)
  const { busy, error, run } = useTask()
  return (
    <Modal title="Teaching preferences" close={() => open(null)} wide>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void run(async () => {
            const result = await api<Profile>('/api/profile', {
              version: p.version,
              name: f.get('name'),
              role: f.get('role'),
              timezone: f.get('timezone'),
              preferences: {
                ...prefs,
                minutes: Number(f.get('minutes')),
                instructions: f.get('instructions'),
                host: f.get('host'),
                analytics: f.has('analytics'),
                pauseSaves: f.has('pauseSaves'),
                inferModes: f.has('infer'),
              },
            })
            await refresh()
            if (p.role !== result.role) location.hash = ''
            open(null)
          })
        }}
      >
        <div className="fields">
          <label>
            Display name
            <input required name="name" maxLength={64} defaultValue={p.name} />
          </label>
          <label>
            Role
            <select name="role" defaultValue={p.role}>
              <option value="student">Student</option>
              <option value="parent">Parent</option>
              <option value={p.role === 'tutor' ? 'tutor' : 'teacher'}>Teacher or tutor</option>
            </select>
          </label>
        </div>
        <small>Your role changes your workspace and its tabs. Sharing needs separate permission.</small>
        <div className="fields">
          <label>
            Preferred AI
            <select name="host" defaultValue={prefs.host}>
              {[...assistants, 'Other'].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            Session length (min)
            <input type="number" required name="minutes" defaultValue={prefs.minutes} min="3" max="180" />
          </label>
        </div>
        <label>
          Time zone
          <input name="timezone" list="zones" defaultValue={p.timezone} required />
          <datalist id="zones">
            {Intl.supportedValuesOf('timeZone').map((v) => (
              <option value={v} key={v} />
            ))}
          </datalist>
        </label>
        <label>
          How should your tutor start?
          <select
            value={prefs.preferredMode || ''}
            onChange={(e) => {
              const m = MODES.find((m) => m === e.target.value)
              edit({ ...prefs, preferredMode: m, avoidModes: prefs.avoidModes.filter((v) => v !== m) })
            }}
          >
            <option value="">Adapt to the topic</option>
            {MODES.map((m) => (
              <option key={m} value={m}>
                {formats[m]}
              </option>
            ))}
          </select>
        </label>
        <details>
          <summary>Methods to avoid · {prefs.avoidModes.length}</summary>
          <div className="fields">
            {MODES.map((m) => (
              <label className="tick" key={m}>
                <input
                  type="checkbox"
                  disabled={
                    prefs.preferredMode === m ||
                    (prefs.avoidModes.length >= 6 && !prefs.avoidModes.includes(m))
                  }
                  checked={prefs.avoidModes.includes(m)}
                  onChange={(e) =>
                    edit({
                      ...prefs,
                      avoidModes: e.target.checked
                        ? [...prefs.avoidModes, m]
                        : prefs.avoidModes.filter((v) => v !== m),
                    })
                  }
                />
                {formats[m]}
              </label>
            ))}
          </div>
        </details>
        <label>
          Instructions for connected tutors
          <textarea
            name="instructions"
            maxLength={900}
            rows={3}
            defaultValue={prefs.instructions}
            placeholder="For example, show units on each line and give me time to think."
          />
        </label>
        <label className="tick">
          <input type="checkbox" name="pauseSaves" defaultChecked={prefs.pauseSaves} /> Pause saves from all
          connected assistants
        </label>
        <small>
          Assistants can still read your study record. You can save from the dashboard. To stop all access,
          revoke the connection.
        </small>
        <label className="tick">
          <input type="checkbox" name="infer" defaultChecked={prefs.inferModes} /> Compare later independent
          answers to suggest teaching methods.
        </label>
        <small>
          Turning this off stops comparisons. Your own feedback still guides the next lesson. Edit or remove
          it under History → Tell my tutor.
        </small>
        <label className="tick">
          <input type="checkbox" name="analytics" defaultChecked={prefs.analytics} /> Contribute optional
          weekly counts of setup and practice actions.
        </label>
        <small>
          These counters exclude your name, subject text, answers and account ID.{' '}
          <a href="/privacy" target="_blank" rel="noreferrer">
            Privacy notice
          </a>
        </small>
        <ErrorLine message={error} />
        {stale && (
          <p role="alert">
            Your preferences changed on another device. Copy any edits you want to keep, then close and reopen
            this form.
          </p>
        )}
        <button disabled={busy || stale} className="solid">
          Save preferences
        </button>
      </form>
    </Modal>
  )
}
export function Connections() {
  const { data, open } = useStudy()
  const { links, busy, error, run, load } = useConnections()
  const [secret, set] = useState('')
  const [rotating, rotate] = useState('')
  const [showKeys, show] = useState(false)
  const revoke = (type: string, id: string) =>
    run(async () => {
      await api('/api/connections/revoke', { type, id })
      set('')
      await load()
    })
  return (
    <Modal title="AI connections" close={() => open(null)} wide>
      <div className="stack">
        {links && (
          <>
            <div className="apart">
              <p className="dim">
                {links.providers.length + links.keys.length
                  ? 'Recent activity on this study record.'
                  : 'No assistants connected yet.'}
              </p>
              <button className="icon" aria-label="Refresh connections" onClick={() => run(load)}>
                <RefreshCw size={17} />
              </button>
            </div>
            {[...links.providers, ...links.keys].some(
              (g) => g.hasStatus !== false && !g.readAt && !g.savedAt,
            ) && (
              <small>
                Ask your assistant to check your grademy subjects, then refresh here. A save time appears
                after it saves work you approve.
              </small>
            )}
            {links.providers.map((g) => (
              <div className="apart divided" key={g.id}>
                <div>
                  <b>{g.host}</b>
                  {g.domain && <small>{g.domain}</small>}
                  <ConnectionProof status={g} write={g.scope.includes('study:write')} />
                </div>
                <button disabled={busy} className="textlink" onClick={() => revoke('oauth', g.id)}>
                  Revoke
                </button>
              </div>
            ))}
            {links.keys.map((g) => (
              <div className="apart divided" key={g.id}>
                <div>
                  <b>{g.label}</b>
                  <ConnectionProof status={g} write={!!g.canWrite} />
                  <small>Expires {stamp(g.expiresAt, data.profile.timezone)}</small>
                </div>
                {rotating === g.id ? (
                  <div>
                    <small>The old key will stop working immediately. Keep the same permissions?</small>
                    <div className="row">
                      <button
                        className="textlink"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            const result = await api<{ key: string }>('/api/connections/rotate', { id: g.id })
                            rotate('')
                            show(true)
                            set(result.key)
                            await load()
                          })
                        }
                      >
                        Replace key now
                      </button>
                      <button disabled={busy} className="textlink" onClick={() => rotate('')}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="row">
                    <button className="textlink" disabled={busy || !!secret} onClick={() => rotate(g.id)}>
                      Rotate key
                    </button>
                    <button className="textlink" disabled={busy} onClick={() => revoke('key', g.id)}>
                      Revoke
                    </button>
                  </div>
                )}
              </div>
            ))}
            <button className="solid start" onClick={() => open({ kind: 'setup' })}>
              Connect an AI <ArrowRight size={16} />
            </button>
            <Entry
              title="One-time study pass"
              detail={
                links.pass
                  ? 'Active · Review, replace or revoke'
                  : 'Share one subject summary with an assistant that can make web requests'
              }
              run={() => open({ kind: 'study-pass', subjectId: links.pass?.subjectId })}
            />
            <div className="server-url">
              <code>{location.origin}/mcp</code>
              <Copy label="Copy address" value={location.origin + '/mcp'} />
            </div>
            <small>
              {links.oauth
                ? 'Use OAuth in a compatible assistant. Review the return address before allowing access.'
                : 'This instance supports personal connection keys. A cloud assistant cannot reach your laptop’s localhost.'}
            </small>
            <details open={showKeys} onToggle={(event) => show(event.currentTarget.open)}>
              <summary>Personal connection key</summary>
              {!secret ? (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    void run(async () => {
                      const result = await api<{ key: string }>('/api/connections/key', {
                        label: f.get('label'),
                        canWrite: f.has('write'),
                      })
                      set(result.key)
                      await load()
                    })
                  }}
                >
                  <small>
                    For a trusted MCP client with bearer token support. Expires in 30 days. Never share this
                    key in a chat or a URL.
                  </small>
                  <label>
                    Client name
                    <input name="label" placeholder="e.g. Laptop assistant" required maxLength={48} />
                  </label>
                  <label className="tick">
                    <input type="checkbox" name="write" /> Allow this client to save study work
                  </label>
                  <button className="outline start" disabled={busy}>
                    <Plus size={16} /> Create connection key
                  </button>
                </form>
              ) : (
                <div className="stack">
                  <small>Shown once. Paste into the client’s private bearer token field.</small>
                  <code className="auth-key">{secret}</code>
                  <Copy value={secret} label="Copy connection key" />
                  <button onClick={() => set('')}>Done</button>
                </div>
              )}
            </details>
          </>
        )}
        {!links && busy && <p>Checking connections…</p>}
        <ErrorLine message={error} />
      </div>
    </Modal>
  )
}
export function Security() {
  const { open, data } = useStudy()
  const { links, run, load, busy, error } = useConnections()
  const [secret, set] = useState('')
  return (
    <Modal title="Sign-in and security" close={() => open(null)}>
      {secret ? (
        <SignInKey value={secret} allowPasskey={false} next={() => open(null)} />
      ) : (
        <div className="stack">
          <p>Keep your sign-in key safe. You can also register a passkey on this device.</p>
          {links?.passkeys.map((k) => (
            <div className="apart divided" key={k.credentialId}>
              <div>
                <b>Passkey</b>
                <small>Added {stamp(k.createdAt, data.profile.timezone)}</small>
              </div>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await api('/api/auth/passkey/remove', { credentialId: k.credentialId })
                    await load()
                  })
                }
              >
                Remove
              </button>
            </div>
          ))}
          {supportsPasskeys() && (
            <button
              className="solid start"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await addPasskey()
                  await load()
                })
              }
            >
              <Fingerprint size={17} /> Add a passkey
            </button>
          )}
          <details>
            <summary>Replace my sign-in key</summary>
            <p>
              The old key will stop working. Other browser sessions will be signed out. Passkeys and AI
              connections will remain active.
            </p>
            <button
              className="outline"
              disabled={busy}
              onClick={() => run(async () => set((await api<{ key: string }>('/api/auth/rotate', {})).key))}
            >
              Replace key and sign out other devices
            </button>
          </details>
          <ErrorLine message={error} />
        </div>
      )}
    </Modal>
  )
}
export function PersonalData() {
  const { data, open, refresh } = useStudy()
  return (
    <Modal title="Your data" close={() => open(null)} wide>
      <div className="stack">
        {data.work.some((w) => w.status === 'open' && w.paperDeadline) ? (
          <p>Backup and import are available after your timed paper ends.</p>
        ) : (
          <Portability workspace={data} refresh={refresh} />
        )}
        <button className="textlink start" onClick={() => open({ kind: 'delete' })}>
          Delete my account
        </button>
      </div>
    </Modal>
  )
}
export function Delete() {
  const { open } = useStudy()
  const { busy, run, error } = useTask()
  const [confirm, set] = useState('')
  return (
    <Modal title="Delete this account?" close={() => open(null)}>
      <div className="stack">
        <p>
          This permanently removes your study record, sign-in methods, invitations and any classes you own.
          Copies held by other services remain.
        </p>
        <label>
          Type DELETE to confirm
          <input autoComplete="off" value={confirm} onChange={(e) => set(e.target.value)} />
        </label>
        <ErrorLine message={error} />
        <button
          className="solid"
          disabled={busy || confirm !== 'DELETE'}
          onClick={() =>
            run(async () => {
              await api('/api/auth/delete', { confirm })
              location.replace('/')
            })
          }
        >
          Permanently delete account
        </button>
      </div>
    </Modal>
  )
}
export function SetupModal() {
  const { data, open } = useStudy()
  return (
    <Modal title="Set up your tutor" close={() => open(null)} wide>
      <SetupGuide compact profile={data.profile} subjects={data.subjects} />
    </Modal>
  )
}
