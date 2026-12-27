import { useState } from 'react'
import { maxPaperMinutes } from '../domain/papers'
import {
  assessmentTypes,
  localDate,
  type AcademicBlock,
  type Assessment,
  type TimetableRule,
  type PeriodKind,
} from '../domain/academic'
import type { Workspace, Subject } from '../domain/types'
import type { AcademicChange, AssessmentEdit } from '../server/academic-contracts'
import { Copy, ErrorLine, formatDate, minutes } from './ui'

export type AssignmentLink = { id: string; topic: string; due: string }
type Props = { data: Workspace; busy: boolean; preview: (change: AcademicChange) => void }
const text = (form: FormData, k: string) => String(form.get(k) ?? '').trim()
const lines = (v: string) =>
  v
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean)
const titlecase = (x: string) => x[0].toUpperCase() + x.slice(1)
const today = (data: Workspace) => localDate(data.now, data.profile.timezone)

function CourseSelect({ courses, id, set }: { courses: Subject[]; id: string; set?: (id: string) => void }) {
  return (
    <label>
      Course
      <select name="course" required value={id} disabled={!set} onChange={(e) => set?.(e.target.value)}>
        <option value="">Choose a course</option>
        {courses.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  )
}
function fields(kind: PeriodKind) {
  return kind === 'class' ? 'Class' : kind === 'free' ? 'Study time' : kind === 'busy' ? 'Busy' : 'Holiday'
}
function Kind({ id, set }: { id: PeriodKind; set: (value: PeriodKind) => void }) {
  return (
    <label>
      Use this time for
      <select name="kind" value={id} onChange={(e) => set(e.target.value as PeriodKind)}>
        {(['free', 'class', 'busy', 'holiday'] as const).map((k) => (
          <option value={k} key={k}>
            {fields(k)}
          </option>
        ))}
      </select>
    </label>
  )
}
const StudyTimes = ({ start, end }: { start?: string; end?: string }) => (
  <div className="academic-pair">
    <label>
      Start
      <input type="time" required name="start" defaultValue={start ?? ''} />
    </label>
    <label>
      Finish
      <input type="time" required name="end" defaultValue={end === '24:00' ? '00:00' : (end ?? '')} />
    </label>
  </div>
)
const endTime = (f: FormData) => (text(f, 'end') === '00:00' ? '24:00' : text(f, 'end'))
export function RuleForm({ data, busy, preview, rule }: { rule?: TimetableRule } & Props) {
  const courses = data.subjects.filter((s) => !s.archived)
  const [kind, setKind] = useState<PeriodKind>(rule?.kind ?? 'free')
  const [subject, setSubject] = useState(rule?.subjectId ?? courses[0]?.id ?? '')
  const [repeat, setRepeat] = useState<TimetableRule['repeat']>(rule?.repeat ?? 'once')
  const [date, setDate] = useState(rule?.date ?? today(data))
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        preview({
          rules: [
            {
              id: rule?.id,
              kind,
              subjectId: kind === 'class' ? subject : undefined,
              date,
              repeat,
              start: kind === 'holiday' ? '00:00' : text(f, 'start'),
              end: kind === 'holiday' ? '24:00' : endTime(f),
              until: repeat === 'once' ? undefined : text(f, 'until') || undefined,
              timezone: text(f, 'timezone'),
              bufferBefore: Number(f.get('before')),
              bufferAfter: Number(f.get('after')),
            },
          ],
        })
      }}
    >
      <h3>{rule ? 'Edit this timetable rule' : 'Add a time window'}</h3>
      <Kind id={kind} set={setKind} />
      {kind === 'class' && <CourseSelect courses={courses} id={subject} set={setSubject} />}
      {kind === 'busy' && <small>Only enter the time so that event names and locations stay private.</small>}
      <label>
        First date
        <input type="date" required name="date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      {kind !== 'holiday' && <StudyTimes start={rule?.start} end={rule?.end} />}
      <div className="academic-pair">
        <label>
          Repeat
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as TimetableRule['repeat'])}>
            <option value="once">Once</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="fortnightly">Every other week</option>
          </select>
        </label>
        {repeat !== 'once' && (
          <label>
            Last date, if known
            <input type="date" name="until" min={date} defaultValue={rule?.until ?? ''} />
          </label>
        )}
      </div>
      {repeat === 'fortnightly' && (
        <small>
          If your timetable alternates between two weeks, start on the first day this class meets and enter
          the other week separately.
        </small>
      )}
      <details>
        <summary>Time zone{kind === 'class' || kind === 'busy' ? ' and travel time' : ''}</summary>
        <div className="stack">
          <label>
            Local time zone
            <input
              required
              name="timezone"
              defaultValue={rule?.timezone ?? data.profile.timezone}
              maxLength={64}
            />
          </label>
          {(kind === 'class' || kind === 'busy') && (
            <div className="academic-pair">
              <label>
                Minutes before
                <input type="number" min="0" max="240" name="before" defaultValue={rule?.bufferBefore ?? 0} />
              </label>
              <label>
                Minutes after
                <input type="number" min="0" max="240" name="after" defaultValue={rule?.bufferAfter ?? 0} />
              </label>
            </div>
          )}
        </div>
      </details>
      {rule?.origin === 'calendar' && (
        <small>Editing the full rule makes this a manual entry. A later file import will be separate.</small>
      )}
      <button className="solid start" disabled={busy}>
        Preview timetable
      </button>
    </form>
  )
}

