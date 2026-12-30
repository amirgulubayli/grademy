import { useEffect, useRef, useState } from 'react'
import { Feeds } from './Feeds'
import { Moodle } from './Moodle'
import { CalendarDays, ChevronRight } from 'lucide-react'
import {
  addDays,
  emptyAcademic,
  localClock,
  localDate,
  type AcademicBlock,
  type Assessment,
  type TimetableRule,
} from '../domain/academic'
import type { Workspace } from '../domain/types'
import type { AcademicChange, AcademicProposal } from '../server/academic-contracts'
import type { previewAcademic, readTimetable } from '../server/academic'
import { api } from './api'
import { ErrorLine, Modal, errorText, formatDate, minutes, stamp, useTask } from './ui'
import {
  AssessmentForm,
  BlockForm,
  ImportForm,
  OccurrenceForm,
  RuleForm,
  type AssignmentLink,
} from './AcademicForms'
import './academic.css'

type Preview = Awaited<ReturnType<typeof previewAcademic>>
type Read = Awaited<ReturnType<typeof readTimetable>>
type Props = {
  workspace: Workspace
  refresh: () => Promise<void>
  onLog?: (assessmentId: string, blockId?: string) => void
  assignment?: AssignmentLink
}
type Screen =
  | { kind: 'home' }
  | { kind: 'target'; item?: Assessment; initialCourse?: string }
  | { kind: 'rule'; rule?: TimetableRule }
  | { kind: 'occurrence'; rule: TimetableRule; occurrenceDate: string }
  | { kind: 'snapshot' }
  | { kind: 'block'; block: AcademicBlock }
type Proposal = { preview: Preview; input: AcademicProposal; operationId: string }

const deadline = (a: Assessment) =>
  formatDate(a.dueDate) + (a.dueTime ? ' · ' + a.dueTime + ' ' + a.timezone : ' · time unknown')
const timing = (b: AcademicBlock, zone: string) =>
  b.startAt && b.endAt ? localClock(b.startAt, zone) + '–' + localClock(b.endAt, zone) : 'Flexible'
const when = (a: Assessment) =>
  a.submission === 'submitted'
    ? 'Submitted in class'
    : a.submission === 'returned'
      ? 'Returned for revision'
      : a.submission === 'reported'
        ? 'Hand-in reported'
        : a.status === 'ready'
          ? a.type === 'exam'
            ? 'Preparation finished'
            : 'Ready to hand in'
          : a.status === 'done'
            ? 'Completed'
            : minutes(a.remaining) + ' left'

function Reservations({ rows, zone }: { rows: AcademicBlock[]; zone: string }) {
  return (
    <div className="academic-reservations">
      {rows.map((b) => (
        <div key={b.id} className="academic-line">
          <span>
            {formatDate(b.date)}
            <small>{timing(b, zone)}</small>
          </span>
          <span>{b.title}</span>
          <b>{minutes(b.minutes)}</b>
        </div>
      ))}
    </div>
  )
}

