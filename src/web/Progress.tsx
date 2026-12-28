import { WeekPlan, ReviewList } from './WeekPlan'
import { api } from './api'
import { openLesson, sourceRules } from '../domain/tutor'
import { useMemo, useState, useEffect, useRef } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, ChevronRight, Clock3, Plus } from 'lucide-react'
import { methodLabels } from '../domain/teaching'
import { focusLabels } from '../domain/coaching'
import { stageLabel } from '../domain/learning'
import { plan } from '../domain/planner'
import { report } from '../domain/stats'
import { timeRows } from '../domain/effort'
import type { Recommendation } from '../domain/types'
import {
  Copy,
  ErrorLine,
  Modal,
  Prompt,
  Square,
  count,
  dayOf,
  formatDate,
  formats,
  minutes,
  useTask,
} from './ui'
import { save, useStudy } from './study'
import { PlacementPanel } from './Placement'
import { CheckInPrompt } from './CheckIns'
import { Effort, type TimeTarget } from './Effort'
import { Academic } from './Academic'

function RecentProgress({ subjectId }: { subjectId?: string }) {
  const { data, open, view } = useStudy()
  const today = dayOf(data.now, data.profile.timezone)
  const { week, recent, papersOnly } = useMemo(() => {
    const stats = report(timeRows(data), data.now, 7, data.profile.timezone)
    const work = data.work.filter((w) => !subjectId || w.subjectId === subjectId)
    const recent = work.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 2)
    return {
      week: subjectId ? stats.subject(subjectId) : stats.current,
      recent,
      papersOnly: work.every((w) => w.paperId),
    }
  }, [data, subjectId])
  const history = subjectId ? '#history/' + subjectId : '#history'
  if (!recent.length && !week.active) {
    const courses = data.subjects.filter((s) => !s.archived && (!subjectId || s.id === subjectId))
    if (courses.length)
      return (
        <section aria-label="Saved subjects" className="recent-work">
          <div className="apart">
            <h2>Saved subjects</h2>
            {courses.length > 3 && (
              <a href="#subjects" className="textlink">
                View all <ArrowRight size={14} />
              </a>
            )}
          </div>
          {courses.slice(0, 3).map((s) => (
            <a href={'#subjects/' + s.id} className="recent-row" key={s.id}>
              <Square index={s.colour} />
              <span className="recent-title">
                <strong>{s.name}</strong>
              </span>
              {s.topics.length > 0 && (
                <span className="recent-date">
                  {s.topics.length} {s.topics.length === 1 ? 'topic' : 'topics'}
                </span>
              )}
              <ChevronRight size={15} />
            </a>
          ))}
          <div className="row">
            <button className="textlink" onClick={() => open({ kind: 'recap', subjectId })}>
              Paste a recap
            </button>
            <button className="textlink" onClick={() => open({ kind: 'setup' })}>
              AI setup <ArrowRight size={14} />
            </button>
          </div>
        </section>
      )
    return (
      <section aria-label="Study activity" className="progress-empty pagehead">
        <h2>No saved activity yet</h2>
        <p>
          {data.profile.preferences.pauseSaves
            ? 'Add a subject to keep your own notes and answers here.'
            : 'Ask your connected tutor to save what you covered today, or add a subject here to start your own record.'}
        </p>
        <div className="row">
          <button className="solid" onClick={() => open({ kind: 'subject' })}>
            <Plus size={15} /> Add a subject
          </button>
          <button className="textlink" onClick={() => open({ kind: 'setup' })}>
            AI setup <ArrowRight size={15} />
          </button>
        </div>
      </section>
    )
  }
  return (
    <>
      <section aria-label="Last 7 days" className="week-stats">
        <div className="apart">
          <h2>Last 7 days</h2>
          <div
            className="study-days"
            aria-label={week.active + (week.active === 1 ? ' active day' : ' active days')}
            role="img"
          >
            {week.data.map((day, i) => {
              const studied = day.active > (week.data[i - 1]?.active ?? 0)
              return (
                <span
                  key={day.date}
                  className={studied ? 'studied' : ''}
                  title={
                    formatDate(day.date) +
                    ' · ' +
                    (studied && !day.time && !day.checks
                      ? 'Lesson'
                      : minutes(day.time) + ' · ' + day.checks + ' answered')
                  }
                />
              )
            })}
          </div>
        </div>
        <dl>
          <div>
            <dt>Study time</dt>
            <dd>{minutes(week.time)}</dd>
          </div>
          <div>
            <dt>Answered</dt>
            <dd>{week.checks}</dd>
          </div>
          <div>
            <dt>Correct unaided</dt>
            <dd aria-label={week.independent ? undefined : 'No verified unaided answers'}>
              {week.independent ? (
                <>
                  {week.right}
                  <span> / {week.independent}</span>
                </>
              ) : (
                '—'
              )}
            </dd>
          </div>
        </dl>
        {week.estimated > 0 && (
          <small>Estimated time · {minutes(week.estimated)} (excluded from the total)</small>
        )}
        {data.partialHistory && <small>Recent records only</small>}
      </section>
      {recent.length > 0 && (
        <section aria-label="Recent work" className="recent-work">
          <div className="apart">
            <h2>Recent work</h2>
            <a className="textlink" href={papersOnly ? '#papers' : history}>
              {papersOnly ? 'View papers' : 'View all'} <ArrowRight size={14} />
            </a>
          </div>
          {recent.map((w) => {
            const course = data.subjects.find((s) => s.id === w.subjectId)
            const on = dayOf(w.updatedAt, data.profile.timezone)
            return (
              <button className="recent-row" key={w.id} onClick={() => view(w)}>
                {course && <Square index={course.colour} />}
                <span className="recent-title">
                  <strong>{w.title || w.topic}</strong>
                  <small>
                    {[course?.name, w.topic !== w.title && w.topic !== course?.name ? w.topic : '']
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className="recent-date">
                  {w.status === 'open' ? 'Draft' : on === today ? 'Today' : formatDate(on)}
                </span>
                <ChevronRight size={15} />
              </button>
            )
          })}
        </section>
      )}
    </>
  )
}

