import { useState } from 'react'
import { emptySchedule, shiftDate, weekPlan, weekDates, type Schedule, type Pin } from '../domain/week'
import type { Plan, Workspace } from '../domain/types'
import { api } from './api'
import { useStudy } from './study'
import { Modal, ErrorLine, useTask, minutes, formatDate, dayOf } from './ui'
import './week.css'

function weekday(date: string) {
  return new Date(date + 'T12:00Z').toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}
function Blocks({
  plan,
  data,
  summary = true,
}: {
  summary?: boolean
  plan: ReturnType<typeof weekPlan>
  data: Workspace
}) {
  if (!plan.configured)
    return <p className="dim">Add the time you have left each day to fit in deadlines and reviews.</p>
  return (
    <div className="stack" aria-live="polite">
      {summary && (
        <p>
          <b>{minutes(plan.scheduled)} scheduled</b>
          {plan.unscheduled > 0 ? ' · ' + minutes(plan.unscheduled) + ' still to fit in' : ''}
        </p>
      )}
      {plan.days
        .filter((d) => d.minutes > 0)
        .map((d) => (
          <div key={d.date} className="week-line">
            <b>{weekday(d.date)}</b>
            <div>
              {d.blocks.map((b) => (
                <div className="apart" key={b.kind + b.id}>
                  <span>
                    {b.pinned
                      ? 'Pinned · '
                      : b.startAt
                        ? new Date(b.startAt).toLocaleTimeString('en-GB', {
                            timeZone: data.profile.timezone,
                            hour: '2-digit',
                            minute: '2-digit',
                          }) + ' · '
                        : ''}
                    {b.title}
                    <small>
                      {data.subjects.find((s) => s.id === b.subjectId)?.name}
                      {b.readyAt && b.readyAt > data.now
                        ? ' · after ' +
                          new Date(b.readyAt).toLocaleTimeString('en-GB', {
                            timeZone: data.profile.timezone,
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </small>
                  </span>
                  <span>{minutes(b.minutes)}</span>
                </div>
              ))}
              {d.free > 0 && <small>{minutes(d.free)} free</small>}
            </div>
          </div>
        ))}
      {plan.conflicts.map((v, i) => (
        <ErrorLine key={i} message={v} />
      ))}
      {plan.remaining.length > 0 && (
        <details>
          <summary>Still to fit in ({plan.remaining.length})</summary>
          {plan.remaining.map((b) => (
            <div key={b.kind + b.id} className="apart">
              <span>
                {b.title}
                <small>
                  {b.kind === 'review' ? 'Review from' : 'Due'} {formatDate(b.due)}
                </small>
              </span>
              <span>{minutes(b.minutes)}</span>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}
function EditWeek({ close }: { close: () => void }) {
  const { data, refresh } = useStudy()
  const { run, error, busy } = useTask()
  const [base] = useState(data)
  const [dates] = useState(() => weekDates(base.now, base.profile.timezone))
  const tasks = base.commitments.filter(
    (c) =>
      c.minutes > 0 &&
      !c.done &&
      base.subjects.some((s) => s.id === c.subjectId && !s.archived) &&
      !base.academic?.assessments.some((a) => a.commitmentId === c.id && a.status !== 'open'),
  )
  const original = base.schedule ?? emptySchedule()
  const [values, setValues] = useState(() =>
    dates.map((date) => String(original.days.find((d) => d.date === date)?.minutes ?? '')),
  )
  const [pins, setPins] = useState<Pin[]>(() =>
    original.pins.filter((p) => dates.includes(p.date) && tasks.some((c) => c.id === p.commitmentId)),
  )
  const days = dates.flatMap((date, i) =>
    values[i].trim() ? [{ date, minutes: Number(values[i]) || 0 }] : [],
  )
  const preview = weekPlan(base, { ...original, days, pins })
  const [key] = useState(() => crypto.randomUUID())
  const changed =
    original.version !== (data.schedule?.version ?? 0) ||
    base.sync?.revision !== data.sync?.revision ||
    dates[0] !== weekDates(data.now, data.profile.timezone)[0]
  const update = (i: number, changes: Partial<Pin>) =>
    setPins(pins.map((p, j) => (i === j ? { ...p, ...changes } : p)))
  return (
    <Modal title="Plan my week" close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            await api('/api/schedule', {
              version: original.version,
              days,
              pins,
              operationId: key,
              confirm: true,
            })
            await refresh()
            close()
          })
        }}
      >
        <p>
          Enter available minutes. Leave blank to follow your timetable or enter 0 for a day off. Times follow{' '}
          {base.profile.timezone}.
        </p>
        <p role="status">
          <strong>{minutes(preview.scheduled)} scheduled</strong>
          {preview.unscheduled > 0
            ? ' · ' + minutes(preview.unscheduled) + ' still to fit in'
            : preview.configured && !preview.conflicts.length && preview.scheduled > 0
              ? ' · All planned work fits'
              : ''}
        </p>
        <div className="week-inputs">
          {dates.map((date, i) => (
            <label key={date}>
              {weekday(date)}
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={1440}
                placeholder="Auto"
                value={values[i]}
                onChange={(e) => setValues(values.map((v, j) => (j === i ? e.target.value : v)))}
              />
              <small>
                {values[i] === '' ? 'Timetable' : Number(values[i]) === 0 ? 'Day off' : 'Minutes'}
              </small>
            </label>
          ))}
        </div>
        {pins.map((pin, i) => (
          <div key={i} className="week-pin">
            <label>
              Task
              <select
                required
                value={pin.commitmentId}
                onChange={(e) => update(i, { commitmentId: e.target.value })}
              >
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title} · {minutes(t.minutes)} left · due {formatDate(t.date)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Day
              <select value={pin.date} onChange={(e) => update(i, { date: e.target.value })}>
                {dates.map((d) => (
                  <option key={d} value={d}>
                    {weekday(d)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Minutes
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={1440}
                required
                value={pin.minutes || ''}
                onChange={(e) => update(i, { minutes: Number(e.target.value) })}
              />
            </label>
            <button
              type="button"
              className="textlink"
              onClick={() => setPins(pins.filter((_, j) => j !== i))}
            >
              Unpin
            </button>
          </div>
        ))}
        {tasks.length > 0 && pins.length < 50 && (
          <button
            type="button"
            className="textlink"
            onClick={() => {
              const task = tasks.find((t) => t.date >= dates[0]) ?? tasks[0]
              const day = preview.days.find((d) => d.free > 0 && d.date <= task.date) ?? preview.days[0]
              setPins([
                ...pins,
                { commitmentId: task.id, date: day.date, minutes: Math.min(day.minutes || 15, task.minutes) },
              ])
            }}
          >
            Pin a task to a day
          </button>
        )}
        <Blocks data={base} plan={preview} summary={false} />
        <small>
          Tasks, reviews and confirmed assessment sessions share your available time. Only the work you log
          counts towards your study total.
        </small>
        <ErrorLine
          message={changed ? 'Your study record changed. Reopen the week to use the latest version.' : error}
        />
        <button className="solid" disabled={busy || changed || preview.conflicts.length > 0}>
          Save week
        </button>
      </form>
    </Modal>
  )
}
export function WeekPlan() {
  const { data } = useStudy()
  const [editing, setEditing] = useState(false)
  const summary = weekPlan(data)
  return (
    <>
      <div className="apart">
        <h2>Looking ahead</h2>
        <button className="textlink" onClick={() => setEditing(true)}>
          Plan my week
        </button>
      </div>
      {summary.configured && (
        <details>
          <summary>
            {minutes(summary.scheduled)} scheduled
            {summary.unscheduled ? ' · ' + minutes(summary.unscheduled) + ' still to fit in' : ''}
          </summary>
          <Blocks data={data} plan={summary} />
        </details>
      )}
      {editing && <EditWeek close={() => setEditing(false)} />}
    </>
  )
}
function reviewLabel(review: Plan['reviews'][number], today: string, data: Workspace) {
  const zone = data.profile.timezone
  const start = review.readyAt && review.readyAt > data.now ? review.readyAt : undefined
  const date = start ? dayOf(start, zone) : ''
  if (date && date >= review.date) {
    const time = new Date(start!).toLocaleTimeString('en-GB', {
      timeZone: zone,
      hour: '2-digit',
      minute: '2-digit',
    })
    return (date === today ? 'Today' : formatDate(date)) + ' · after ' + time
  }
  if (review.date < today) return 'Ready now'
  return review.date === today ? 'Today' : formatDate(review.date)
}
export function ReviewList({
  reviews,
  today,
  subjectId,
}: {
  reviews: Plan['reviews']
  today: string
  subjectId?: string
}) {
  const { data, refresh, open } = useStudy()
  const [showAll, setAll] = useState(false)
  const { run, error, busy } = useTask()
  const settings: Schedule = data.schedule ?? emptySchedule()
  const change = (workId: string, action: 'defer' | 'dismiss' | 'restore', until?: string) =>
    void run(async () => {
      await api('/api/schedule', {
        version: settings.version,
        operationId: crypto.randomUUID(),
        confirm: true,
        review: { workId, action, until },
      })
      await refresh()
    })
  const hidden = settings.reviews
    .filter((e) => e.action === 'dismiss')
    .map((e) => data.work.find((w) => w.id === e.workId && (!subjectId || w.subjectId === subjectId)))
    .filter(Boolean)
  return (
    <>
      {(showAll ? reviews : reviews.slice(0, 5)).map((r) => (
        <div className="week-review" key={r.workId || r.subjectId + r.topic}>
          <div className="apart">
            <b>
              {!subjectId && data.subjects.length > 1
                ? data.subjects.find((s) => s.id === r.subjectId)?.name + ' · '
                : ''}
              {r.topic}
            </b>
            <span className="due">{reviewLabel(r, today, data)}</span>
          </div>
          <small>{r.reason}</small>
          {r.workId && (
            <details>
              <summary>Adjust review</summary>
              <div className="row">
                <button
                  className="textlink"
                  disabled={busy}
                  onClick={() => change(r.workId!, 'defer', shiftDate(r.date < today ? today : r.date, 1))}
                >
                  One day later
                </button>
                {r.deferred && (
                  <button className="textlink" disabled={busy} onClick={() => change(r.workId!, 'restore')}>
                    Original date
                  </button>
                )}
                <button className="textlink" onClick={() => open({ kind: 'work', id: r.workId! })}>
                  See earlier work
                </button>
                <button className="textlink" disabled={busy} onClick={() => change(r.workId!, 'dismiss')}>
                  Dismiss review
                </button>
              </div>
              <form
                className="row"
                onSubmit={(event) => {
                  event.preventDefault()
                  const date = String(new FormData(event.currentTarget).get('date'))
                  change(r.workId!, 'defer', date)
                }}
              >
                <label>
                  Review on
                  <input
                    name="date"
                    type="date"
                    required
                    min={shiftDate(today, 1)}
                    max={shiftDate(today, 365)}
                  />
                </label>
                <button className="textlink" disabled={busy}>
                  Move review
                </button>
              </form>
            </details>
          )}
        </div>
      ))}
      {reviews.length > 5 && (
        <button className="textlink" onClick={() => setAll(!showAll)}>
          {showAll ? 'Show fewer' : 'Show all ' + reviews.length + ' reviews'}
        </button>
      )}
      {hidden.length > 0 && (
        <details>
          <summary>Dismissed reviews</summary>
          {hidden.map(
            (w) =>
              w && (
                <div className="apart" key={w.id}>
                  {w.topic}
                  <button className="textlink" disabled={busy} onClick={() => change(w.id, 'restore')}>
                    Restore review
                  </button>
                </div>
              ),
          )}
        </details>
      )}
      <ErrorLine message={error} />
    </>
  )
}