function Review({
  proposal,
  save,
  back,
  preview,
  busy,
  stale,
}: {
  proposal: Proposal
  save: () => void
  back: () => void
  preview: (change: AcademicChange) => void
  busy: boolean
  stale: boolean
}) {
  const { preview: p, input } = proposal
  const { change } = input
  const target = p.assessment
  const next = change.assessment
  return (
    <div className="stack">
      <h3>Review changes</h3>
      {p.changes.map((label, i) => (
        <p key={i}>{label}</p>
      ))}
      {target && (
        <div>
          <b>{target.title}</b>
          <small>
            {deadline(target)} · {when(target)}
          </small>
          {!!target.topics.length && <small>{target.topics.join(', ')}</small>}
          {!!target.criteria.length && <small>Criteria · {target.criteria.join(' · ')}</small>}
          {!!target.weights.length && (
            <small>{target.weights.map((w) => w.topic + ' ' + w.weight + '%').join(' · ')}</small>
          )}
          {(target.source || target.allowed) && (
            <small>{[target.source, target.allowed].filter(Boolean).join(' · ')}</small>
          )}
        </div>
      )}
      {p.issues.map((label, i) => (
        <ErrorLine key={i} message={label} />
      ))}
      {next &&
        p.links.map((l, i) => (
          <button
            key={i}
            disabled={busy}
            className="outline start"
            onClick={() => {
              const old = p.assessments.find((a) => a.id === l.assessmentId)
              preview({
                ...change,
                assessment: {
                  ...next,
                  id: l.assessmentId,
                  commitmentId: l.commitmentId,
                  ...(old
                    ? {
                        minutes: undefined,
                        remaining: old.remaining || next.remaining,
                        topics: old.topics,
                        source: old.source,
                        criteria: old.criteria,
                        weights: old.weights,
                        allowed: old.allowed,
                        sourceId: old.sourceId,
                      }
                    : {}),
                },
              })
            }}
          >
            Link to {l.title} · {formatDate(l.dueDate)}
          </button>
        ))}
      {next && p.links.length > 0 && p.issues.some((t) => t.includes('separate')) && (
        <button
          type="button"
          className="textlink start"
          disabled={busy}
          onClick={() => preview({ ...change, assessment: { ...next, distinctTask: true } })}
        >
          These are separate tasks
        </button>
      )}
      {p.issues.length > 0 &&
        !change.rebalance &&
        p.issues.some(
          (t) =>
            t.includes('reservation') || t.includes('confirmed session') || t.includes('reserved minutes'),
        ) && (
          <button
            type="button"
            className="outline start"
            disabled={busy}
            onClick={() => preview({ ...change, rebalance: true })}
          >
            Preview rearranged sessions
          </button>
        )}
      {change.snapshot && (
        <details open>
          <summary>Times in the preview</summary>
          {p.rules
            .filter((r) => r.origin === 'calendar')
            .map((r) => (
              <p key={r.id}>
                {formatDate(r.date)} · {r.start}–{r.end} · {r.repeat} · {r.timezone}
              </p>
            ))}
        </details>
      )}
      {p.conflicts.map((c) => (
        <div key={c.assessmentId} className="academic-warning">
          <b>
            {p.assessments.find((a) => a.id === c.assessmentId)?.title} · {minutes(c.missing)} short
          </b>
          <p>
            {c.reason} {c.suggestion}
          </p>
        </div>
      ))}
      {p.warnings.map((label, i) => (
        <small key={i}>{label}</small>
      ))}
      {p.removed.length > 0 && (
        <details open>
          <summary>Remove {p.removed.length} existing reservations</summary>
          <Reservations rows={p.removed} zone={p.timezone} />
        </details>
      )}
      {p.added.length > 0 && (
        <div>
          <h3>New reservations</h3>
          <Reservations rows={p.added} zone={p.timezone} />
        </div>
      )}
      <p>
        {minutes(p.plannedMinutes)} planned across your courses. Your study total only changes when you log
        the work.
      </p>
      {stale && <ErrorLine message="The record changed. Reopen the timetable and review the latest plan." />}
      <div className="row">
        {p.canApply && (
          <button type="button" className="solid" disabled={busy || stale} onClick={save}>
            Confirm plan
          </button>
        )}
        <button type="button" className="textlink" disabled={busy} onClick={back}>
          Back to edit
        </button>
      </div>
    </div>
  )
}