export function Progress({
  subjectId: requestedId,
  onPracticeLink,
}: {
  subjectId?: string
  onPracticeLink?: () => void
}) {
  const { data, open, choose, refresh } = useStudy()
  const courses = data.subjects.filter((s) => !s.archived)
  const selectedSubject = courses.find((s) => s.id === requestedId)
  const subjectId = selectedSubject?.id
  const prefs = data.profile.preferences
  const [override, set] = useState<number>()
  const [timeTarget, setTimeTarget] = useState<TimeTarget>()
  const budget = override ?? prefs.minutes
  const options = [...new Set([5, 10, 15, 25, 45, 60, prefs.minutes, budget])].sort((a, b) => a - b)
  const selected = useMemo(() => plan({ ...data, subjectId, minutes: budget }), [data, subjectId, budget])
  const today = dayOf(data.now, data.profile.timezone)
  const nextWeek = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10)
  const commitments = data.commitments.filter(
    (c) =>
      !c.done &&
      c.date >= today &&
      c.date < nextWeek &&
      (!subjectId || c.subjectId === subjectId) &&
      courses.some((s) => s.id === c.subjectId),
  )
  const activeTimer = data.work.find((w) => w.status === 'open' && w.paperId && w.paperDeadline)
  const total = commitments.reduce((sum, c) => sum + c.minutes, 0)
  const practice = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const panel = practice.current
    if (!panel || !onPracticeLink || !subjectId) return
    panel.open = true
    const summary = panel.querySelector('summary')
    summary?.focus({ preventScroll: true })
    summary?.scrollIntoView({ block: 'start' })
    onPracticeLink()
  }, [onPracticeLink, subjectId])
  if (activeTimer)
    return (
      <section aria-labelledby="running-paper">
        <h1 id="running-paper">Paper in progress</h1>
        <p>You can return to practice and review your answers once you submit this paper.</p>
        <a className="textlink" href={'#papers/' + activeTimer.paperId}>
          Return to paper
        </a>
      </section>
    )
  return (
    <>
      <header className="apart pagehead">
        <h1>Progress</h1>
        {courses.length > 1 || selectedSubject ? (
          <label className="compact-select">
            <select
              value={selectedSubject?.id || ''}
              aria-label="Filter progress by subject"
              onChange={(e) => {
                location.hash = 'progress' + (e.target.value ? '/' + e.target.value : '')
              }}
            >
              <option value="">All subjects</option>
              {courses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        ) : null}
      </header>
      {prefs.pauseSaves && (
        <p className="callout">
          AI saves are paused.{' '}
          <button className="textlink" onClick={() => open({ kind: 'preferences' })}>
            Change preferences
          </button>
        </p>
      )}
      <RecentProgress subjectId={selectedSubject?.id} />
      {courses.length > 0 && (
        <details className="practice-options" ref={practice}>
          <summary>Suggested practice</summary>
          <div className="apart practice-head">
            <span>Time available</span>
            <label className="range">
              <Clock3 size={17} />
              <select
                aria-label="Study time available"
                value={budget}
                onChange={(e) => set(Number(e.target.value))}
              >
                {options.map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
              <ChevronDown size={15} />
            </label>
          </div>
          {selected.suggestions.length > 0 ? (
            <div className="list">
              {selected.suggestions.slice(0, 3).map((p) => {
                const subject = data.subjects.find((s) => s.id === p.subjectId)!
                const linked = data.commitments.find((c) => c.id === p.commitmentId)
                return (
                  <article
                    className="suggestion"
                    key={p.commitmentId ?? [p.subjectId, p.kind, p.topic, p.title].join('/')}
                  >
                    <div>
                      <small className="row">
                        <Square index={subject.colour} />
                        {subject.name}
                        {linked && !p.needsTaskTopic && p.topic !== p.title ? ' · ' + p.topic : ''} ·{' '}
                        {p.practice?.languageFocus ? focusLabels[p.practice.languageFocus] : formats[p.mode]}{' '}
                        · {p.minutes} min
                      </small>
                      <h3>{p.title}</h3>
                      <p>{p.reason}</p>
                      {linked && (
                        <button
                          className="textlink"
                          onClick={() =>
                            open({ kind: 'commitment', subjectId: linked.subjectId, item: linked })
                          }
                        >
                          {p.overdue ? 'Reschedule or finish' : 'Update task'} <ArrowUpRight size={14} />
                        </button>
                      )}{' '}
                      {p.kind === 'resume' ? (
                        <button className="textlink" onClick={() => open({ kind: 'suggestion', item: p })}>
                          View suggested prompt <ArrowUpRight size={14} />
                        </button>
                      ) : (
                        <Copy
                          variant="textlink"
                          value={p.prompt}
                          label="Copy prompt"
                          onCopied={() => count(data.profile, 'copy_prompt')}
                        />
                      )}
                    </div>
                    <button className="textlink" onClick={() => choose(p)}>
                      {p.kind === 'resume' ? 'Open draft' : 'Practice options'} <ArrowRight size={15} />
                    </button>
                  </article>
                )
              })}
            </div>
          ) : (
            <p className="dim">No suggestions yet.</p>
          )}
          <div className="row">
            <button
              className="textlink"
              onClick={() =>
                open({
                  kind: 'prompt',
                  title: 'What did you cover today?',
                  value: [
                    'I have ' + budget + ' minutes. Help me revisit today’s class. ' + openLesson,
                    sourceRules,
                    prefs.pauseSaves
                      ? 'Keep this lesson private.'
                      : 'If connected, check my saved subject first and ask before updating it. Otherwise finish with a short recap I can save.',
                  ].join('\n'),
                })
              }
            >
              Review today’s class <ArrowRight size={15} />
            </button>

            <a className="textlink" href="#papers">
              Create a paper <ArrowRight size={14} />
            </a>
          </div>
        </details>
      )}
      {!subjectId && <CheckInPrompt />}
      {courses.length > 0 && (
        <>
          {data.features?.placement !== false && (
            <PlacementPanel
              workspace={{ ...data, plan: selected }}
              minutes={budget}
              refresh={refresh}
              subjectId={subjectId}
            />
          )}
          <section className={data.features?.academic !== false ? 'stack' : 'stack divided'}>
            {data.features?.academic !== false && (
              <Academic
                workspace={data}
                refresh={refresh}
                onLog={(assessmentId, blockId) => setTimeTarget({ assessmentId, blockId })}
              />
            )}
            <Effort subjectId={subjectId} target={timeTarget} setTarget={setTimeTarget} />
            <WeekPlan />
            {total > 0 && (
              <p className="dim">
                {commitments.length} {commitments.length === 1 ? 'task' : 'tasks'} due in the next 7 days ·{' '}
                {minutes(total)} planned
              </p>
            )}
            <ReviewList subjectId={subjectId} reviews={selected.reviews} today={today} />
            {selected.insights.length > 0 && (
              <details>
                <summary>Study patterns</summary>
                {selected.insights.slice(0, 5).map((r, i) => (
                  <div key={i}>
                    <h3>{r.title}</h3>
                    <p className="dim">{r.detail}</p>
                  </div>
                ))}
              </details>
            )}
          </section>
        </>
      )}
    </>
  )
}

export function Practice({ item: p }: { item: Recommendation }) {
  const { data, open, refresh, view } = useStudy()
  const { error, run, busy } = useTask()
  const op = useMemo(() => crypto.randomUUID(), [p])
  const [available, setAvailable] = useState('')
  useEffect(() => {
    if (
      p.kind === 'resume' ||
      p.practice?.approach === 'language' ||
      p.assessmentId ||
      p.needsTaskTopic ||
      data.work.some((w) => w.paperDeadline && w.status === 'open')
    )
      return
    let current = true
    api<{ available: boolean }>('/api/practice-option', {
      subjectId: p.subjectId,
      topic: p.topic,
      purpose: p.purpose,
      relatedId: p.workId,
      operationId: op,
    })
      .then((r) => {
        if (current) setAvailable(r.available ? op : '')
      })
      .catch(() => {
        if (current) setAvailable('')
      })
    return () => {
      current = false
    }
  }, [op, p, data.work])
  const subject = data.subjects.find((s) => s.id === p.subjectId)!
  const old = data.work.find((w) => w.id === p.workId)
  const task = data.commitments.find((c) => c.id === p.commitmentId)
  const objective = data.plan.objectives.find((o) => o.objectiveId === p.objectiveId)
  return (
    <Modal title={p.title} close={() => open(null)} wide>
      <div className="stack">
        <small>
          {subject.name} ·{' '}
          {p.practice?.languageFocus ? focusLabels[p.practice.languageFocus] : formats[p.mode]} · {p.minutes}{' '}
          min
        </small>
        <p>{p.reason}</p>
        {objective && objective.stage !== 'diagnose' && (
          <small>
            {stageLabel[objective.stage]}
            {!old?.reflection && p.reason !== objective.reason ? ' · ' + objective.reason : ''}
          </small>
        )}
        {p.assessmentId && p.mode === 'exam' && (
          <p>
            Check the outline with your tutor before starting the timer.{' '}
            <a className="textlink" href={'#papers/mock/' + p.assessmentId} onClick={() => open(null)}>
              Plan this mock in History
            </a>
          </p>
        )}
        {!p.assessmentId && p.teaching && !p.practice?.feedbackPending && (
          <details>
            <summary>How we’ll practise · {methodLabels[p.teaching.method]}</summary>
            {p.reason !== p.teaching.reason && <p>{p.teaching.reason}</p>}
            {p.teaching.observation && <p>{p.teaching.observation}</p>}
            <p>
              To change how you practise this topic, open the lesson in History and choose “Tell my tutor”.
            </p>
          </details>
        )}
        {task && (
          <button
            className="textlink start"
            onClick={() => open({ kind: 'commitment', item: task, subjectId: task.subjectId })}
          >
            Update remaining time or finish
          </button>
        )}
        {old?.next && (
          <p>
            <b>Saved next step</b>
            <br />
            {old.next}
          </p>
        )}
        <h3>Suggested prompt</h3>
        <Prompt value={p.prompt} profile={data.profile} />
        {((!p.assessmentId && !p.needsTaskTopic) || old) && (
          <div className="row divided">
            {p.kind === 'resume' && old ? (
              <button className="outline" onClick={() => view(old)}>
                Resume saved work <ArrowRight size={15} />
              </button>
            ) : (
              <>
                {available === op && !p.assessmentId && !p.needsTaskTopic && (
                  <button
                    className="outline"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const saved = await save(
                          'start_practice',
                          { subjectId: subject.id, topic: p.topic, purpose: p.purpose, relatedId: p.workId },
                          op,
                        )
                        await refresh()
                        open({ kind: 'work', id: saved.id })
                      })
                    }
                  >
                    <BookOpen size={16} /> Try a quick question here
                  </button>
                )}
                {old && (
                  <button className="textlink" onClick={() => view(old)}>
                    Last attempt
                  </button>
                )}
              </>
            )}
          </div>
        )}
        <ErrorLine message={error} />
        {(error || (!available && !p.assessmentId && p.kind !== 'resume' && !p.needsTaskTopic)) && (
          <button
            className="textlink start"
            onClick={() => {
              count(data.profile, 'fallback')
              open({ kind: 'add', subjectId: p.subjectId })
            }}
          >
            Add work from chat <ArrowRight size={16} />
          </button>
        )}
      </div>
    </Modal>
  )
}
