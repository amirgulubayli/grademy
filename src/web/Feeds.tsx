import { useEffect, useState } from 'react'
import type { Workspace } from '../domain/types'
import type { TimetableRule } from '../domain/academic'
import type { previewAcademic } from '../server/academic'
import type { FeedList } from '../server/feeds'
import type { AcademicChange } from '../server/academic-contracts'
import type { MoodleDeadline } from '../server/feeds-deadlines'
import { api } from './api'
import { ErrorLine, errorText, minutes, stamp, useTask } from './ui'

const path = '/api/academic/feeds'
type Review = {
  id: string
  ticket: string
  preview: Awaited<ReturnType<typeof previewAcademic>>
  before: TimetableRule[]
  deadlines: MoodleDeadline[]
}

function Time({ rule: r }: { rule: TimetableRule }) {
  return (
    <span>
      {r.date} · {r.start}–{r.end} {r.timezone} · {r.repeat}
      {r.until && r.until !== r.date && ' through ' + r.until}
      {r.exceptions.map((e) => (
        <small key={e.date}>
          {e.date}{' '}
          {e.moveTo ? 'moved to ' + e.moveTo.date + ' ' + e.moveTo.start + '–' + e.moveTo.end : 'skipped'}
        </small>
      ))}
    </span>
  )
}

function Changes({ review }: { review: Review }) {
  const { before, preview: p } = review
  const previous = new Map(before.map((r) => [r.id, r]))
  if (!p.changes.length)
    return (
      <div>
        <p>No busy times to update.</p>
        {p.warnings
          .filter((w) => !w.startsWith('This is a snapshot.'))
          .map((warning, i) => (
            <small key={i}>{warning}</small>
          ))}
      </div>
    )
  return (
    <div className="stack">
      {p.rules.map((r) => {
        const old = previous.get(r.id)
        if (old && JSON.stringify(old) === JSON.stringify(r)) return null
        return (
          <p key={r.id}>
            {old ? (
              <>
                Change <Time rule={old} /> to{' '}
              </>
            ) : (
              'Add '
            )}
            <Time rule={r} />
          </p>
        )
      })}
      {before
        .filter((old) => !p.rules.some((r) => r.id === old.id))
        .map((r) => (
          <p key={r.id}>
            Remove <Time rule={r} />
          </p>
        ))}
      {p.changes.map((m, i) => (
        <p key={i}>{m}</p>
      ))}
      {p.warnings.map((m, i) => (
        <small key={i}>{m}</small>
      ))}
      {p.issues.map((m, i) => (
        <ErrorLine key={i} message={m} />
      ))}
      {p.conflicts.map((c) => (
        <p key={c.assessmentId}>
          {p.assessments.find((a) => a.id === c.assessmentId)?.title} · {minutes(c.missing)} short.{' '}
          {c.suggestion}
        </p>
      ))}
      {[...p.removed, ...p.added].map((b, i) => (
        <p key={i}>
          {i < p.removed.length ? 'Remove' : 'Reserve'} {b.title} ·{' '}
          {b.startAt ? stamp(b.startAt, p.timezone) : b.date} · {minutes(b.minutes)}
        </p>
      ))}
    </div>
  )
}

type PreviewHomework = (change: AcademicChange) => void

