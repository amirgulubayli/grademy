import { useEffect, useState } from 'react'
import type { MoodleConnection } from '../server/moodle-sync'
import { topicKey } from '../domain/evidence'
import { save, useStudy } from './study'
import { api } from './api'
import { ErrorLine, errorText, useTask } from './ui'
import './moodle.css'

const path = '/api/academic/moodle-sync'
type Result = { enabled: boolean; connection: MoodleConnection | null }
type Props = { timezone: string; hasSubjects: boolean }
type SiteCourse = { id: number; name: string }

export function MoodleSync(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <details className="moodle-sync" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Moodle sync</summary>
      {open && <SyncPanel {...props} />}
    </details>
  )
}

function SyncPanel({ timezone, hasSubjects }: Props) {
  const { busy, error, run, say } = useTask()
  const [data, setData] = useState<Result>()
  const [sites, setSites] = useState<string[]>([])
  const [courses, setCourses] = useState<SiteCourse[]>()
  const [selected, setSelected] = useState<number[]>([])
  const [consent, setConsent] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    let active = true
    void Promise.all([api<Result>(path), api<{ sites: string[] }>('/api/academic/moodle')])
      .then(([result, list]) => {
        if (active) {
          setSites(list.sites)
          setData(result)
        }
      })
      .catch((e) => {
        if (active) say(errorText(e))
      })
    return () => {
      active = false
    }
  }, [say])

  const connection = data?.connection
  function reset() {
    setCourses(undefined)
    setConsent(false)
    setSelected([])
    setStatus('')
    say('')
  }
  function change(action: 'refresh' | 'disconnect') {
    if (!connection) return
    void run(async () => {
      setStatus('')
      const next = await api<Result>(path, { action, id: connection.id })
      setData(next)
      setConfirming(false)
      if (!next.connection) setStatus('Moodle disconnected.')
      else if (!next.connection.failed) setStatus('Moodle checked.')
    })
  }
  return (
    <div className="stack">
      {error && <ErrorLine message={error} />}
      <div role="status" hidden={!!error || (!!data && !status && !busy)}>
        {busy ? 'Contacting Moodle…' : data ? status : 'Checking your connection…'}
      </div>
      {connection ? (
        <>
          <div>
            <b>{connection.host}</b>
            <small>
              Last synced {date(connection.checked, timezone)} · {timezone}
            </small>
            {(!data?.enabled || connection.failed || Date.now() - connection.checked > 7200000) && (
              <p role="alert">
                The last sync may be out of date. Check dates directly in Moodle before planning.
              </p>
            )}
          </div>
          {confirming ? (
            <div className="stack">
              <p>
                Disconnecting stops updates and removes the stored token and Moodle snapshot. Anything you
                saved separately stays in your study history.
              </p>
              <div className="row">
                <button className="solid" disabled={busy} onClick={() => change('disconnect')}>
                  Confirm disconnect
                </button>
                <button className="textlink" disabled={busy} onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="row">
              <button className="outline" disabled={busy || !data?.enabled} onClick={() => change('refresh')}>
                Refresh now
              </button>
              <button className="textlink" disabled={busy} onClick={() => setConfirming(true)}>
                Disconnect Moodle
              </button>
            </div>
          )}
          {connection.changes.length > 0 && (
            <div>
              <b>Latest changes</b>
              <ul>
                {connection.changes.map((change, i) => (
                  <li key={i}>{change}</li>
                ))}
              </ul>
            </div>
          )}
          <div>
            {connection.courses.map((course) => (
              <Course key={course.id} host={connection.host} course={course} timezone={timezone} />
            ))}
          </div>
          <p>
            Your connected tutor can use these courses when you next ask what to study. Changes to your plan
            still need your approval.
          </p>
        </>
      ) : (
        data && (
          <>
            {data.enabled && sites.length ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const form = e.currentTarget
                  const values = new FormData(form)
                  void run(async () => {
                    setStatus('')
                    const login = { host: values.get('host'), token: values.get('token') }
                    if (!courses) {
                      const result = await api<{ courses: SiteCourse[] }>('/api/academic/moodle', login)
                      if (!result.courses.length)
                        throw Error('Moodle didn’t return any courses for this account.')
                      setCourses(result.courses)
                    } else if (consent && selected.length && selected.length <= 6) {
                      const result = await api<Result>(path, {
                        action: 'connect',
                        ...login,
                        courseIds: selected,
                        confirm: true,
                      })
                      form.reset()
                      reset()
                      setData(result)
                      setStatus('Moodle connected.')
                    }
                  })
                }}
              >
                <p>
                  Use a web service token your school authorises for grademy. Keep it out of chat and never
                  enter your Moodle password here.
                </p>
                <label>
                  Moodle site
                  <select name="host" disabled={busy} onChange={reset}>
                    {sites.map((site) => (
                      <option key={site}>{site}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Web service token
                  <input
                    name="token"
                    type="password"
                    autoComplete="off"
                    minLength={16}
                    maxLength={256}
                    required
                    onChange={reset}
                    disabled={busy}
                  />
                </label>
                {courses && (
                  <>
                    <fieldset disabled={busy}>
                      <legend>Choose up to six courses</legend>
                      {courses.map((c) => (
                        <label key={c.id} className="tick">
                          <input
                            type="checkbox"
                            checked={selected.includes(c.id)}
                            disabled={selected.length >= 6 && !selected.includes(c.id)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked ? [...selected, c.id] : selected.filter((id) => id !== c.id),
                              )
                            }
                          />
                          {c.name}
                        </label>
                      ))}
                    </fieldset>
                    <p>
                      Grademy encrypts your token and checks these courses hourly. Connected tutors can see
                      course outlines, resource titles, assignments, submission status, grades and feedback
                      where available. Files stay in Moodle.
                    </p>
                    <label className="tick">
                      <input
                        type="checkbox"
                        checked={consent}
                        required
                        disabled={busy}
                        onChange={(e) => setConsent(e.target.checked)}
                      />
                      Allow grademy to save my token and sync these courses.
                    </label>
                  </>
                )}
                <button
                  className="solid start"
                  disabled={busy || (!!courses && (!selected.length || !consent))}
                >
                  {courses ? 'Connect Moodle' : 'Find my courses'}
                </button>
              </form>
            ) : (
              <p>Automatic Moodle sync is unavailable on this server.</p>
            )}
            <small>
              Without a token, use “Import from your browser” for a course outline
              {hasSubjects ? ' or “Moodle and university calendars” for deadlines' : ''}.
            </small>
          </>
        )
      )}
    </div>
  )
}

