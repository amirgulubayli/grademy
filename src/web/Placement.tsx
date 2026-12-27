import { useMemo, useRef, useState } from 'react'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { canonicalTopic } from '../domain/course'
import {
  competence,
  criterionLabel,
  describeEvidence,
  placementContext,
  placementLabels,
  placementLesson,
  placementRoutes,
  type PlacementRoute,
  type PlacementSession,
} from '../domain/placement'
import type { Subject, Work, Workspace } from '../domain/types'
import { stageLabel } from '../domain/learning'
import { api } from './api'
import { useStudy, type Receipt } from './study'
import { Copy, dayOf, ErrorLine, formatDate, Square, stamp, useTask } from './ui'
import './placement.css'

type Refresh = () => void | Promise<void>
type Props = { workspace: Workspace; refresh: Refresh; subjectId?: string; minutes?: number }
const hasExam = (data: Workspace) => data.work.some((w) => w.status === 'open' && w.paperDeadline)
const counts = (r: ReturnType<typeof competence>) =>
  r.total === null
    ? 'No topics confirmed yet'
    : r.unchecked === r.total
      ? 'No topics checked yet'
      : r.total === 1
        ? r.recalled
          ? 'Recalled without help later'
          : r.independent
            ? 'Answered without help'
            : 'Still practising'
        : `Answered without help in ${r.independent} of ${r.total} topics` +
          (r.recalled ? ' · ' + r.recalled + ' recalled later' : '')

export function PlacementSummary({ workspace: data }: { workspace: Workspace }) {
  const courses = data.subjects.filter((s) => !s.archived)
  if (!courses.length || hasExam(data)) return null
  return (
    <details className="placement-summary">
      <summary>Skills by subject</summary>
      <p className="dim">
        Each topic counts once, even if you answer correctly without help on several different days.
      </p>
      {data.partialHistory && (
        <small>
          These totals use your recent work. Ask your connected tutor to look further back for a specific
          topic.
        </small>
      )}
      <div className="list">
        {courses.map((s) => {
          const result = competence(data, s)
          const placed = placementContext(data, s.id)
          const lesson = placed?.session
          const upcoming = data.plan.suggestions.find((x) => x.subjectId === s.id)
          const detail = lesson?.step || placed?.move?.topic || upcoming?.topic
          return (
            <a key={s.id} className="placement-subject" href={'#subjects/' + s.id}>
              <Square index={s.colour} />
              <span>
                <b>{s.name}</b>
                <small>{counts(result)}</small>
              </span>
              <span>
                {placed?.position && <small>Class · {placed.position.label}</small>}
                {detail && (
                  <small>
                    {lesson ? 'Tutor' : 'Next'} · {detail}
                  </small>
                )}
                {s.deadline && <small>Target · {formatDate(s.deadline)}</small>}
              </span>
              <ChevronRight size={16} aria-hidden />
            </a>
          )
        })}
      </div>
    </details>
  )
}

// Reuse an operation when a save may have succeeded but its acknowledgement was lost.
function usePlacementWrite(refresh: Refresh) {
  const task = useTask()
  const [notice, say] = useState('')
  const pending = useRef<{ key: string; operationId: string } | null>(null)
  function operation(input: object) {
    const key = JSON.stringify(input)
    if (pending.current?.key !== key) pending.current = { key, operationId: crypto.randomUUID() }
    return pending.current.operationId
  }
  function write(payload: object, message: string, after?: () => Promise<void>) {
    void task.run(async () => {
      say('')
      const operationId = operation(payload)
      await api('/api/placement', { ...payload, operationId, confirm: true })
      say(message)
      await after?.()
      await refresh()
      pending.current = null
    })
  }
  return { ...task, write, notice, operation }
}