export function OccurrenceForm({
  rule,
  occurrenceDate,
  data,
  busy,
  preview,
}: { rule: TimetableRule; occurrenceDate: string } & Props) {
  const edit = rule.exceptions.find((x) => x.date === occurrenceDate)
  const course = data.subjects.find((s) => s.id === rule.subjectId)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        preview({
          exception: {
            ruleId: rule.id,
            date: occurrenceDate,
            moveTo: { date: text(f, 'date'), start: text(f, 'start'), end: endTime(f) },
          },
        })
      }}
    >
      <h3>
        {course?.name ?? fields(rule.kind)} · {formatDate(occurrenceDate)}
      </h3>
      <p>Change this date only. Other weeks keep their times in {rule.timezone}.</p>
      <label>
        New date
        <input type="date" required name="date" defaultValue={edit?.moveTo?.date ?? occurrenceDate} />
      </label>
      <StudyTimes start={edit?.moveTo?.start ?? rule.start} end={edit?.moveTo?.end ?? rule.end} />
      <div className="row">
        <button className="solid" disabled={busy}>
          Preview move
        </button>
        <button
          type="button"
          className="textlink"
          disabled={busy}
          onClick={() => preview({ exception: { ruleId: rule.id, date: occurrenceDate } })}
        >
          Skip just this date
        </button>
        {edit && (
          <button
            type="button"
            className="textlink"
            disabled={busy}
            onClick={() => preview({ exception: { ruleId: rule.id, date: occurrenceDate, restore: true } })}
          >
            Restore original
          </button>
        )}
      </div>
    </form>
  )
}

export function ImportForm({ data, busy, preview }: Props) {
  const [kind, setKind] = useState<PeriodKind>('busy')
  const courses = data.subjects.filter((s) => !s.archived)
  const [subject, setSubject] = useState(courses[0]?.id ?? '')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  return (
    <form
      className="stack"
      onSubmit={async (e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const file = f.get('file')
        if (!(file instanceof File) || file.size > 110000) {
          setError('Export a smaller calendar file, up to 110 KB.')
          return
        }
        setError('')
        setReading(true)
        try {
          preview({
            snapshot: {
              ics: await file.text(),
              calendar: text(f, 'calendar'),
              kind,
              subjectId: kind === 'class' ? subject : undefined,
              timezone: data.profile.timezone,
            },
          })
        } catch {
          setError('This file could not be read. Choose a calendar export.')
        } finally {
          setReading(false)
        }
      }}
    >
      <h3>Import a calendar snapshot</h3>
      <p>
        Choose a calendar whose events all serve the same purpose, such as classes. The preview sends the file
        to your Grademy server, which leaves names, descriptions and locations out of saved events.
      </p>
      <label>
        Calendar file (.ics)
        <input type="file" name="file" accept=".ics,text/calendar" required />
      </label>
      <label>
        Calendar label
        <input name="calendar" maxLength={80} required defaultValue="School" />
      </label>
      <small>
        To update this snapshot, import the calendar again with the same label. Later changes won’t appear
        automatically.
      </small>
      <Kind id={kind} set={setKind} />
      {kind === 'class' && <CourseSelect courses={courses} id={subject} set={setSubject} />}
      <button className="solid start" disabled={busy || reading}>
        Preview snapshot
      </button>
      <ErrorLine message={error} />
      <details>
        <summary>Have a photo of your timetable?</summary>
        <p>
          Attach an image to your connected tutor and paste this request. Crop any names or personal details
          first.
        </p>
        <Copy
          variant="textlink"
          label="Copy timetable request"
          value="Read this timetable. Use get_timetable to match my existing courses. Ask me about unreadable times, term dates and alternating weeks. Use only confirmed course names and times. Leave personal events as busy and omit private details. Preview the changes with preview_academic_plan, show uncertainties and conflicts, and wait for approval before saving."
        />
      </details>
    </form>
  )
}

