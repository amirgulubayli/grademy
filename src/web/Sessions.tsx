import { useState } from 'react'
import { ArrowUpRight, Download } from 'lucide-react'
import { METHODS, type Subject, type Work } from '../domain/types'
import { methodLabels } from '../domain/teaching'
import {
  calendarItems,
  calendarFile,
  calendarPrompt,
  describeWork,
  sessions,
  studyBrief,
} from '../domain/sessions'
import { Copy, Entry, ErrorLine, Modal, formatDate, homes, minutes, stamp, useTask } from './ui'
import { save, useStudy } from './study'

function download(name: string, content: string, type: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(new Blob([content], { type }))
  link.download = name
  link.href = url
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export function Summary({ subject, items }: { subject: Subject; items: Work[] }) {
  const { data, open } = useStudy()
  const brief = studyBrief(subject, items, data.profile.timezone)
  return (
    <details className="study-summary">
      <summary>Study summary</summary>
      <div className="stack">
        <p className="dim">
          Review this before sharing it with your AI. Use it alongside course materials to make a full
          learning guide.
        </p>
        <textarea
          aria-label="Study summary"
          rows={7}
          readOnly
          value={brief}
          onFocus={(e) => e.currentTarget.select()}
        />
        <div className="row">
          <Copy label="Copy summary" value={brief} />
          <button
            className="textlink"
            onClick={() => download('grademy-study.md', brief + '\n', 'text/markdown;charset=utf-8')}
          >
            <Download size={15} />
            Download Markdown
          </button>
          <a className="textlink" href="/setup?ai=NotebookLM" target="_blank" rel="noreferrer">
            Make a NotebookLM guide <ArrowUpRight size={14} />
          </a>
        </div>
        <small>
          Up to ten recent entries. This copy won’t update automatically. Bring your next recap back through
          History → Sessions.
        </small>
        {!subject.archived && (
          <button
            type="button"
            className="textlink start"
            onClick={() => open({ kind: 'study-pass', subjectId: subject.id })}
          >
            Review a one-time subject pass
          </button>
        )}
      </div>
    </details>
  )
}

export function CalendarExport({ subject }: { subject: Subject }) {
  const { data } = useStudy()
  const events = calendarItems(subject, data.commitments)
  if (!events.length) return null
  return (
    <details>
      <summary>Export to calendar</summary>
      <div className="stack">
        <p className="dim">
          All-day deadlines for this subject. Import once in Google Calendar or open the file in your calendar
          app. Later changes won’t sync.
        </p>
        {events.map((item, i) => (
          <div className="apart" key={i}>
            <span>{item.title}</span>
            <small>{formatDate(item.date)}</small>
          </div>
        ))}
        <div className="row">
          <button
            className="solid"
            onClick={() =>
              download(
                'grademy-deadlines.ics',
                calendarFile(events, Date.now()),
                'text/calendar;charset=utf-8',
              )
            }
          >
            <Download size={15} />
            Download .ics
          </button>
          <Copy variant="textlink" label="Copy for Gemini" value={calendarPrompt(events)} />
          <a
            className="textlink"
            href="https://support.google.com/calendar/answer/37118?hl=en"
            target="_blank"
            rel="noreferrer"
          >
            Import in Google Calendar <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </details>
  )
}

export function Sessions({ rows, subjectId }: { rows: Work[]; subjectId?: string }) {
  const { data, view, open } = useStudy()
  const groups = sessions(rows, data.profile.timezone)
  const subjects = new Map(data.subjects.map((s) => [s.id, s]))
  return (
    <section className="stack sessions">
      <div className="apart">
        <small>
          Saves for the same subject within 30 minutes form a session. Times shown are recorded study minutes.
        </small>
        {data.subjects.some((s) => !s.archived) && (
          <button className="textlink" onClick={() => open({ kind: 'recap', subjectId })}>
            Paste a recap
          </button>
        )}
      </div>
      {groups.length === 0 && (
        <p className="dim">No sessions here yet. Save a question or bring back a recap from your AI chat.</p>
      )}
      <div>
        {groups.map(({ subjectId, items, latest }) => {
          const course = subjects.get(subjectId)
          if (!course) return null
          const total = items.reduce((sum, item) => sum + item.minutes, 0)
          const from = [
            ...new Set(
              items.map((item) =>
                item.host === 'grademy' && item.kind === 'lesson' && Object.hasOwn(homes, item.source)
                  ? item.source + ' recap'
                  : item.host,
              ),
            ),
          ].join(', ')
          return (
            <details key={items[0].id}>
              <summary>
                <span>
                  {course.name} · {stamp(latest, data.profile.timezone)}
                  <small>
                    {from} · {items.length} {items.length === 1 ? 'save' : 'saves'}
                    {total ? ' · ' + minutes(total) : ''}
                  </small>
                </span>
              </summary>
              {items.map((item) => (
                <Entry key={item.id} title={item.title} detail={describeWork(item)} run={() => view(item)} />
              ))}
              <Summary subject={course} items={items} />
            </details>
          )
        })}
      </div>
    </section>
  )
}

export function LessonMethod() {
  return (
    <label>
      How did you practise?
      <select name="teachingMethod" defaultValue="">
        <option value="">Optional · leave blank if unsure</option>
        {METHODS.map((m) => (
          <option key={m} value={m}>
            {methodLabels[m]}
          </option>
        ))}
      </select>
    </label>
  )
}

export function Recap({ subjectId }: { subjectId?: string }) {
  const { data, open, refresh } = useStudy()
  const courses = data.subjects.filter((s) => !s.archived)
  const [operation] = useState(() => crypto.randomUUID())
  const [attempt, setAttempt] = useState(false)
  const { run, busy, error } = useTask()
  return (
    <Modal title="Paste a recap" close={() => open(null)}>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault()
          const form = new FormData(event.currentTarget)
          const read = (key: string) => String(form.get(key) || '').trim()
          const subject = courses.find((c) => c.id === read('subject'))
          if (!subject) return
          void run(async () => {
            const r = await save(
              'record_study',
              {
                kind: attempt ? 'check' : 'lesson',
                answer: attempt ? read('answer') : '',
                subjectId: subject.id,
                mode: attempt ? 'practice' : 'explain',
                ...(read('teachingMethod') && { teachingMethod: read('teachingMethod') }),
                topic: read('topic') || subject.name,
                title: read('source') + (attempt ? ' · Practice' : ' · Recap'),
                prompt: read('recap'),
                next: read('next'),
                minutes: Number(read('minutes')),
                timeKind: 'reported',
                help: read('help'),
                source: read('source'),
              },
              operation,
            )
            await refresh()
            open({ kind: 'work', id: r.id })
          })
        }}
      >
        <p className="dim">
          Save only the parts you want your tutor to remember. Leave out keys and private chat details.
        </p>
        <div className="fields">
          <label>
            Subject
            <select
              name="subject"
              defaultValue={courses.find((c) => c.id === subjectId)?.id || courses[0]?.id}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            From
            <select name="source" defaultValue={data.profile.preferences.host}>
              {[...Object.keys(homes), 'Voice memo', 'Other'].map((h) => (
                <option key={h}>{h}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Topic
          <input name="topic" maxLength={130} placeholder="Optional" />
        </label>
        <label>
          {attempt ? 'Original question' : 'Session recap'}
          <textarea
            name="recap"
            required
            rows={4}
            maxLength={5000}
            placeholder="What did you try? What made sense?"
          />
        </label>
        <label className="tick">
          <input type="checkbox" checked={attempt} onChange={(e) => setAttempt(e.target.checked)} />
          Bring back a question and my attempt
        </label>
        {attempt ? (
          <label>
            My answer
            <textarea name="answer" required rows={3} maxLength={5000} />
          </label>
        ) : (
          <LessonMethod />
        )}
        <label>
          Next step
          <input name="next" maxLength={1500} placeholder="An unanswered question or a topic to revisit" />
        </label>
        <div className="fields">
          <label>
            Help
            <select name="help">
              <option value="unknown">Unsure</option>
              <option value="assisted">Used help</option>
              <option value="independent">No help</option>
            </select>
          </label>
          <label>
            Minutes studied
            <input type="number" name="minutes" min={0} max={720} defaultValue={0} />
          </label>
        </div>
        <small>
          Leave minutes at zero if you’ve already logged the time.{' '}
          {attempt ? 'This keeps your attempt for a fresh follow-up.' : 'Saved as a lesson.'} This won’t add a
          verified mark.
        </small>
        <ErrorLine message={error} />
        <button className="solid" disabled={busy || !courses.length}>
          Save recap
        </button>
      </form>
    </Modal>
  )
}