export function WorkSignal({
  work: w,
  refresh,
  onSaved,
  draft,
}: {
  work: Work
  refresh: Refresh
  onSaved?: (work: Work) => void
  draft?: string
}) {
  const task = usePlacementWrite(refresh)
  const { data } = useStudy()
  if (!['check', 'graph'].includes(w.kind) || w.paperId || hasExam(data)) return null
  const open = w.status === 'open'
  const signal = w.details?.response
  const stale = data.work.some((item) => w.id === item.id && item.version > w.version)
  const blocked = stale || task.busy
  function respond(value: string) {
    task.write(
      { id: w.id, version: w.version, signal: value, ...(open && draft !== undefined ? { draft } : {}) },
      value === 'resume'
        ? 'Ready to resume.'
        : value === 'disputed'
          ? 'This result won’t count towards progress, but we’ve kept your original answer.'
          : open
            ? 'Saved without a mark so you can pick it up later in History.'
            : 'Your response is saved. Try another example to check this step.',
      async () => onSaved?.(await api<Work>('/api/work?id=' + w.id)),
    )
  }
  const button = (value: string, label: string) => (
    <button type="button" className="textlink" disabled={blocked} onClick={() => respond(value)}>
      {label}
    </button>
  )
  return (
    <details className="placement-signal">
      <summary>
        {open ? (signal ? describeEvidence(w) : 'Other ways to continue') : 'What this answer shows'}
      </summary>
      {open ? (
        signal ? (
          <>
            <p>You can return to this question without it counting as a wrong answer.</p>
            {button('resume', 'Resume this question')}
          </>
        ) : (
          <>
            <p>These choices leave your answer unmarked and keep a draft in History.</p>
            <div className="row">
              {button('skip', 'Skip for now')}
              {button('not-covered', 'We haven’t covered this')}
              {button('inaccessible', 'I need another format')}
            </div>
          </>
        )
      ) : (
        <>
          <p>
            <b>{criterionLabel(w)}</b> · {describeEvidence(w)}
          </p>
          {w.details?.confidence === 'sure' && (w.correct === false || w.keyMatch === false) && (
            <p>Which step made this answer seem right?</p>
          )}
          {w.details?.confidence === 'guess' && (
            <p>Try a different example without choices to check the idea.</p>
          )}
          {w.details?.evaluation?.map((row) => (
            <p key={row.criterion}>
              <b>{row.criterion}</b> ·{' '}
              {row.result === 'met' ? 'Met' : row.result === 'revise' ? 'Revisit' : 'Unclear'} ·{' '}
              {w.marker === 'model' ? 'AI feedback, provisional' : 'Self review'}
              <small>
                {row.evidence} {row.next}
              </small>
            </p>
          ))}
          {!signal && w.answer && (
            <div className="row">
              {w.details?.confidence !== 'guess' && button('guess', 'I guessed')}
              {button('disputed', 'Dispute this mark')}
            </div>
          )}
        </>
      )}
      <p role="status">{task.notice}</p>
      <ErrorLine message={task.error} />
    </details>
  )
}

