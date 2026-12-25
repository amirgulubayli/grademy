import { WeekPlan, ReviewList } from './WeekPlan'
import { api } from './api'
import { openLesson, sourceRules } from '../domain/tutor'
import { useMemo, useState, useEffect } from 'react'
import { ArrowRight, ArrowUpRight, BookOpen, ChevronDown, Clock3, Plus } from 'lucide-react'
import { methodLabels } from '../domain/teaching'
import { stageLabel } from '../domain/learning'
import { plan } from '../domain/planner'
import { NotebookSteps } from './NotebookGuide'
import { setupFor } from './setup'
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
  homes,
  minutes,
  useTask,
} from './ui'
import { save, useStudy } from './study'
import { PlacementPanel } from './Placement'
import { CheckInPrompt } from './CheckIns'
import { Effort, type TimeTarget } from './Effort'
import { Academic } from './Academic'

export function Progress({ subjectId }: { subjectId?: string }) {
  const { data, open, choose, refresh } = useStudy()
  const prefs = data.profile.preferences
  const [override, set] = useState<number>()
  const [timeTarget, setTimeTarget] = useState<TimeTarget>()
  const budget = override ?? prefs.minutes
  const options = [...new Set([5, 10, 15, 25, 45, 60, prefs.minutes, budget])].sort((a, b) => a - b)
  const selected = useMemo(() => plan({ ...data, subjectId, minutes: budget }), [data, subjectId, budget])
  const courses = data.subjects.filter((s) => !s.archived)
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
  const selectedSubject = courses.find((s) => s.id === subjectId)
  if (activeTimer)
    return (
      <section aria-labelledby="running-paper">
        <h1 id="running-paper">Paper in progress</h1>
        <p>Your timer is running. Practice and feedback will return after submission.</p>
        <a className="textlink" href={'#papers/' + activeTimer.paperId}>
          Return to paper
        </a>
      </section>
    )
  return (
    <>
      <header className="apart pagehead">
        <div>
          <h1>Progress</h1>
          <p>What to work on next</p>
        </div>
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
      </header>
      {!subjectId && !activeTimer && <CheckInPrompt />}
      {prefs.pauseSaves && (
        <p className="callout">
          AI saves are paused.{' '}
          <button className="textlink" onClick={() => open({ kind: 'preferences' })}>
            Change preferences
          </button>
        </p>
      )}
      <section>
        <div className="apart practice-head">
          <h2>Suggested practice</h2>
          {courses.length > 1 && (
            <label className="compact-select">
              <select
                value={selectedSubject?.id || ''}
                aria-label="Filter practice by subject"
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
          )}
        </div>
        {selected.suggestions.length > 0 ? (
          <div className="list">
            {selected.suggestions.slice(0, 3).map((p, i) => {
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
                      {formats[p.mode]} · {p.minutes} min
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
                  <button className={i ? 'outline' : 'solid'} onClick={() => choose(p)}>
                    {p.kind === 'resume' ? 'Continue' : 'Start'} <ArrowRight size={15} />
                  </button>
                </article>
              )
            })}
          </div>
        ) : courses.length ? (
          <div className="stack divided">
            <p className="dim">
              No practice due here. Choose a subject to start something else, or bring today’s notes to your
              tutor.
            </p>
            <a href="#subjects" className="textlink">
              Choose a subject
            </a>
          </div>
        ) : (
          <div className="stack divided">
            <p className="dim">
              Tell us what you’re studying. Add a deadline if you have one, and your first suggestion will
              appear here.
            </p>
            <button className="solid start" onClick={() => open({ kind: 'subject' })}>
              <Plus size={16} /> Add a subject
            </button>
          </div>
        )}
      </section>
      {data.features?.placement !== false && (
        <PlacementPanel
          workspace={{ ...data, plan: selected }}
          minutes={budget}
          refresh={refresh}
          subjectId={subjectId}
        />
      )}
      <section className="mini-guide">
        <div>
          <h3>“Go, let’s get started.”</h3>
          <p>
            Say it in a connected chat. Your tutor can pick up the next question or switch to a diagram,
            worked example or quick test.
          </p>
        </div>
        <div className="row">
          {!activeTimer && (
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
          )}
          <button className="textlink" onClick={() => open({ kind: 'tutorial' })}>
            How it works <ArrowRight size={15} />
          </button>
        </div>
      </section>
      {!activeTimer && courses.length > 0 && (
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
              {minutes(total)} of work due over the next seven days across {commitments.length}{' '}
              {commitments.length === 1 ? 'task' : 'tasks'}.{' '}
              {total <= budget
                ? 'It fits into one session.'
                : 'Allow ' + Math.ceil(total / budget) + ' sessions of up to ' + budget + ' minutes.'}
            </p>
          )}
          <ReviewList subjectId={subjectId} reviews={selected.reviews} today={today} />
          {selected.insights.slice(0, 5).map((r, i) => (
            <div key={i}>
              <h3>{r.title}</h3>
              <p className="dim">{r.detail}</p>
            </div>
          ))}
        </section>
      )}
      <div className="row divided">
        <button className="textlink" onClick={() => open({ kind: 'preferences' })}>
          Teaching preferences <ArrowRight size={14} />
        </button>
        <a className="textlink" href="#papers">
          Create a paper <ArrowRight size={14} />
        </a>
      </div>
    </>
  )
}
export function Tutorial() {
  const { data, open } = useStudy()
  const host = data.profile.preferences.host
  if (host === 'NotebookLM')
    return (
      <Modal title="Make a NotebookLM guide" close={() => open(null)}>
        <div className="stack">
          <NotebookSteps />
          <button className="textlink start" onClick={() => open({ kind: 'setup' })}>
            Connection and workspace guide <ArrowRight size={15} />
          </button>
        </div>
      </Modal>
    )
  const { prompt, portable, oauth } = setupFor(host, { profile: data.profile, subjects: data.subjects })
  return (
    <Modal title="Study in your own chat" close={() => open(null)}>
      <div className="stack">
        <div>
          <h3>1. {portable ? 'Start with a goal' : 'Paste the setup prompt'}</h3>
          <p>
            {!portable &&
              (oauth
                ? 'Approve grademy access when prompted. '
                : 'Your assistant can guide you through connecting a desktop client. ')}
            Tell {host === 'Other' ? 'your assistant' : host} what you want to learn. Give it your course
            name, a page from your notes or a deadline. Ask it to show you the outline before saving it.
          </p>
        </div>
        <div>
          <h3>2. Say “Go, let’s get started.”</h3>
          <p>
            Try “I can do it, but I don’t know why.” Your tutor can try a different example and check what you
            remember later. Choose Tell my tutor in History to save or change your feedback.
          </p>
        </div>
        <div>
          <h3>3. Pick up the same question</h3>
          <p>
            Ask the tutor to save where you stopped. Check the cloud icon for the last study update. In
            another connected chat, ask to check Grademy and continue. Without a connection, save a recap in
            History.
          </p>
        </div>
        <div className="row">
          <Copy value={prompt} label="Copy setup prompt" />
          {homes[host] && (
            <a href={homes[host]} className="textlink" target="_blank" rel="noreferrer">
              Open {host}
              <ArrowUpRight size={15} />
            </a>
          )}
        </div>
        <button className="textlink start" onClick={() => open({ kind: 'setup' })}>
          Connection and workspace guide <ArrowRight size={15} />
        </button>
      </div>
    </Modal>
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
          {subject.name} · {formats[p.mode]} · {p.minutes} min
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
        {!p.assessmentId && p.teaching && (
          <details>
            <summary>How we’ll practise · {methodLabels[p.teaching.method]}</summary>
            {p.reason !== p.teaching.reason && <p>{p.teaching.reason}</p>}
            {p.teaching.observation && <p>{p.teaching.observation}</p>}
            <p>
              After your turn, the tutor can give a smaller clue or try a fresh example. Use “Tell my tutor”
              in History to change what comes next.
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
            Add an activity from my chat <ArrowRight size={16} />
          </button>
        )}
      </div>
    </Modal>
  )
}
