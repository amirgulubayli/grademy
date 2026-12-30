import { useState, useEffect } from 'react'
import { api } from './api'
import { ErrorLine, useTask } from './ui'
import type { Workspace } from '../domain/types'
import { MoodleSync } from './MoodleSync'
import { MoodleExtension } from './MoodleExtension'
type Draft = { preview: string; proposal: { modules: { name: string; objectives: { label: string }[] }[] } }
export function Moodle({ workspace, refresh }: { workspace: Workspace; refresh: () => Promise<void> }) {
  return (
    <div key={workspace.profile.id}>
      <TabLink />
      <MoodleSync timezone={workspace.profile.timezone} hasSubjects={!!workspace.subjects.length} />
      <MoodleOutline refresh={refresh} />
      <MoodleExtension refresh={refresh} />
    </div>
  )
}
function MoodleOutline({ refresh }: { refresh: () => Promise<void> }) {
  const { busy, error, run } = useTask()
  const [sites, setSites] = useState<string[]>()
  const [courses, setCourses] = useState<{ id: number; name: string }[]>()
  const [draft, setDraft] = useState<Draft & { operationId: string }>()
  return (
    <details
      onToggle={(e) => {
        if (!e.currentTarget.open) {
          setDraft(undefined)
          setCourses(undefined)
          e.currentTarget.querySelector('form')?.reset()
        } else if (!sites)
          void run(async () => setSites((await api<{ sites: string[] }>('/api/academic/moodle')).sites))
      }}
    >
      <summary>Import a Moodle course</summary>
      {sites && !sites.length && (
        <p>Your school can enable course imports. You can also share your syllabus with your tutor.</p>
      )}
      {!!sites?.length && !draft && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            const form = e.currentTarget
            const f = new FormData(form)
            void run(async () => {
              const body = { host: f.get('host'), token: f.get('token') }
              if (!courses) {
                const result = await api<{ courses: { id: number; name: string }[] }>(
                  '/api/academic/moodle',
                  body,
                )
                if (!result.courses.length) throw Error('No courses available to import.')
                setCourses(result.courses)
              } else {
                const result = await api<Draft>('/api/academic/moodle', {
                  ...body,
                  courseId: Number(f.get('course')),
                })
                form.reset()
                setDraft({ ...result, operationId: crypto.randomUUID() })
                setCourses(undefined)
              }
            })
          }}
        >
          <p>
            Only use a web service token your school authorises for Grademy. Grademy sends it to the selected
            Moodle site to read your course list and section names. It isn’t saved. Never use your password.
          </p>
          <label>
            Moodle site
            <select name="host" onChange={() => setCourses(undefined)}>
              {sites.map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
          <label>
            Web service token
            <input
              name="token"
              type="password"
              autoComplete="off"
              required
              minLength={16}
              maxLength={256}
              onChange={() => setCourses(undefined)}
            />
          </label>
          {courses && (
            <label>
              Course
              <select name="course">
                {courses.map((c) => (
                  <option value={c.id} key={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="solid start" disabled={busy}>
            {courses ? 'Review outline' : 'Find my courses'}
          </button>
        </form>
      )}
      {draft && (
        <div className="stack">
          <h3>{draft.proposal.modules[0].name}</h3>
          <ul>
            {draft.proposal.modules[0].objectives.map((o) => (
              <li key={o.label}>{o.label}</li>
            ))}
          </ul>
          <p>
            Only these topic names and the Moodle course reference will be saved. Grades and files stay in
            Moodle.
          </p>
          <div className="row">
            <button
              disabled={busy}
              className="solid"
              onClick={() =>
                run(async () => {
                  await api('/api/academic/moodle', { action: 'apply', input: { ...draft, confirm: true } })
                  await refresh()
                })
              }
            >
              Add course
            </button>
            <button className="textlink" disabled={busy} onClick={() => setDraft(undefined)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      <ErrorLine message={error} />
    </details>
  )
}

function TabLink() {
  const [linked, setLinked] = useState<{ courses: { name: string }[] } | null>(null)
  const { busy, error, run } = useTask()
  const path = '/api/academic/browser'
  useEffect(() => {
    let active = true
    async function check() {
      try {
        const { browser } = await api<{ browser: typeof linked }>(path)
        if (active) setLinked(browser)
      } catch {}
    }
    void check()
    const timer = setInterval(check, 15000)
    window.addEventListener('focus', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [])
  return (
    <section className="stack" style={{ paddingBlock: '16px' }}>
      <h3>{linked ? 'Browser linked' : 'Study from an open tab'}</h3>
      {linked ? (
        <>
          <p>
            {linked.courses.length
              ? 'Your tutor can see ' + linked.courses.map((c) => c.name).join(', ') + '.'
              : 'Open a UCL Moodle course in your linked browser. It can take a minute to appear.'}
          </p>
          <button
            disabled={busy}
            className="textlink start"
            onClick={() =>
              void run(async () => {
                await api(path, { action: 'stop' })
                setLinked(null)
              })
            }
          >
            Stop sharing tabs
          </button>
          <ErrorLine message={error} />
        </>
      ) : (
        <>
          <p>
            If your AI can see your browser, ask it to find your open Moodle course. Otherwise, link Chrome or
            Edge once to share UCL course headings and material titles while the tabs are open.
          </p>
          <a className="solid start" href="/grademy-moodle.zip" download>
            Get the browser extension
          </a>
          <small>
            Unzip the download. In Extensions, enable Developer mode and choose Load unpacked. On this page,
            open the extension and choose Link this browser.
          </small>
        </>
      )}
    </section>
  )
}