function Homework({
  items,
  workspace,
  preview,
}: {
  items: MoodleDeadline[]
  workspace: Workspace
  preview: PreviewHomework
}) {
  const courses = workspace.subjects.filter((s) => !s.archived)
  return (
    <div className="stack">
      <b>Possible Moodle deadlines</b>
      <p>
        These events have no duration. Check the title and due time before adding homework. They do not block
        out time in your timetable.
      </p>
      {!courses.length && <p>Add a subject before planning homework.</p>}
      {items.map((d, i) => (
        <details key={i}>
          <summary>
            {d.title} · {d.dueDate} {d.dueTime} {d.timezone}
          </summary>
          {!!courses.length && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                preview({
                  assessment: {
                    ...d,
                    type: 'homework',
                    title: String(form.get('title')),
                    subjectId: String(form.get('subjectId')),
                    minutes: Number(form.get('minutes')),
                    source: 'Moodle calendar',
                  },
                })
              }}
            >
              <label>
                Homework title
                <input name="title" required maxLength={140} defaultValue={d.title} />
              </label>
              <label>
                Course
                <select name="subjectId" required defaultValue="">
                  <option value="" disabled>
                    Choose a course
                  </option>
                  {courses.map((c) => (
                    <option value={c.id} key={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Estimated minutes
                <input name="minutes" type="number" min={1} max={720} required />
              </label>
              <button className="outline start">Preview homework</button>
            </form>
          )}
        </details>
      ))}
    </div>
  )
}

export function Feeds({
  workspace,
  refresh,
  preview,
}: {
  workspace: Workspace
  refresh: () => Promise<void>
  preview: PreviewHomework
}) {
  const [data, setData] = useState<FeedList>()
  const [reviews, setReviews] = useState<Record<string, Review>>({})
  const [message, setMessage] = useState('')
  const { busy, run, error, say } = useTask()
  const zone = workspace.profile.timezone
  useEffect(() => {
    let disposed = false
    async function load() {
      const list = await api<FeedList>(path)
      if (disposed) return
      setData(list)
      if (!list.enabled) return
      let checked = false
      for (const feed of list.feeds) {
        if (disposed) return
        if (!feed.auto || Date.now() - feed.checked < 900000) continue
        try {
          const review = await api<Review>(path, { action: 'refresh', id: feed.id })
          if (disposed) return
          checked = true
          setReviews((current) => ({ ...current, [feed.id]: review }))
        } catch (e) {
          if (!disposed) say(errorText(e))
        }
      }
      if (!disposed && checked) {
        const latest = await api<FeedList>(path)
        if (!disposed) setData(latest)
      }
    }
    void load().catch((e) => {
      if (!disposed) say(errorText(e))
    })
    return () => {
      disposed = true
    }
  }, [workspace.profile.id])
  function dismiss(id: string) {
    setReviews((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
  }
  function check(input: unknown) {
    void run(async () => {
      setMessage('')
      const review = await api<Review>(path, input)
      setReviews((current) => ({ ...current, [review.id]: review }))
      setData(await api<FeedList>(path))
    })
  }
  return (
    <details>
      <summary>
        Moodle and university calendars{' '}
        {Object.values(reviews).some((r) => r.preview.canApply || r.deadlines.length) &&
          '· Changes to review'}
      </summary>
      <div className="stack">
        {error && <ErrorLine message={error} />}
        {message && <p role="status">{message}</p>}
        {data && !data.enabled && (
          <p>Subscriptions are disabled on this instance. Use Import timetable for an iCalendar file.</p>
        )}
        {data?.enabled && (
          <>
            <p>
              Use a private iCalendar export link from {data.hosts.join(', ')}. Grademy encrypts the link and
              reads the calendar to preview busy times. Moodle may also show task titles for review. Only
              confirmed items enter your plan. Events without a duration may be skipped.
            </p>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                e.currentTarget.reset()
                check({
                  action: 'subscribe',
                  url: form.get('url'),
                  source: form.get('source'),
                  auto: form.has('auto'),
                })
              }}
            >
              <label>
                Calendar source
                <select name="source">
                  <option>Moodle</option>
                  <option>University</option>
                </select>
              </label>
              <label>
                Private HTTPS link
                <input name="url" type="password" autoComplete="off" maxLength={4096} required />
              </label>
              <label>
                <input type="checkbox" name="auto" /> Check for changes when I open this timetable, up to once
                every 15 minutes
              </label>
              <button className="outline start" disabled={busy}>
                Save feed and preview
              </button>
            </form>
          </>
        )}
        {!!data?.feeds.length && (
          <small>Disconnect deletes the saved link. Previously confirmed times stay in your plan.</small>
        )}
        {data?.feeds.map((f) => {
          const r = reviews[f.id]
          return (
            <div className="academic-day" key={f.id}>
              <b>
                {f.source} · {f.host}
              </b>
              <small>
                Checked {stamp(f.checked, zone)} · {f.auto ? 'Checks on open' : 'Manual refresh'}
              </small>
              {f.source === 'Moodle' && (data.enabled || f.background === 1) && (
                <div className="stack">
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={!!f.background}
                      onChange={(e) => {
                        const enabled = e.currentTarget.checked
                        void run(async () => {
                          await api(path, { action: 'background', id: f.id, enabled })
                          setData(await api<FeedList>(path))
                        })
                      }}
                    />{' '}
                    Check hourly and share upcoming deadline titles and times with my connected tutors
                  </label>
                  {!!f.background && (
                    <small>
                      {f.failed
                        ? 'Refresh failed. Your tutor will wait for a fresh calendar.'
                        : f.refreshed
                          ? 'Last synced ' + stamp(f.refreshed, zone)
                          : 'First check queued. Refresh now to see deadlines.'}{' '}
                      Turn this off to delete the synced list.
                    </small>
                  )}
                  {!!f.background &&
                    !f.failed &&
                    !r &&
                    f.upcoming?.slice(0, 4).map((d, i) => (
                      <small key={i}>
                        {d.title} · {d.dueDate} {d.dueTime} {d.timezone}
                      </small>
                    ))}
                </div>
              )}
              <div className="row">
                {data.enabled && (
                  <button
                    type="button"
                    className="outline"
                    disabled={busy}
                    onClick={() => check({ action: 'refresh', id: f.id })}
                  >
                    Refresh feed
                  </button>
                )}
                <button
                  type="button"
                  className="textlink"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await api(path, { action: 'disconnect', id: f.id })
                      dismiss(f.id)
                      setData(await api<FeedList>(path))
                      setMessage('Feed disconnected.')
                    })
                  }
                >
                  Disconnect
                </button>
              </div>
              {r && (
                <>
                  {!!r.deadlines.length && (
                    <Homework key={f.checked} items={r.deadlines} workspace={workspace} preview={preview} />
                  )}
                  <Changes review={r} />
                  {r.preview.canApply && (
                    <button
                      type="button"
                      className="solid"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api(path, {
                            action: 'apply',
                            id: r.id,
                            ticket: r.ticket,
                            version: r.preview.version,
                            previewId: r.preview.previewId,
                            operationId: crypto.randomUUID(),
                            confirm: true,
                          })
                          setReviews({})
                          setMessage(
                            'Timetable updated. Refresh other feeds to review them against the new plan.',
                          )
                          await refresh()
                        })
                      }
                    >
                      Confirm timetable changes
                    </button>
                  )}
                  <button type="button" className="textlink" disabled={busy} onClick={() => dismiss(f.id)}>
                    Dismiss preview
                  </button>
                </>
              )}
            </div>
          )
        })}
      </div>
    </details>
  )
}