function date(value: number, timezone: string) {
  return new Date(value).toLocaleString('en-GB', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function ItemLink({ host, item }: { host: string; item: { url: string; name: string } }) {
  return item.url.startsWith('https://' + host + '/') ? (
    <a href={item.url} target="_blank" rel="noreferrer">
      {item.name}
    </a>
  ) : (
    <>{item.name}</>
  )
}

function SaveSubject({ host, course }: { host: string; course: MoodleConnection['courses'][number] }) {
  const { data, refresh } = useStudy()
  const { busy, error, run, say } = useTask()
  const [operation, review] = useState('')
  const [name, setName] = useState(course.name.slice(0, 96).trim())
  const source = host + ' · Moodle course ' + course.id
  const topics = [
    ...new Map(
      course.sections.map((section) => {
        const label = section.slice(0, 130).trim()
        return [topicKey(label), label] as const
      }),
    ).values(),
  ]
  if (data.subjects.some((s) => s.source === source || topicKey(s.name) === topicKey(course.name))) {
    return <p>This course is already in Subjects.</p>
  }
  if (!operation)
    return (
      <button className="textlink" onClick={() => review(crypto.randomUUID())}>
        Save as subject
      </button>
    )
  const duplicate = data.subjects.some((s) => topicKey(s.name) === topicKey(name.trim()))
  return (
    <div className="stack">
      <label>
        Subject name
        <input value={name} disabled={busy} maxLength={96} onChange={(e) => setName(e.target.value)} />
      </label>
      {!!topics.length && (
        <ul>
          {topics.map((topic) => (
            <li key={topic}>{topic}</li>
          ))}
        </ul>
      )}
      <small>Source · {source}</small>
      <p>
        This saves a separate subject with {topics.length ? 'the topics shown' : 'no topics yet'}. Moodle
        updates won’t overwrite your outline.
      </p>
      {duplicate && <p>You already have a subject with this name.</p>}
      <ErrorLine message={error} />
      <div className="row">
        <button
          className="solid"
          disabled={busy || duplicate || !name.trim()}
          onClick={() =>
            void run(async () => {
              await save('save_course', { name: name.trim(), topics, source }, operation)
              await refresh()
              review('')
            })
          }
        >
          Confirm subject
        </button>
        <button
          className="textlink"
          disabled={busy}
          onClick={() => {
            say('')
            review('')
          }}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function Course({
  host,
  course,
  timezone,
}: {
  host: string
  course: MoodleConnection['courses'][number]
  timezone: string
}) {
  return (
    <details>
      <summary>{course.name}</summary>
      {course.partial && <small>Some information is unavailable. Check Moodle for the full course.</small>}
      <SaveSubject key={JSON.stringify([course.name, course.sections])} host={host} course={course} />
      {!!course.assignments.length && (
        <div>
          <b>Assignments</b>
          {[...course.assignments]
            .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity))
            .map((item) => (
              <div key={item.id} className="moodle-item">
                <ItemLink host={host} item={item} />
                <small>
                  {item.dueAt ? 'Due ' + date(item.dueAt, timezone) : 'No due date listed'}
                  {item.status ? ' · ' + item.status : ''}
                </small>
                {(item.grade || item.feedback) && (
                  <details>
                    <summary>Grade and feedback</summary>
                    {item.grade && <b>{item.grade}</b>}
                    {item.feedback && <p>{item.feedback}</p>}
                  </details>
                )}
              </div>
            ))}
        </div>
      )}
      {!!course.sections.length && (
        <details>
          <summary>Course outline</summary>
          <ul>
            {course.sections.map((name, i) => (
              <li key={i}>{name}</li>
            ))}
          </ul>
        </details>
      )}
      {!!course.resources.length && (
        <details>
          <summary>Resources in Moodle</summary>
          {course.resources.map((item, i) => (
            <div className="moodle-item" key={i}>
              <ItemLink host={host} item={item} />
              <small>{[item.section, item.kind].filter(Boolean).join(' · ')}</small>
            </div>
          ))}
        </details>
      )}
    </details>
  )
}