export function AssessmentForm({
  data,
  busy,
  preview,
  item,
  assignment,
  initialCourse,
}: { item?: Assessment; assignment?: AssignmentLink; initialCourse?: string } & Props) {
  const courses = data.subjects.filter((s) => !s.archived)
  const [course, setCourse] = useState(
    item?.subjectId ?? initialCourse ?? (courses.length === 1 ? courses[0].id : ''),
  )
  const [type, setType] = useState<Assessment['type']>(item?.type ?? (assignment ? 'homework' : 'exam'))
  const [status, setStatus] = useState(item?.status ?? 'open')
  const subject = courses.find((s) => s.id === course)
  const title = item?.title ?? assignment?.topic
  const linked = assignment?.id ?? item?.assignmentId
  const options = data.commitments.filter(
    (c) =>
      c.subjectId === course &&
      !c.done &&
      (!data.academic?.assessments.some((a) => a.commitmentId === c.id) || item?.commitmentId === c.id),
  )
  const [error, setError] = useState('')
  const [target, setTarget] = useState(item?.commitmentId ?? '')
  const task = options.find((c) => c.id === target)
  if (!courses.length) return <p>Add a subject before planning this assignment.</p>
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const f = new FormData(e.currentTarget)
        const weights = lines(text(f, 'weights')).map((l) => {
          const at = l.lastIndexOf('|')
          return {
            topic: l.slice(0, at).trim(),
            weight: Number(
              l
                .slice(at + 1)
                .replace('%', '')
                .trim(),
            ),
          }
        })
        if (weights.some((w) => !w.topic || !w.weight || w.weight > 100)) {
          setError('Write one objective and weight per line, e.g. Averages | 40.')
          return
        }
        setError('')
        const assessment: AssessmentEdit = {
          id: item?.id,
          type,
          subjectId: course,
          title: text(f, 'title'),
          dueDate: text(f, 'date'),
          dueTime: text(f, 'time') || null,
          timezone: text(f, 'timezone'),
          minutes: item ? undefined : Number(f.get('minutes')),
          remaining: status === 'open' ? Number(f.get('minutes')) : 0,
          status,
          topics: lines(text(f, 'topics')),
          criteria: lines(text(f, 'criteria')),
          allowed: text(f, 'allowed'),
          source: text(f, 'source'),
          weights,
          mockMinutes: text(f, 'mock') ? Number(f.get('mock')) : null,
          sourceId: text(f, 'material') || null,
          assignmentId: linked,
          commitmentId: item?.commitmentId ?? (target || undefined),
          reportedSubmission: status === 'done' && !linked && type !== 'exam',
        }
        preview({ assessment })
      }}
    >
      <h3>
        {item ? 'Update target' : assignment ? 'Plan this class assignment' : 'Add an assessment or task'}
      </h3>
      {!!assignment && <p>Only a private plan is created. Hand in answers separately through Sharing.</p>}
      <div className="academic-pair">
        <CourseSelect
          id={course}
          set={
            item
              ? undefined
              : (s) => {
                  setCourse(s)
                  setTarget('')
                }
          }
          courses={courses}
        />
        <label>
          Type
          <select
            required
            value={type}
            disabled={!!linked}
            onChange={(e) => setType(e.target.value as Assessment['type'])}
          >
            {assessmentTypes.map((t) => (
              <option value={t} key={t}>
                {titlecase(t)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!item && !!options.length && (
        <label>
          Related task
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">New task</option>
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} · {formatDate(c.date)}
              </option>
            ))}
          </select>
        </label>
      )}
      <div key={course + target} className="stack">
        <label>
          Title
          <input required name="title" maxLength={140} defaultValue={task?.title ?? title ?? ''} />
        </label>
        <div className="academic-pair">
          <label>
            Due date
            <input
              required
              type="date"
              name="date"
              defaultValue={
                item?.dueDate ?? assignment?.due ?? task?.date ?? (initialCourse ? subject?.deadline : '')
              }
            />
          </label>
          <label>
            Time, if known
            <input type="time" name="time" defaultValue={item?.dueTime} />
          </label>
        </div>
        <label>
          Deadline time zone
          <input
            name="timezone"
            required
            defaultValue={item?.timezone ?? data.profile.timezone}
            maxLength={64}
          />
        </label>
        {!item?.dueTime && <small>Without a confirmed time, preparation ends before the due date.</small>}
        {item && (
          <label>
            Progress
            <select value={status} onChange={(e) => setStatus(e.target.value as Assessment['status'])}>
              <option value="open">Work left</option>
              <option value="ready">{type === 'exam' ? 'Preparation finished' : 'Ready to hand in'}</option>
              {!linked && (
                <option value="done">{type === 'exam' ? 'Assessment complete' : 'I handed this in'}</option>
              )}
            </select>
          </label>
        )}
        {status === 'open' && (
          <div className="academic-pair">
            <label>
              {item ? 'Minutes still needed' : 'Preparation minutes'}
              <input
                type="number"
                inputMode="numeric"
                required
                min="1"
                max={type === 'homework' || task ? 720 : 43200}
                name="minutes"
                defaultValue={item?.remaining || task?.minutes || ''}
              />
            </label>
            {type === 'exam' && (
              <label>
                Mock length, if fixed
                <input
                  type="number"
                  inputMode="numeric"
                  min="5"
                  max={maxPaperMinutes}
                  name="mock"
                  defaultValue={item?.mockMinutes ?? ''}
                  placeholder="5–300 minutes"
                />
              </label>
            )}
          </div>
        )}
        {item && (
          <small>First estimate {minutes(item.minutes)}. Update work left separately from time spent.</small>
        )}
        <details>
          <summary>Topics, criteria and source</summary>
          <div className="stack">
            <label>
              Topics, one per line
              <textarea
                name="topics"
                maxLength={10000}
                defaultValue={item?.topics.join('\n') ?? task?.topic ?? ''}
              />
            </label>
            {subject?.topics.length ? (
              <small>From your course · {subject.topics.slice(0, 8).join(', ')}</small>
            ) : null}
            <label>
              Marking criteria, one per line
              <textarea name="criteria" maxLength={8000} defaultValue={item?.criteria.join('\n') ?? ''} />
            </label>
            <label>
              Known weights only
              <textarea
                name="weights"
                placeholder="Averages | 40"
                defaultValue={item?.weights.map((w) => w.topic + ' | ' + w.weight).join('\n') ?? ''}
              />
            </label>
            <label>
              Permitted materials
              <input name="allowed" maxLength={350} defaultValue={item?.allowed ?? ''} />
            </label>
            <label>
              Brief or source edition
              <input name="source" maxLength={320} defaultValue={item?.source ?? ''} />
            </label>
            {!!subject?.materials?.length && (
              <label>
                Course material
                <select name="material" defaultValue={item?.sourceId ?? ''}>
                  <option value="">No linked source</option>
                  {subject.materials.map((s) => (
                    <option value={s.id} key={s.id}>
                      {s.title} · {s.edition}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </details>
      </div>
      <button className="solid start" disabled={busy}>
        Preview study plan
      </button>
      <ErrorLine message={error} />
    </form>
  )
}

export function BlockForm({ block, busy, preview, data }: { block: AcademicBlock } & Props) {
  const assessment = data.academic?.assessments.find((a) => a.id === block.assessmentId)
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const remaining = Number(new FormData(e.currentTarget).get('remaining'))
        preview({ block: { id: block.id, status: 'done', remaining } })
      }}
    >
      <h3>{block.title}</h3>
      <p>
        {formatDate(block.date)} · {minutes(block.minutes)} reserved. Marking a session complete never records
        study time.
      </p>
      <label>
        How many minutes of work are left on {assessment?.title}?
        <input
          name="remaining"
          required
          inputMode="numeric"
          type="number"
          min="0"
          max={assessment?.commitmentId ? 720 : 43200}
        />
      </label>
      <small>Enter zero if the work is ready. Hand-in is a separate step.</small>
      <div className="row">
        <button className="solid" disabled={busy}>
          Review completion
        </button>
        {block.status === 'planned' && (
          <button
            className="textlink"
            type="button"
            disabled={busy}
            onClick={() => preview({ block: { id: block.id, status: 'missed' } })}
          >
            I missed this
          </button>
        )}
      </div>
    </form>
  )
}