function WeekAgenda({
  data,
  show,
  log,
}: {
  data: Workspace
  show: (s: Screen) => void
  log?: Props['onLog']
}) {
  const zone = data.profile.timezone
  const today = localDate(data.now, zone)
  const [from, setFrom] = useState(today)
  const [read, setRead] = useState<Read>()
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    setRead(undefined)
    setError('')
    void api<Read>('/api/academic?days=7&from=' + from).then(
      (x) => {
        if (live) setRead(x)
      },
      (err) => {
        if (live) setError(errorText(err))
      },
    )
    return () => {
      live = false
    }
  }, [from, data.academic?.version, data.sync?.revision])
  return (
    <div className="stack">
      <div className="apart">
        <h3>Timetable</h3>
        <div className="row">
          <button type="button" className="textlink" onClick={() => setFrom(addDays(from, -7))}>
            Earlier
          </button>
          <button type="button" className="textlink" onClick={() => setFrom(today)}>
            Today
          </button>
          <button type="button" className="textlink" onClick={() => setFrom(addDays(from, 7))}>
            Later
          </button>
        </div>
      </div>
      <ErrorLine message={error} />
      {!read && !error && <small role="status">Reading your timetable…</small>}
      {read && 'events' in read ? (
        <div>
          <small>
            {formatDate(from)} – {formatDate(addDays(from, 6))} · {read.timezone}
          </small>
          {read.warnings.map((w, i) => (
            <small key={i}>{w}</small>
          ))}
          {read.capacity.map((d) => {
            const blocks = read.blocks.filter((b) => b.date === d.date)
            const events = read.events.filter((e) => e.date === d.date && e.kind !== 'free')
            return (
              <div key={d.date} className="academic-day">
                <div>
                  <b>
                    {new Date(d.date + 'T12:00Z').toLocaleDateString('en-GB', {
                      weekday: 'short',
                      day: 'numeric',
                      timeZone: 'UTC',
                    })}
                  </b>
                  {d.known ? <small>{minutes(d.minutes)} free</small> : null}
                </div>
                <div>
                  {events.map((e) => {
                    const name =
                      e.kind === 'class'
                        ? data.subjects.find((s) => s.id === e.subjectId)?.name
                        : e.kind === 'holiday'
                          ? 'Holiday'
                          : 'Busy'
                    const rule = data.academic?.rules.find((r) => r.id === e.ruleId)
                    return (
                      <div key={e.id} className="academic-event">
                        <span>
                          {e.kind !== 'holiday' &&
                            localClock(e.start, zone) + '–' + localClock(e.end, zone) + ' · '}
                          {name}
                          {e.moved ? ' · moved' : ''}
                        </span>
                        {rule && e.kind !== 'holiday' && (
                          <button
                            type="button"
                            className="textlink"
                            onClick={() =>
                              show({ kind: 'occurrence', rule, occurrenceDate: e.occurrenceDate })
                            }
                          >
                            Change date
                          </button>
                        )}
                      </div>
                    )
                  })}
                  {blocks.map((b) => (
                    <div key={b.id} className="academic-session">
                      <b>
                        {timing(b, zone)} · {b.title}
                      </b>
                      <small>
                        {minutes(b.minutes)} ·{' '}
                        {b.status === 'missed'
                          ? 'Past, unconfirmed'
                          : b.status === 'done'
                            ? 'Completed'
                            : 'Reserved'}
                      </small>
                      <div className="row">
                        {b.status !== 'done' && (
                          <button
                            type="button"
                            className="textlink"
                            onClick={() => show({ kind: 'block', block: b })}
                          >
                            Update session
                          </button>
                        )}
                        {log && (
                          <button
                            type="button"
                            className="textlink"
                            onClick={() => log(b.assessmentId, b.id)}
                          >
                            Log time
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                  {d.timed && d.windows.length > 0 && (
                    <small>
                      Available within{' '}
                      {d.windows
                        .map((w) => localClock(w.start, zone) + '–' + localClock(w.end, zone))
                        .join(', ')}
                    </small>
                  )}
                  {!events.length && !blocks.length && !d.timed && (
                    <small>{d.known ? 'Flexible minutes' : 'No availability set'}</small>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : read ? (
        <p>{read.instruction}</p>
      ) : null}
    </div>
  )
}

function Overview({
  data,
  show,
  log,
  preview,
  busy,
}: {
  data: Workspace
  show: (s: Screen) => void
  log?: Props['onLog']
  preview: (c: AcademicChange) => void
  busy: boolean
}) {
  const state = data.academic ?? emptyAcademic()
  const legacy = data.subjects.filter(
    (s) =>
      !s.archived &&
      s.deadline &&
      !state.assessments.some((a) => a.subjectId === s.id && a.dueDate === s.deadline),
  )
  const list = state.assessments.slice().sort((a, b) => a.dueAt - b.dueAt)
  return (
    <div className="stack">
      <div className="row">
        <button type="button" className="solid" onClick={() => show({ kind: 'target' })}>
          Add assessment
        </button>
        <button type="button" className="outline" onClick={() => show({ kind: 'rule' })}>
          Add time
        </button>
        <button type="button" className="textlink" onClick={() => show({ kind: 'snapshot' })}>
          Import timetable
        </button>
      </div>
      {!state.rules.length && !state.assessments.length && (
        <p>
          Add your deadlines and the times you can study, then check how the sessions fit before booking them.
        </p>
      )}
      {list.length > 0 && (
        <div>
          <h3>Assessments and homework</h3>
          {list.map((a) => {
            const c = state.conflicts.find((c) => c.assessmentId === a.id)
            return (
              <div className="academic-target" key={a.id}>
                <div>
                  <b>{a.title}</b>
                  <small>
                    {data.subjects.find((s) => s.id === a.subjectId)?.name} · {deadline(a)}
                  </small>
                  <small>
                    {when(a)} · {minutes(a.minutes)} original estimate
                  </small>
                  {a.scopeChanged && <p>Check the course edition and the selected topics.</p>}
                  {a.restored && <small>Imported · review before using for reminders.</small>}
                  {c && (
                    <p className="academic-warning">
                      {minutes(c.missing)} short. {c.reason} {c.suggestion}
                    </p>
                  )}
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="textlink"
                    onClick={() => show({ kind: 'target', item: a })}
                  >
                    Edit
                  </button>
                  {a.type === 'exam' &&
                    a.status !== 'done' &&
                    !a.restored &&
                    !a.scopeChanged &&
                    a.topics.length > 0 && (
                      <a className="textlink" href={'#papers/mock/' + a.id}>
                        Plan mock
                      </a>
                    )}
                  {log && (
                    <button type="button" className="textlink" onClick={() => log(a.id)}>
                      Log time
                    </button>
                  )}
                  <button
                    type="button"
                    className="textlink"
                    disabled={busy}
                    onClick={() => preview({ removeAssessmentId: a.id })}
                  >
                    Remove
                  </button>
                </div>
              </div>
            )
          })}
          <button
            type="button"
            className="textlink"
            disabled={busy}
            onClick={() => preview({ rebalance: true })}
          >
            Preview a revised plan
          </button>
        </div>
      )}
      {!!legacy.length && (
        <div>
          <h3>Dates to confirm</h3>
          {legacy.map((s) => (
            <div className="academic-event" key={s.id}>
              <span>
                {s.name} · {formatDate(s.deadline)}
              </span>
              <button
                type="button"
                className="textlink"
                onClick={() => show({ kind: 'target', initialCourse: s.id })}
              >
                Add preparation time
              </button>
            </div>
          ))}
        </div>
      )}
      <WeekAgenda data={data} show={show} log={log} />
      {!!state.rules.length && (
        <details>
          <summary>Saved times and repeats ({state.rules.length})</summary>
          {state.rules.map((r) => (
            <div key={r.id} className="academic-day">
              <b>
                {r.kind === 'class'
                  ? data.subjects.find((s) => s.id === r.subjectId)?.name
                  : r.kind === 'free'
                    ? 'Study time'
                    : r.kind === 'busy'
                      ? 'Busy'
                      : 'Holiday'}
              </b>
              <div>
                <p>
                  {formatDate(r.date)} · {r.start}–{r.end} · {r.repeat}
                  {r.until ? ' to ' + formatDate(r.until) : ''}
                </p>
                <small>
                  {r.timezone} · {r.origin === 'calendar' || r.origin === 'photo' ? 'Snapshot' : 'Saved'} ·{' '}
                  {stamp(r.updatedAt, data.profile.timezone)}
                </small>
                {!!(r.bufferBefore || r.bufferAfter) && (
                  <small>
                    Travel buffer · {r.bufferBefore} min before and {r.bufferAfter} min after
                  </small>
                )}
                {r.exceptions.map((e) => (
                  <div key={e.date} className="academic-event">
                    <span>
                      {formatDate(e.date)} · {e.moveTo ? 'Moved to ' + formatDate(e.moveTo.date) : 'Skipped'}
                    </span>
                    <button
                      type="button"
                      className="textlink"
                      disabled={busy}
                      onClick={() => preview({ exception: { ruleId: r.id, date: e.date, restore: true } })}
                    >
                      Restore date
                    </button>
                  </div>
                ))}
                <div className="row">
                  <button type="button" className="textlink" onClick={() => show({ kind: 'rule', rule: r })}>
                    Edit times
                  </button>
                  <button
                    type="button"
                    className="textlink"
                    disabled={busy}
                    onClick={() => preview({ removeRuleId: r.id })}
                  >
                    Remove rule
                  </button>
                </div>
              </div>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}

function PlanDialog({ workspace, refresh, onLog, assignment, close }: Props & { close: () => void }) {
  const [base] = useState(workspace)
  const linked = assignment
    ? base.academic?.assessments.find((a) => a.assignmentId === assignment.id)
    : undefined
  const [screen, setScreen] = useState<Screen>(
    assignment ? { kind: 'target', item: linked } : { kind: 'home' },
  )
  const [proposal, setProposal] = useState<Proposal>()
  const { busy, error, run, say } = useTask()
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    top.current?.focus({ preventScroll: true })
    top.current?.closest('dialog')?.scrollTo(0, 0)
  }, [proposal, screen])
  const show = (next: Screen) => {
    say('')
    setScreen(next)
  }
  const preview = (change: AcademicChange) =>
    void run(async () => {
      const input = { version: base.academic?.version ?? 0, change }
      const result = await api<Preview>('/api/academic/preview', input)
      setProposal({ preview: result, input, operationId: crypto.randomUUID() })
    })
  const save = () =>
    void run(async () => {
      if (!proposal) return
      await api('/api/academic/apply', {
        ...proposal.input,
        operationId: proposal.operationId,
        previewId: proposal.preview.previewId,
        confirm: true,
      })
      await refresh()
      close()
    })
  const log = onLog
    ? (assessmentId: string, blockId?: string) => {
        close()
        onLog(assessmentId, blockId)
      }
    : undefined
  const stale =
    workspace.profile.id !== base.profile.id ||
    workspace.profile.version !== base.profile.version ||
    workspace.academic?.version !== base.academic?.version ||
    workspace.sync?.revision !== base.sync?.revision
  const shared = { data: base, preview, busy }
  return (
    <Modal title={assignment ? 'Class assignment' : 'Timetable and assessments'} close={close} wide>
      <div className="academic-panel stack" ref={top} tabIndex={-1}>
        <div hidden={!!proposal}>
          {screen.kind !== 'home' && !assignment && (
            <button type="button" className="textlink" onClick={() => show({ kind: 'home' })}>
              Back to timetable
            </button>
          )}
          {screen.kind === 'home' && (
            <>
              <Overview {...shared} show={show} log={log} />
              <Feeds
                preview={preview}
                workspace={workspace}
                refresh={async () => {
                  await refresh()
                  close()
                }}
              />
              <Moodle
                workspace={workspace}
                refresh={async () => {
                  await refresh()
                  close()
                }}
              />
            </>
          )}
          {screen.kind === 'target' && (
            <AssessmentForm
              {...shared}
              assignment={assignment}
              item={screen.item}
              initialCourse={screen.initialCourse}
            />
          )}
          {screen.kind === 'rule' && <RuleForm {...shared} rule={screen.rule} />}
          {screen.kind === 'occurrence' && (
            <OccurrenceForm {...shared} rule={screen.rule} occurrenceDate={screen.occurrenceDate} />
          )}
          {screen.kind === 'snapshot' && <ImportForm {...shared} />}
          {screen.kind === 'block' && <BlockForm {...shared} block={screen.block} />}
        </div>
        {proposal && (
          <Review
            proposal={proposal}
            save={save}
            preview={preview}
            back={() => {
              setProposal(undefined)
              say('')
            }}
            busy={busy}
            stale={stale}
          />
        )}
        <ErrorLine message={error} />
      </div>
    </Modal>
  )
}

export function Academic(props: Props) {
  const { workspace: data, assignment } = props
  const [open, setOpen] = useState(
    () =>
      !assignment &&
      typeof location !== 'undefined' &&
      new URLSearchParams(location.search).get('from') === 'moodle',
  )
  const academic = data.academic
  const linked = assignment && academic?.assessments.some((a) => a.assignmentId === assignment.id)
  const next = academic?.assessments.filter((a) => a.status !== 'done').sort((a, b) => a.dueAt - b.dueAt)[0]
  const gap = academic?.conflicts[0]
  if (data.work.some((w) => w.status === 'open' && w.paperDeadline)) return null
  return (
    <>
      {assignment ? (
        <button type="button" className="textlink" onClick={() => setOpen(true)}>
          {linked ? 'View study plan' : 'Add to my plan'}
        </button>
      ) : (
        <button type="button" className="academic-entry" id="academic-plan" onClick={() => setOpen(true)}>
          <CalendarDays size={18} />
          <span>
            Timetable and assessments
            {gap ? (
              <small>
                {academic?.assessments.find((a) => a.id === gap.assessmentId)?.title} · {minutes(gap.missing)}{' '}
                still to fit in
              </small>
            ) : next ? (
              <small>
                {next.title} · {deadline(next)}
              </small>
            ) : null}
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      {open && <PlanDialog {...props} close={() => setOpen(false)} />}
    </>
  )
}
