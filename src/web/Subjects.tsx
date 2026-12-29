import { CourseOutline } from './CourseOutline'
import { useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Plus } from 'lucide-react'
import { topicKey } from '../domain/evidence'
import { subjectPrompt } from '../domain/prompts'
import { CalendarExport, Summary } from './Sessions'
import type { Commitment, Subject } from '../domain/types'
import { classCheckInChanged, type ClassCheckIn } from '../domain/checkins'
import { RequestError } from './api'
import { Entry, ErrorLine, Modal, Square, dayOf, formatDate, minutes, useTask } from './ui'
import { save, useStudy } from './study'

import { PlacementPanel } from './Placement'

function fields(s: Subject) {
  const { id, name, goal, source, deadline, colour, version, archived } = s
  return { id, name, goal, source, deadline, colour, version, archived }
}
export function EditSubject({ subject }: { subject?: Subject }) {
  const { data, refresh, open } = useStudy()
  const { busy, run, error } = useTask()
  const [name, setName] = useState(subject?.name || '')
  const [topics, setTopics] = useState(subject?.topics.join('\n') || '')
  const [operation] = useState(() => crypto.randomUUID())
  const [deadline, changeDate] = useState(subject?.deadline || '')
  const outline = topics
    .split(/[,\n]/)
    .map((t) => t.trim())
    .filter(Boolean)
  const removed =
    subject?.topics.filter((topic) => !outline.some((t) => topicKey(t) === topicKey(topic))) || []
  const clearingDate = !!subject?.deadline && !deadline
  return (
    <Modal title={subject ? 'Edit subject' : 'Add a subject'} close={() => open(null)}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void run(async () => {
            const result = await save(
              'save_course',
              {
                ...(subject ? fields(subject) : {}),
                name,
                topics:
                  subject && (subject.topics.length > 80 || topics === subject.topics.join('\n'))
                    ? undefined
                    : outline,
                goal: f.get('goal'),
                deadline: f.get('deadline'),
                source: f.get('source'),
              },
              operation,
            )
            await refresh()
            if (!subject && location.hash.startsWith('#history')) location.hash = 'history/' + result.id
            else location.hash = !subject && data.subjects.length === 0 ? 'progress' : 'subjects/' + result.id
            open(null)
          })
        }}
      >
        <label>
          Subject name
          <input
            name="name"
            placeholder="A level Maths"
            autoComplete="off"
            required
            maxLength={96}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          What are you working towards?
          <input
            name="goal"
            maxLength={600}
            placeholder="Optional goal or qualification"
            defaultValue={subject?.goal}
          />
        </label>
        <label>
          Exam or target date
          <input name="deadline" type="date" value={deadline} onChange={(e) => changeDate(e.target.value)} />
        </label>
        <label>
          Topics
          <textarea
            rows={3}
            readOnly={!!subject && subject.topics.length > 80}
            name="topics"
            placeholder="One topic per line, or separate with commas"
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
          />
        </label>
        <label>
          Course reference
          <input
            name="source"
            maxLength={1200}
            defaultValue={subject?.source}
            placeholder="Syllabus link, edition, page or section"
          />
        </label>
        {subject && (
          <small>
            To rename a topic and keep its earlier work, choose “Update course”.
            {subject.topics.length > 80 ? ' This outline is read-only here.' : ''}
          </small>
        )}
        {(removed.length > 0 || clearingDate) && (
          <label className="tick" key={JSON.stringify([removed, clearingDate])}>
            <input required type="checkbox" />
            <span>
              {removed.length > 0 ? 'Remove from the outline · ' + removed.join(', ') + '. ' : ''}
              {clearingDate ? 'Clear the target date. ' : ''}Saved work stays in History.
            </span>
          </label>
        )}
        <ErrorLine message={error} />
        <button disabled={busy || !name.trim()} className="solid">
          {subject ? 'Save changes' : 'Add subject'}
          <ArrowRight size={16} />
        </button>
      </form>
    </Modal>
  )
}
export function EditCommitment({
  subjectId,
  item,
  classCheckIn,
}: {
  subjectId: string
  item?: Commitment
  classCheckIn?: ClassCheckIn
}) {
  const { data, refresh, open } = useStudy()
  const { busy, run, error } = useTask()
  const [operation] = useState(() => crypto.randomUUID())
  const [taskOnly, unlink] = useState(false)
  const topics = data.subjects.find((s) => s.id === subjectId)?.topics ?? []
  const linked = topics.find((t) => topicKey(t) === topicKey(item?.topic ?? ''))
  const removedTopic = item?.topic && !linked
  const [done, markDone] = useState(item?.done ?? false)
  return (
    <Modal title={item ? 'Edit deadline' : 'Add a deadline'} close={() => open(null)}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget)
          void run(async () => {
            try {
              await save(
                'save_commitment',
                {
                  ...item,
                  subjectId,
                  title: f.get('title'),
                  date: f.get('date'),
                  minutes: Number(f.get('minutes')),
                  done,
                  topic: f.get('topic') === '__preserve' ? undefined : f.get('topic') || '',
                  classCheckIn: taskOnly ? undefined : classCheckIn,
                },
                operation,
              )
            } catch (e) {
              if (
                classCheckIn &&
                e instanceof RequestError &&
                e.status === 409 &&
                e.message === classCheckInChanged
              )
                unlink(true)
              throw e
            }
            await refresh()
            open(null)
          })
        }}
      >
        <label>
          Task
          <input
            name="title"
            required
            maxLength={140}
            defaultValue={item?.title}
            placeholder="e.g. Chapter 3 test"
          />
        </label>
        {(topics.length > 0 || removedTopic) && (
          <label>
            Linked topic
            <select name="topic" defaultValue={removedTopic ? '__preserve' : (linked ?? '')}>
              {removedTopic && <option value="__preserve">{item?.topic} (outside current outline)</option>}
              <option value="">Use the task title</option>
              {topics.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="fields">
          <label>
            Due date
            <input type="date" name="date" required defaultValue={item?.date} />
          </label>
          <label>
            Minutes remaining
            <input
              type="number"
              name="minutes"
              min={0}
              max={720}
              defaultValue={item?.minutes ?? 30}
              required
            />
          </label>
        </div>
        {item && (
          <label className="tick">
            <input type="checkbox" name="done" checked={done} onChange={(e) => markDone(e.target.checked)} />{' '}
            Completed
          </label>
        )}
        <ErrorLine message={error} />
        <button disabled={busy} className="solid">
          {taskOnly ? 'Save deadline only' : item?.done && !done ? 'Reopen task' : 'Save deadline'}
        </button>
      </form>
    </Modal>
  )
}
export function Subjects({ id }: { id?: string }) {
  const { data, open, refresh, view } = useStudy()
  const { error, run, busy } = useTask()
  const today = dayOf(data.now, data.profile.timezone)
  const [q, search] = useState('')
  const query = q.trim().toLowerCase()
  const filtered = data.subjects.filter((s) => s.name.toLowerCase().includes(query))
  const found = filtered.filter((s) => !s.archived)
  const archived = filtered.filter((s) => s.archived)
  const current = data.subjects.find((s) => s.id === id)
  const upcoming = data.commitments.filter((c) => !c.done && found.some((s) => s.id === c.subjectId))
  function show(s: Subject) {
    location.hash = 'subjects/' + s.id
  }
  function toggle(s: Subject) {
    void run(async () => {
      await save('save_course', { ...fields(s), archived: !s.archived })
      await refresh()
      location.hash = 'subjects'
    })
  }
  if (!current)
    return (
      <>
        <header className="apart pagehead">
          <h1>Subjects</h1>
          <button className="solid" onClick={() => open({ kind: 'subject' })}>
            <Plus size={16} /> Add subject
          </button>
        </header>
        {data.subjects.length > 4 && (
          <input
            type="search"
            value={q}
            onChange={(e) => search(e.target.value)}
            aria-label="Search subjects"
            placeholder="Search subjects"
          />
        )}
        {found.length ? (
          <div className="list">
            {found.map((s) => {
              const task = upcoming
                .filter((c) => c.subjectId === s.id)
                .sort((a, b) => a.date.localeCompare(b.date))[0]
              const next = data.plan.suggestions.find((p) => p.subjectId === s.id)
              const due = [s.deadline, task?.date].filter((date): date is string => !!date).sort()[0]
              return (
                <Entry
                  key={s.id}
                  index={s.colour}
                  title={s.name}
                  detail={
                    task && task.date === due
                      ? task.title
                      : next?.topic
                        ? 'Next · ' + next.topic
                        : s.goal || s.topics.slice(0, 3).join(' · ')
                  }
                  end={
                    due
                      ? (due < today ? 'Overdue · ' : 'Due ') + formatDate(due)
                      : s.topics.length
                        ? s.topics.length + (s.topics.length === 1 ? ' topic' : ' topics')
                        : ''
                  }
                  run={() => show(s)}
                />
              )
            })}
          </div>
        ) : query && !archived.length ? (
          <div className="row" role="status">
            <p className="dim">No matching subjects.</p>
            <button className="textlink" onClick={() => search('')}>
              Clear search
            </button>
          </div>
        ) : !data.subjects.length ? (
          <p className="dim">
            All you need to start is the subject name. You can add topics and deadlines when you have them.
          </p>
        ) : null}
        {upcoming.length > 0 && (
          <section className="stack">
            <h2>Upcoming work</h2>
            <div className="list">
              {upcoming.map((c) => {
                const s = data.subjects.find((subject) => subject.id === c.subjectId)!
                return (
                  <Entry
                    key={c.id}
                    title={c.title}
                    detail={s.name + (c.minutes ? ' · ' + minutes(c.minutes) + ' left' : '')}
                    index={s.colour}
                    end={(c.date < today ? 'Overdue · ' : '') + formatDate(c.date)}
                    run={() => open({ kind: 'commitment', subjectId: s.id, item: c })}
                  />
                )
              })}
            </div>
          </section>
        )}
        {archived.length > 0 && (
          <details>
            <summary>Archived subjects · {archived.length}</summary>
            {archived.map((s) => (
              <Entry key={s.id} title={s.name} end="Restore" run={() => toggle(s)} />
            ))}
          </details>
        )}
        {!query && (
          <div className="row">
            <button className="textlink" onClick={() => open({ kind: 'setup' })}>
              {data.subjects.length ? 'AI setup' : 'Connect your AI'} <ArrowRight size={15} />
            </button>
          </div>
        )}
        <ErrorLine message={error} />
      </>
    )
  const s = current,
    items = data.work.filter((w) => w.subjectId === s.id)
  const papersOnly = items.length > 0 && items.every((w) => w.paperId)
  const deadlines = data.commitments.filter((c) => c.subjectId === s.id)
  const setup = () =>
    open({ kind: 'prompt', title: 'Set up ' + s.name, value: subjectPrompt(data.profile, s) })
  return (
    <>
      <a className="textlink start" href="#subjects">
        <ArrowLeft size={16} /> Subjects
      </a>
      <header className="apart pagehead">
        <div>
          <h1>{s.name}</h1>
          {(s.goal || s.deadline) && (
            <p>{[s.goal, s.deadline && 'Target ' + formatDate(s.deadline)].filter(Boolean).join(' · ')}</p>
          )}
        </div>
        <button className="textlink" onClick={() => open({ kind: 'subject', subject: s })}>
          Edit
        </button>
      </header>
      <div className="row">
        {!s.archived && (
          <a className="solid" href={'#progress/' + s.id + '/practice'}>
            Suggested practice <ArrowRight size={16} />
          </a>
        )}
        <button className="textlink" onClick={setup}>
          AI workspace prompt
        </button>
        {!s.archived && (
          <a className="textlink" href={'#sharing/' + s.id}>
            Share progress
          </a>
        )}
      </div>
      <Summary subject={s} items={items} />
      {data.features?.placement !== false && (
        <PlacementPanel key={'place-' + s.id} workspace={data} refresh={refresh} subjectId={s.id} />
      )}
      <CourseOutline key={s.id} subject={s} />
      {!s.archived && (
        <section className="stack divided">
          <div className="apart">
            <h2>Deadlines</h2>
            <button className="textlink" onClick={() => open({ kind: 'commitment', subjectId: s.id })}>
              <Plus size={16} /> Add deadline
            </button>
          </div>
          {deadlines.map((c) => (
            <Entry
              key={c.id}
              title={
                <>
                  {c.done && <Check size={15} />} {c.title}
                </>
              }
              detail={(!c.done && c.date < today ? 'Overdue · ' : '') + formatDate(c.date)}
              end={c.done ? 'Completed' : c.minutes ? minutes(c.minutes) + ' left' : ''}
              run={() => open({ kind: 'commitment', subjectId: s.id, item: c })}
            />
          ))}
          <CalendarExport subject={s} />
        </section>
      )}
      <section className="divided">
        <div className="apart">
          <h2>Recent work</h2>
          {items.length > 0 && (
            <a href={papersOnly ? '#papers' : '#history/' + s.id} className="textlink">
              {papersOnly ? 'View papers' : 'View all'} <ArrowRight size={15} />
            </a>
          )}
        </div>
        {items.slice(0, 4).map((w) => (
          <Entry
            key={w.id}
            title={w.title}
            detail={w.topic === w.title || w.topic === s.name ? undefined : w.topic}
            end={w.status === 'open' ? 'Draft' : w.host}
            run={() => view(w)}
          />
        ))}
        {!s.archived && (
          <div className="row">
            <button className="textlink" onClick={() => open({ kind: 'add', subjectId: s.id })}>
              <Plus size={16} /> Add work
            </button>
            {!items.length && (
              <button className="textlink" onClick={() => open({ kind: 'recap', subjectId: s.id })}>
                Paste a recap
              </button>
            )}
          </div>
        )}
      </section>
      <details>
        <summary>Manage subject</summary>
        <p className="dim">
          {s.archived
            ? 'Restore this subject to include it in your plan again.'
            : 'Archiving removes this subject from your plan. Its work stays in History.'}
        </p>
        <button disabled={busy} onClick={() => toggle(s)}>
          {s.archived ? 'Restore subject' : 'Archive subject'}
        </button>
        <ErrorLine message={error} />
      </details>
    </>
  )
}