function Evidence({ data, subject }: { data: Workspace; subject: Subject }) {
  const { open } = useStudy()
  const [shown, more] = useState(8)
  const [scope, choose] = useState('')
  const assessments = data.academic?.assessments.filter((a) => a.subjectId === subject.id) ?? []
  const assessment = assessments.find((a) => a.id === scope)
  const result = useMemo(
    () =>
      competence(data, subject, assessment?.scopeChanged || assessment?.restored ? [] : assessment?.topics),
    [data, subject, assessment],
  )
  const inspect = (id: string) => open({ kind: 'work', id })
  const calculation = data.work.find(
    (w) =>
      w.subjectId === subject.id &&
      w.keyOrigin === 'computed' &&
      w.status === 'completed' &&
      (!assessment || result.objectives.some((o) => o.topic === canonicalTopic(subject, w.topic))),
  )
  return (
    <details className="placement-evidence">
      <summary>
        {assessment ? assessment.title + ' · ' : ''}
        {counts(result)}
      </summary>
      {assessments.length > 0 && (
        <label>
          Evidence scope
          <select
            value={assessment?.id ?? ''}
            onChange={(event) => {
              choose(event.target.value)
              more(8)
            }}
          >
            <option value="">Whole course</option>
            {assessments.map((a) => (
              <option key={a.id} value={a.id}>
                {a.title} · {formatDate(a.dueDate)}
              </option>
            ))}
          </select>
        </label>
      )}
      {result.total !== null ? (
        <p>
          {result.practising} practising or revisiting · {result.unchecked} unchecked. Each topic counts once.
          An arithmetic check covers the calculation alone.
        </p>
      ) : assessment ? (
        <p>Confirm the assessment topics in Progress to check your coverage.</p>
      ) : (
        <p>You can start with your goal and add a course outline later.</p>
      )}
      {data.partialHistory && (
        <small>These results cover recent work. Ask your connected tutor to review earlier attempts.</small>
      )}
      {calculation && (
        <button className="textlink" onClick={() => inspect(calculation.id)}>
          {criterionLabel(calculation)} · {describeEvidence(calculation)} <ArrowRight size={14} />
        </button>
      )}
      <ul>
        {result.objectives.slice(0, shown).map((row) => (
          <li key={row.topic}>
            <div>
              <b>{row.topic}</b> · {row.stage === 'diagnose' ? 'Unchecked' : stageLabel[row.stage]}
              <small>{row.reason}</small>
              {row.reviewEdition && (
                <small>Older edition · review the new scope before using that result.</small>
              )}
              {row.evidence && (
                <small>
                  {row.criterion && row.topic !== row.criterion ? row.criterion + ' · ' : ''}
                  {row.evidence}
                  {row.at ? ' · ' + stamp(row.at, data.profile.timezone) : ''}
                </small>
              )}
            </div>
            {row.workId && (
              <div>
                <button
                  type="button"
                  className="textlink"
                  aria-label={'Review ' + row.topic}
                  onClick={() => inspect(row.workId!)}
                >
                  Review
                </button>
                {row.checkedId && row.checkedId !== row.workId && (
                  <button type="button" className="textlink" onClick={() => inspect(row.checkedId!)}>
                    Earlier check
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {result.objectives.length > shown && (
        <button type="button" className="textlink" onClick={() => more(shown + 8)}>
          More topics
        </button>
      )}
      <a href={'#history/' + subject.id} className="textlink">
        View work in History <ArrowRight size={14} />
      </a>
    </details>
  )
}

function manualQuestion(session: PlacementSession, focused: string, kind: string) {
  if (kind === 'reason') return 'Think back to your last answer. What made you choose that first step?'
  if (kind === 'confirm') return 'Without looking at the choices, use a new example to explain your decision.'
  if (kind === 'stretch')
    return 'For “' + focused + '”, when might your usual approach lead to a misleading result?'
  if (session.step && kind !== 'advance')
    return 'Pick up at “' + session.step + '”. What would you do next, and why?'
  return 'Take a familiar example of “' + focused + '”. Show the first step and explain why it matters.'
}

function CoursePlacement({ workspace: data, refresh, subject: s, minutes }: Props & { subject: Subject }) {
  const { open, view } = useStudy()
  const task = usePlacementWrite(refresh)
  const stored = data.placements?.find((p) => p.subjectId === s.id)
  const session = stored?.session
  const context = placementContext({ ...data, minutes }, s.id)
  const move = context?.move
  const position = stored?.position
  const freshTopic =
    data.plan.suggestions.find((r) => r.subjectId === s.id && s.topics.includes(r.topic))?.topic ??
    s.topics[0] ??
    s.name
  const [route, select] = useState<PlacementRoute>('check')
  const [replace, restarting] = useState(false)
  const [clearing, setClear] = useState(false)
  const [startingTopic, choose] = useState(freshTopic)
  const [confirmedStep, setStep] = useState('')
  const revision = { subjectId: s.id, subjectVersion: s.version, version: stored?.version ?? 0 }
  const save = (action: string, fields: object, message: string) =>
    task.write({ ...revision, action, ...fields }, message, async () => {
      restarting(false)
      setClear(false)
    })
  const status = session?.status
  const current = move?.workId ? data.work.find((w) => w.id === move.workId) : undefined
  const remaining = session && session.itemIds.length < session.limit
  // A survey can move beyond its first topic. Do not carry the first
  // criterion, source or unfinished paragraph into an unrelated question.
  const sameTopic = move?.topic === context?.session?.startTopic
  const criterion = current
    ? criterionLabel(current)
    : sameTopic && session
      ? session.criterion
      : 'Give a reason for your first step.'
  const lesson =
    move && session
      ? [
          'Work with me on ' + JSON.stringify(s.name) + '.',
          placementLesson({
            ...session,
            minutes: move.minutes,
            goal: sameTopic ? session.goal : move.topic,
            prior: sameTopic ? session.prior : undefined,
            criterion,
          }),
          'Current topic ' + JSON.stringify(move.topic) + '.',
          'Next step ' + JSON.stringify(move.first) + '.',
          data.profile.preferences.pauseSaves
            ? 'Keep all work private. Do not call save tools.'
            : 'Ask before saving a new step.',
        ].join(' ')
      : ''
  function question() {
    if (!move || !session || !remaining) return
    void task.run(async () => {
      const trial = { subjectId: s.id, topic: move.topic }
      const operationId = task.operation({ ...revision, ...trial, kind: move.kind })
      const check = ['probe', 'advance', 'stretch', 'confirm'].includes(move.kind)
        ? await api<{ available: boolean }>('/api/practice-option', { operationId, ...trial })
        : { available: false }
      const linked = { ...trial, operationId, placementVersion: stored!.version }
      const result = check.available
        ? await api<Receipt>('/api/study/start_practice', linked)
        : await api<Receipt>('/api/study/issue_activity', {
            ...linked,
            mode: 'practice',
            task: 'recall',
            title: ('Starting point · ' + move.topic).slice(0, 160),
            prompt: manualQuestion(session, move.topic, move.kind),
            criterion,
            criteria: [criterion],
            sourceId: sameTopic ? session.sourceId : undefined,
          })
      await refresh()
      open({ kind: 'work', id: result.id })
    })
  }
  const continuing = !!session && session.status !== 'finished'
  const canAsk = remaining && ['probe', 'advance', 'stretch', 'reason', 'confirm'].includes(move?.kind || '')
  const outdated = session && session.courseVersion !== s.version
  const resume = status === 'paused' || outdated
  return (
    <div className="placement-body">
      {stored?.practice && (
        <div className="placement-line">
          <b>Feedback</b>
          <div>
            <p>
              {stored.practice.topic} · {stored.practice.step}
            </p>
            <small>
              Private goal from attempt {stored.practice.revision}. Only the next step and topic go to your
              connected tutor.
            </small>
            <div className="row">
              {context?.approvedPractice && (
                <Copy
                  label="Copy practice prompt"
                  value={'Study ' + JSON.stringify(s.name) + ' with me. ' + context.approvedPractice.first}
                />
              )}
              <a className="textlink" href={'#sharing/review-' + stored.practice.submission}>
                Review source or clear goal <ArrowRight size={14} />
              </a>
            </div>
          </div>
        </div>
      )}
      <div className="placement-line">
        <b>Class</b>
        <div>
          {position ? (
            <>
              <p>{position.label}</p>
              <small>
                {formatDate(position.date)} ·{' '}
                {position.origin === 'material'
                  ? 'Selected material'
                  : position.origin === 'imported'
                    ? 'Imported note'
                    : 'Reported'}
              </small>
            </>
          ) : (
            <span className="dim">No class position recorded</span>
          )}
          <details>
            <summary>{position ? 'Update class position' : 'What did you cover?'}</summary>
            <form
              className="stack"
              key={position?.date + ':' + position?.label}
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                save(
                  'class',
                  { position: { label: f.get('label'), date: f.get('day') } },
                  'Your class position is up to date. Your lesson and previous answers haven’t changed.',
                )
              }}
            >
              <label>
                Last topic or step in class
                <input
                  required
                  name="label"
                  maxLength={200}
                  defaultValue={position?.label}
                  placeholder="e.g. Unit 7, comparing samples"
                />
              </label>
              <label>
                Class date
                <input
                  required
                  name="day"
                  type="date"
                  max={dayOf(data.now, data.profile.timezone)}
                  defaultValue={dayOf(data.now, data.profile.timezone)}
                />
              </label>
              <div className="row">
                <button type="submit" className="outline" disabled={task.busy}>
                  Save class position
                </button>
                {position && (
                  <button
                    type="button"
                    className="textlink"
                    disabled={task.busy}
                    onClick={() =>
                      clearing
                        ? save('class', { position: null }, 'Class positions removed.')
                        : setClear(true)
                    }
                  >
                    {clearing ? 'Confirm removing all class positions' : 'Clear class history'}
                  </button>
                )}
                {clearing && (
                  <button type="button" className="textlink" onClick={() => setClear(false)}>
                    Cancel
                  </button>
                )}
              </div>
              {stored?.previous?.length ? (
                <small>
                  Previously ·{' '}
                  {stored.previous.map((p) => p.label + ' (' + formatDate(p.date) + ')').join(' · ')}
                </small>
              ) : null}
            </form>
          </details>
        </div>
      </div>
      <div className="placement-line">
        <b>Tutor</b>
        <div>
          {session && move && !replace && (
            <>
              <p>
                <strong>{move.topic}</strong> · {(sameTopic && session.step) || move.title}
              </p>
              <small>
                {placementLabels[session.route]} · {session.itemIds.length} saved{' '}
                {session.itemIds.length === 1 ? 'step' : 'steps'} · {move.minutes} min suggested
              </small>
              <small>{criterion}</small>
              {sameTopic && session.prior && <small>Earlier report · {session.prior}. Unverified.</small>}
              {stored?.imported && (
                <small>
                  You imported this starting point. Only new attempts will count towards your progress.
                </small>
              )}
              <p className="placement-why">{move.reason}</p>
              {status === 'active' && !outdated && move.kind !== 'stop' && (
                <>
                  {current ? (
                    <button type="button" className="solid" onClick={() => view(current)}>
                      Continue question <ArrowRight size={15} />
                    </button>
                  ) : (
                    <div className="row">
                      <Copy value={lesson} label="Copy tutor prompt" />
                      {canAsk && (
                        <button type="button" disabled={task.busy} className="textlink" onClick={question}>
                          Try a question here
                        </button>
                      )}
                    </div>
                  )}
                  {!current && canAsk && (
                    <small>
                      Grademy marks short answers when it has an answer key. Written responses need a separate
                      review.
                    </small>
                  )}
                  {!remaining && !current && (
                    <small>You’ve finished the sample. Take the next step back to your tutor chat.</small>
                  )}
                  {session.question && !current && <p>{session.question}</p>}
                  {!current && (
                    <details>
                      <summary>Adjust the next step</summary>
                      <div className="row">
                        {(
                          [
                            ['here', 'Start here'],
                            ['harder', 'Too easy'],
                            ['easier', 'Go back a step'],
                          ] as const
                        ).map(([adjustment, label]) => (
                          <button
                            key={adjustment}
                            type="button"
                            className="textlink"
                            disabled={task.busy}
                            onClick={() =>
                              save(
                                'adjust',
                                { adjustment },
                                'Your next step has changed, and your mark stays the same.',
                              )
                            }
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </details>
                  )}
                </>
              )}
              {outdated && continuing && (
                <p role="status">The course has changed. Check the topic above before continuing.</p>
              )}
              {status === 'paused' && session.question && <p>{session.question}</p>}
              <div className="row">
                {continuing && (
                  <button
                    type="button"
                    className={resume ? 'solid' : 'textlink'}
                    aria-disabled={task.busy}
                    onClick={() => {
                      if (task.busy) return
                      if (resume) save('resume', {}, 'Ready to continue.')
                      else save('pause', {}, 'We’ve saved your place for when you’re ready to continue.')
                    }}
                  >
                    {outdated ? 'Confirm topic and resume' : resume ? 'Resume lesson' : 'Pause lesson'}
                  </button>
                )}
                {continuing && (
                  <button
                    type="button"
                    className="textlink"
                    disabled={task.busy}
                    onClick={() =>
                      save('finish', {}, 'You’ve finished this check. Your answers are in History.')
                    }
                  >
                    Finish check
                  </button>
                )}
                <button type="button" className="textlink" onClick={() => restarting(true)}>
                  Choose another starting point
                </button>
              </div>
            </>
          )}
          {(!session || replace) && (
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault()
                const f = new FormData(e.currentTarget)
                const prior = String(f.get('prior') || '').trim()
                const step = confirmedStep.trim()
                const topic = s.topics.includes(startingTopic) ? startingTopic : freshTopic
                save(
                  'start',
                  {
                    ...(continuing && { replace: true }),
                    session: {
                      route,
                      topic,
                      ...(prior && { prior }),
                      ...(step && { step }),
                      ...(route === 'survey' && { minutes: Number(f.get('minutes')) }),
                    },
                  },
                  'Now that you’ve saved your starting point, you can continue in your chat or try a question here.',
                )
              }}
            >
              <label>
                How would you like to begin?
                <select value={route} onChange={(e) => select(e.target.value as PlacementRoute)}>
                  {placementRoutes.map((route) => (
                    <option key={route} value={route}>
                      {placementLabels[route]}
                      {route === 'check' ? ' · about 3 min' : ''}
                    </option>
                  ))}
                </select>
              </label>
              {s.topics.length ? (
                <label>
                  Starting topic
                  <select value={startingTopic} onChange={(e) => choose(e.target.value)}>
                    {s.topics.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
              ) : (
                <small>
                  Your goal guides the lesson until you add an outline. It won’t be used to estimate a course
                  grade.
                </small>
              )}
              {route === 'work' && (
                <label>
                  What should your tutor look at?
                  <input name="prior" maxLength={500} placeholder="e.g. Feedback on my last essay" />
                  <small>
                    Connected tutors can see the reference you save here. Share the file itself in your tutor
                    chat.
                  </small>
                </label>
              )}
              {route === 'survey' && (
                <label>
                  Suggested minutes
                  <input
                    type="number"
                    name="minutes"
                    min="1"
                    max="180"
                    defaultValue={Math.min(minutes ?? data.profile.preferences.minutes, 10)}
                    required
                  />
                  <small>Sample different topics. You can stop after any question.</small>
                </label>
              )}
              <label>
                Where did you stop? (optional)
                <input
                  value={confirmedStep}
                  onChange={(e) => setStep(e.target.value)}
                  maxLength={300}
                  placeholder="e.g. Paragraph two, using evidence"
                />
              </label>
              {continuing && <p>Replacing this starting point leaves your previous questions in History.</p>}
              <div className="row">
                <button type="submit" className="solid" disabled={task.busy}>
                  {continuing ? 'Replace starting point' : 'Save starting point'}
                </button>
                {replace && (
                  <button type="button" className="textlink" onClick={() => restarting(false)}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
      <div className="placement-line">
        <b>Evidence</b>
        <Evidence data={data} subject={s} />
      </div>
      <p role="status">{task.notice}</p>
      <ErrorLine message={task.error} />
    </div>
  )
}

export function PlacementPanel(props: Props) {
  const { workspace: data, subjectId } = props
  const subjects = data.subjects.filter((s) => !s.archived)
  const [chosen, choose] = useState('')
  const current = subjectId || chosen || data.plan.suggestions[0]?.subjectId
  const subject = subjects.find((s) => s.id === current) ?? (subjectId ? undefined : subjects[0])
  if (!subject || hasExam(data)) return null
  return (
    <details className="placement-panel">
      <summary>Starting point and lesson progress</summary>
      {!subjectId && subjects.length > 1 && (
        <label>
          Study subject
          <select value={subject.id} onChange={(e) => choose(e.target.value)}>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <CoursePlacement key={subject.id} {...props} subject={subject} />
    </details>
  )
}
