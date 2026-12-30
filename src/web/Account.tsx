import { SessionConsent } from './SessionConsent'
import { useEffect, useState } from 'react'
import { ReminderSettings } from './CheckIns'
import { ArrowRight, Fingerprint, LogOut, Plus, RefreshCw } from 'lucide-react'
import { MODES, type Profile } from '../domain/types'
import { Copy, Entry, ErrorLine, Modal, assistants, formats, stamp, useTask } from './ui'
import { api, selectAccount } from './api'
import { startGoogle } from './google'
import { useStudy } from './study'
import { addPasskey, SignInKey, supportsPasskeys } from './Access'
import { SetupGuide } from './Site'
import { readSetup, type SetupChoice } from './setup'
import { Portability } from './Portability'
import type { ConnectionStatus, ConnectionsData } from './ConnectionStatus'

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
          <Entry title="Teaching preferences" run={() => open({ kind: 'preferences' })} />
          <Entry title="AI connections" run={() => open({ kind: 'connections' })} />
          <Entry title="Sign-in and security" run={() => open({ kind: 'access' })} />
          <Entry title="Your data" run={() => open({ kind: 'data' })} />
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
        <small>
          Your role determines which tabs you see. Changing it never gives you access to someone else’s work.
        </small>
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
          While saves are paused, your assistants can still read your record and you can edit it here. To stop
          an assistant reading it, revoke its access in AI connections.
        </small>
        <label className="tick">
          <input type="checkbox" name="infer" defaultChecked={prefs.inferModes} /> Use later answers to
          suggest how to teach me
        </label>
        <small>
          Grademy compares what you remember without hints after different kinds of lessons. You can always
          tell your tutor what helped in History, even if you turn this off.
        </small>
        <label className="tick">
          <input type="checkbox" name="analytics" defaultChecked={prefs.analytics} /> Share usage counts each
          week
        </label>
        <small>
          We count how often people set up a tutor or practise. These totals leave out your name, account ID,
          subjects and answers.{' '}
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
              <button className="solid start" onClick={() => open({ kind: 'setup' })}>
                Connect an AI <ArrowRight size={16} />
              </button>
              <button className="icon" aria-label="Refresh connections" onClick={() => run(load)}>
                <RefreshCw size={17} />
              </button>
            </div>
            {!links.providers.length && !links.keys.length && (
              <p className="dim">
                Connect the AI you study with to give your tutor access to your saved work. You can review or
                remove that access here.
              </p>
            )}
            {[...links.providers, ...links.keys].some(
              (g) => g.hasStatus !== false && !g.readAt && !g.savedAt,
            ) && (
              <small>
                Ask your tutor which subjects it can see in Grademy, then refresh this list to check the
                connection.
              </small>
            )}
            {links.providers.map((g) => (
              <div className="apart divided" key={g.id}>
                <div>
                  <b>{g.host}</b>
                  {g.domain && <small>{g.domain}</small>}
                  <ConnectionProof status={g} write={g.scope.includes('study:write')} />
                  {g.scope.includes('study:write') && g.hasStatus && (
                    <SessionConsent type="oauth" id={g.id} routineUntil={g.routineUntil} onChange={load} />
                  )}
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
                  {!!g.canWrite && (
                    <SessionConsent type="key" id={g.id} routineUntil={g.routineUntil} onChange={load} />
                  )}
                  <small>Expires {stamp(g.expiresAt, data.profile.timezone)}</small>
                </div>
                {rotating === g.id ? (
                  <div>
                    <small>
                      The new key will keep the same permissions and the old one will stop working
                      immediately.
                    </small>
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
            <Entry
              title="One-time study pass"
              detail={links.pass ? 'Active' : undefined}
              run={() => open({ kind: 'study-pass', subjectId: links.pass?.subjectId })}
            />
            <details>
              <summary>Server address</summary>
              <div className="server-url">
                <code>{location.origin}/mcp</code>
                <Copy label="Copy address" value={location.origin + '/mcp'} />
              </div>
            </details>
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
                    Create a key only for a trusted MCP client that accepts bearer tokens. It expires after 30
                    days. Never share it in a chat or a URL.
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
                  <small>
                    Copy this key into your client’s private bearer token field now. You won’t be able to see
                    it again.
                  </small>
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
  const [google, setGoogle] = useState<{ enabled: boolean; linked?: boolean; hasKey?: boolean }>()
  const [removing, remove] = useState(false)
  const [problem, setProblem] = useState(false)
  useEffect(() => {
    let active = true
    void api<NonNullable<typeof google>>('/api/auth/google/status')
      .then((status) => {
        if (active) setGoogle(status)
      })
      .catch(() => {
        if (active) setProblem(true)
      })
    return () => {
      active = false
    }
  }, [])
  const firstKey = google?.enabled && google.hasKey === false
  return (
    <Modal title="Sign-in and security" close={() => open(null)}>
      {secret ? (
        <SignInKey value={secret} allowPasskey={false} next={() => open(null)} />
      ) : (
        <div className="stack">
          {google?.enabled && (
            <div className="stack divided">
              <div className="apart">
                <strong>Google{google.linked ? ' · Connected' : ''}</strong>
                {!google.linked ? (
                  <button className="textlink" disabled={busy} onClick={() => run(() => startGoogle('link'))}>
                    Link Google
                  </button>
                ) : (
                  !firstKey &&
                  !removing && (
                    <button className="textlink" disabled={busy} onClick={() => remove(true)}>
                      Remove Google
                    </button>
                  )
                )}
              </div>
              {!google.linked && (
                <small>Link Google while you’re signed in so you can get back in if you lose your key.</small>
              )}
              {firstKey && <small>Save a sign-in key before removing Google.</small>}
              {removing && (
                <>
                  <p>
                    Removing Google signs you out on other devices. Make sure you have your sign-in key before
                    you continue.
                  </p>
                  <div className="row">
                    <button
                      className="outline"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          await api('/api/auth/google/unlink', { confirm: true })
                          setGoogle({ enabled: true, linked: false, hasKey: true })
                          remove(false)
                        })
                      }
                    >
                      Remove and sign out other devices
                    </button>
                    <button disabled={busy} onClick={() => remove(false)}>
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {problem && (
            <ErrorLine message="Couldn’t check Google sign-in. Reopen your settings to try again." />
          )}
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
            <summary>{firstKey ? 'Create a sign-in key' : 'Replace my sign-in key'}</summary>
            <p>
              {!firstKey && 'The old key will stop working. '}Other browser sessions will be signed out.
              Passkeys and AI connections will remain active.
            </p>
            <button
              className="outline"
              disabled={busy}
              onClick={() => run(async () => set((await api<{ key: string }>('/api/auth/rotate', {})).key))}
            >
              {firstKey ? 'Create' : 'Replace'} key and sign out other devices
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
export function SetupModal({ initial }: { initial?: SetupChoice }) {
  const { data, open, refresh } = useStudy()
  const [choice, select] = useState(() => initial ?? readSetup('', data.profile.preferences.host))
  return (
    <Modal
      title={choice.host === 'NotebookLM' ? 'Set up NotebookLM' : 'Connect your AI'}
      close={() => open(null)}
      wide
    >
      <SetupGuide
        compact
        profile={data.profile}
        choice={choice}
        onSelect={select}
        onDone={() => {
          open(null)
          location.hash = 'progress'
          void refresh().catch(() => {})
        }}
      />
    </Modal>
  )
}
