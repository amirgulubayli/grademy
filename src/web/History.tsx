import { handover, quoteStudyText } from '../domain/sessions'
import { SourceLine } from './CourseOutline'
import { useRef, useState } from 'react'
import { WorkSignal } from './Placement'
import { ArrowRight, BookOpen, Check, ChevronDown, Plus, Search } from 'lucide-react'
import { evidenceLabel, isAssessment, verified } from '../domain/evidence'
import { retryPrompt } from '../domain/prompts'
import { MODES, SIGNALS, type Work } from '../domain/types'
import { canReflect, methodLabels, signalLabels } from '../domain/teaching'
import { focusLabels } from '../domain/coaching'
import { plan } from '../domain/planner'
import { api } from './api'
import { useStudy, save } from './study'
import { Entry, ErrorLine, Mark, Modal, formats, stamp, useTask, minutes, count, Copy } from './ui'
import { Papers } from './Papers'
import { LessonMethod, Sessions } from './Sessions'
import { useWorking } from './Parts'

const nice: Record<Work['kind'], string> = {
  lesson: 'Lesson',
  check: 'Question',
  note: 'Note',
  resource: 'Resource',
  paper: 'Paper',
  graph: 'Diagram',
}
// Use the same description in the list and in a session. How the learner
// answered is separate from who checked the work and whether it was correct.
function resultLabel(w: Work) {
  if (w.status === 'open') return 'Unfinished'
  if (w.details?.response === 'disputed') return 'Disputed'
  if (w.status === 'review') return 'Needs review'
  if (w.correction) return 'Correction (unverified)'
  if (w.marker === 'model') return 'AI feedback'
  if (w.marker === 'self') return 'Self-review'
  if (w.marker !== 'key') return nice[w.kind]
  if (!verified(w)) return 'Provisional result'
  if (w.keyOrigin === 'computed') return w.correct ? 'Calculation correct' : 'Check the calculation'
  return w.correct ? 'Correct' : 'Needs practice'
}

function label(w: Work) {
  const outcome = resultLabel(w)
  if (!isAssessment(w)) return outcome
  if (w.help === 'assisted') return outcome + ' · With help'
  if (w.status === 'open') return outcome
  if (w.details?.confidence === 'guess') return outcome + ' · Guessed'
  return w.help === 'independent' ? outcome + ' · Unaided' : outcome
}

function Handover({ work, course }: { work: Work; course: string }) {
  const [draft, setDraft] = useState(() => handover(work, course))
  const [includeFirst, include] = useState(false)
  const { data } = useStudy()
  const [includeExtract, extract] = useState(false)
  const source = data.subjects
    .find((s) => s.id === work.subjectId)
    ?.materials?.find((m) => m.id === work.details?.sourceId)
  const passage = source?.excerpt
    ? [source.title, 'v' + source.revision, source.location, source.excerpt].filter(Boolean).join(' · ')
    : ''
  const earlier = work.firstAnswer && work.firstAnswer !== work.answer ? work.firstAnswer : ''
  const value =
    draft.trim() +
    (includeFirst && earlier ? '\nFirst working (quoted): ' + quoteStudyText(earlier) : '') +
    (includeExtract && passage ? '\nSelected source (quoted) · ' + quoteStudyText(passage) : '')
  return (
    <div className="stack">
      <label>
        Edit what goes to the next chat
        <textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} />
      </label>
      {earlier && (
        <label className="tick">
          <input type="checkbox" checked={includeFirst} onChange={(e) => include(e.target.checked)} />
          Include my first working
        </label>
      )}
      {includeFirst && earlier && <p className="work-prompt">{earlier}</p>}
      {passage && (
        <label className="tick">
          <input type="checkbox" checked={includeExtract} onChange={(e) => extract(e.target.checked)} />
          Include the selected source passage
        </label>
      )}
      {includeExtract && passage && <p className="work-prompt">{passage}</p>}
      <small>
        Check for private details before pasting. Editing this copy leaves your saved work unchanged.
      </small>
      {value && (
        <div className="row">
          <Copy label="Copy handover" value={value} onCopied={() => count(data.profile, 'copy_prompt')} />
        </div>
      )}
    </div>
  )
}

const emptyHistory: Record<string, string> = {
  Unfinished: 'You have no unfinished work here.',
  Questions: 'Questions will appear here when you or your tutor save them.',
  Notes: 'This is where you’ll find saved lessons, notes and resources.',
  Sessions: 'Save work in a subject or paste a recap to see your sessions here.',
}

export function History({
  subjectId,
  papers,
  paperId,
  mockId,
}: {
  subjectId?: string
  papers: boolean
  paperId?: string
  mockId?: string
}) {
  const { data, refresh, view, open } = useStudy()
  const [q, search] = useState(''),
    [filter, set] = useState('All')
  const [more, setMore] = useState<{ query: string; items: Work[] } | null>(null)
  const task = useTask()
  const query = q.trim().toLowerCase()
  const courses = new Map(data.subjects.map((s) => [s.id, s]))
  const selected = subjectId ? courses.get(subjectId) : undefined
  const supported = data.subjects.some((s) => !s.archived)
  const matchesFilters = (w: Work) =>
    !w.paperId &&
    (!selected || w.subjectId === selected.id) &&
    (filter === 'All' ||
      filter === 'Sessions' ||
      (filter === 'Unfinished' && w.status === 'open') ||
      (filter === 'Questions' && ['check', 'graph'].includes(w.kind)) ||
      (filter === 'Notes' && ['lesson', 'note', 'resource'].includes(w.kind)))
  const rows = data.work.filter(
    (w) =>
      matchesFilters(w) &&
      (!query ||
        [
          w.title,
          w.topic,
          w.host,
          w.source,
          w.originalTopic ?? '',
          w.next,
          w.prompt,
          w.answer,
          w.firstAnswer,
          w.correction,
          w.feedback,
          courses.get(w.subjectId)?.name,
          label(w),
          nice[w.kind],
        ]
          .join(' ')
          .toLowerCase()
          .includes(query)),
  )
  const searched = more?.query === query
  const known = new Set(rows.map((w) => w.id))
  const older = searched ? more.items.filter((w) => !known.has(w.id) && matchesFilters(w)) : []
  const matches = older.length ? rows.concat(older).sort((a, b) => b.updatedAt - a.updatedAt) : rows
  const empty = query
    ? 'No matching work.'
    : !data.subjects.length
      ? 'Add a subject to save a lesson, question or note.'
      : (emptyHistory[filter] ?? 'No saved work here yet.')
  function updateSearch(value: string) {
    search(value)
    setMore(null)
    task.say('')
  }
  return (
    <>
      <header className="apart pagehead row">
        <h1>History</h1>
        {!papers &&
          (selected?.archived ? (
            <a className="textlink" href={'#subjects/' + selected.id}>
              Archived subject <ArrowRight size={14} />
            </a>
          ) : (
            <div className="row">
              {supported && (
                <button className="textlink" onClick={() => open({ kind: 'recap', subjectId: selected?.id })}>
                  Paste a recap
                </button>
              )}
              <button
                className="solid"
                onClick={() =>
                  open(supported ? { kind: 'add', subjectId: selected?.id } : { kind: 'subject' })
                }
              >
                <Plus size={16} />
                {supported ? 'Add work' : 'Add subject'}
              </button>
            </div>
          ))}
      </header>
      <div className="filters" role="group" aria-label="History filters">
        {['All', 'Sessions', 'Questions', 'Notes', 'Unfinished', 'Papers'].map((n) => (
          <button
            aria-pressed={papers ? n === 'Papers' : n === filter}
            key={n}
            onClick={() => {
              updateSearch('')
              if (n === 'Papers') location.hash = 'papers'
              else {
                set(n)
                if (papers) location.hash = 'history'
              }
            }}
          >
            {n}
          </button>
        ))}
      </div>
      {papers ? (
        <Papers workspace={data} refresh={refresh} paperId={paperId} mockId={mockId} />
      ) : (
        <>
          <div className="searchline">
            <Search size={17} />
            <input
              type="search"
              placeholder="Search saved work"
              aria-label="Search saved work"
              value={q}
              onChange={(e) => updateSearch(e.target.value)}
            />
            <label className="compact-select">
              <select
                aria-label="Filter history by subject"
                value={selected?.id || ''}
                onChange={(e) => {
                  task.say('')
                  location.hash = 'history' + (e.target.value ? '/' + e.target.value : '')
                }}
              >
                <option value="">All subjects</option>
                {data.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} />
            </label>
          </div>
          {!matches.length ? (
            <div className="row">
              <p className="dim" role="status">
                {empty}
              </p>
              {query && (
                <button className="textlink" onClick={() => updateSearch('')}>
                  Clear search
                </button>
              )}
            </div>
          ) : filter === 'Sessions' ? (
            <Sessions rows={matches} label={label} />
          ) : (
            <section className="history">
              {matches.map((w) => (
                <Entry
                  key={w.id}
                  index={courses.get(w.subjectId)?.colour}
                  title={w.title}
                  detail={[
                    courses.get(w.subjectId)?.name,
                    label(w),
                    w.minutes > 0 && minutes(w.minutes) + (w.timeKind === 'estimated' ? ' estimated' : ''),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  end={
                    <>
                      <Mark name={w.host} />
                      {stamp(w.updatedAt, data.profile.timezone)}
                    </>
                  }
                  run={() => view(w)}
                />
              ))}
            </section>
          )}
          {data.partialHistory && (
            <div className="stack">
              {!query ? (
                <small>Search by keyword to find work from further back.</small>
              ) : searched ? (
                <small role="status">
                  {more.items.length === 50
                    ? 'Checked the first 50 archive results. Narrow your search to find older work.'
                    : older.length
                      ? 'Older matches included.'
                      : 'No additional matches in the archive.'}
                </small>
              ) : (
                <button
                  className="textlink start"
                  disabled={task.busy}
                  onClick={() =>
                    task.run(async () =>
                      setMore({
                        query,
                        items: await api<Work[]>('/api/history?q=' + encodeURIComponent(query)),
                      }),
                    )
                  }
                >
                  {task.busy ? 'Searching…' : 'Search older work'}
                </button>
              )}
              <ErrorLine message={task.error} />
            </div>
          )}
        </>
      )}
    </>
  )
}

export function AddWork({ subjectId }: { subjectId?: string }) {
  const { data, open, refresh } = useStudy()
  const subjects = data.subjects.filter((s) => !s.archived)
  const [course, choose] = useState(subjects.find((s) => s.id === subjectId) || subjects[0])
  const [check, set] = useState('lesson')
  const [op] = useState(() => crypto.randomUUID())
  const task = useTask()
  if (!course)
    return (
      <Modal title="Add a subject first" close={() => open(null)}>
        <button className="solid" onClick={() => open({ kind: 'subject' })}>
          Add subject
        </button>
      </Modal>
    )
  return (
    <Modal title="Add work" close={() => open(null)}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          const f = new FormData(e.currentTarget),
            get = (key: string) => String(f.get(key) || '').trim()
          void task.run(async () => {
            const base = {
              title: get('title'),
              topic: get('topic') || course.name,
              subjectId: course.id,
              prompt: get('prompt'),
              mode: get('mode'),
              source: get('source'),
            }
            const result =
              check === 'open'
                ? await save(
                    'issue_activity',
                    { ...base, ...(get('key') ? { solution: get('key') } : {}) },
                    op,
                  )
                : await save(
                    'record_study',
                    {
                      ...base,
                      kind: check,
                      ...(check === 'lesson' && get('teachingMethod')
                        ? { teachingMethod: get('teachingMethod') }
                        : {}),
                      minutes: Number(f.get('minutes')),
                      timeKind: 'reported',
                      answer: get('answer'),
                      feedback: get('feedback'),
                      next: get('next'),
                      help: get('help') || 'unknown',
                      ...(get('result') ? { correct: get('result') === 'yes' } : {}),
                    },
                    op,
                  )
            await refresh()
            open({ kind: 'work', id: result.id })
          })
        }}
      >
        <div className="fields">
          <label>
            Subject
            <select
              value={course.id}
              onChange={(e) => choose(subjects.find((s) => s.id === e.target.value)!)}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Type
            <select value={check} onChange={(e) => set(e.target.value)}>
              <option value="lesson">Lesson</option>
              <option value="open">New question</option>
              <option value="check">Past answer</option>
              <option value="note">Note</option>
              <option value="resource">Resource</option>
            </select>
          </label>
        </div>
        <label>
          Title
          <input name="title" required maxLength={160} placeholder="Give this work a short title" />
        </label>
        <label>
          Topic
          <input name="topic" list="topics" autoComplete="off" placeholder={course.name} maxLength={130} />
          <datalist id="topics">
            {course.topics.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </label>
        <label>
          {['open', 'check'].includes(check) ? 'Question' : 'What did you work on?'}
          <textarea
            rows={3}
            name="prompt"
            required
            maxLength={5000}
            placeholder={
              check === 'lesson' ? 'Paste a short recap without any private details from the chat.' : ''
            }
          />
        </label>
        {check === 'open' && (
          <label>
            Exact short answer (optional)
            <input name="key" maxLength={300} placeholder="Leave blank for written review" />
          </label>
        )}
        {check === 'check' && (
          <>
            <label>
              Your answer
              <textarea name="answer" required maxLength={5000} />
            </label>
            <label>
              Feedback
              <input name="feedback" maxLength={2400} />
            </label>
            <div className="fields">
              <label>
                Self-review
                <select name="result">
                  <option value="">Needs review</option>
                  <option value="yes">Correct</option>
                  <option value="no">Missed</option>
                </select>
              </label>
              <label>
                Help
                <select name="help">
                  <option value="unknown">Unsure</option>
                  <option value="assisted">Used help</option>
                  <option value="independent">No help</option>
                </select>
              </label>
            </div>
          </>
        )}
        <div className="fields">
          <label>
            Format
            <select name="mode" defaultValue={check === 'lesson' ? 'explain' : 'practice'}>
              {MODES.map((m) => (
                <option key={m} value={m}>
                  {formats[m]}
                </option>
              ))}
            </select>
          </label>
          {check !== 'open' && (
            <label>
              Minutes studied
              <input type="number" min={0} max={720} name="minutes" defaultValue={0} />
            </label>
          )}
        </div>
        {check === 'lesson' && <LessonMethod />}
        {check !== 'open' && (
          <label>
            Next step
            <input name="next" maxLength={1500} placeholder="Optional follow-up" />
          </label>
        )}
        <label>
          Source
          <input name="source" maxLength={1200} placeholder="Optional page, reference or AI tool" />
        </label>
        <ErrorLine message={task.error} />
        <button className="solid" disabled={task.busy}>
          Save work
        </button>
      </form>
    </Modal>
  )
}

export function WorkDialog({ id }: { id: string }) {
  const { data, refresh, open, view } = useStudy()
  const [confidence, rate] = useState('')
  const retry = useRef<{ payload: string; operationId: string } | undefined>(undefined)
  const [w, set] = useState(() => data.work.find((r) => r.id === id))
  const [draft, write] = useState(w?.answer || '')
  const [helped, help] = useState(w?.help === 'assisted')
  const [notice, say] = useState('')
  const [time, duration] = useState('')
  const task = useTask()
  const working = useWorking(w)
  if (!w)
    return (
      <Modal title="Open saved work" close={() => open(null)}>
        <button
          className="solid"
          onClick={() =>
            task.run(async () => {
              const item = await api<Work>('/api/work?id=' + encodeURIComponent(id))
              set(item)
              write(item.answer)
              help(item.help === 'assisted')
            })
          }
        >
          Load item
        </button>
        <ErrorLine message={task.error} />
      </Modal>
    )
  const course = data.subjects.find((s) => s.id === w.subjectId)
  const previous = data.work.find((other) => other.id === w.relatedId)
  const next = data.work.filter((other) => other.relatedId === w.id)
  const changed = data.work.some((current) => current.id === w.id && current.version > w.version)
  function act(action: string, details: object = {}) {
    if (!w) return
    void task.run(async () => {
      const input = {
        id: w.id,
        version: w.version,
        ...(w.status === 'open' ? working.payload : {}),
        ...details,
      }
      const payload = JSON.stringify([action, input])
      if (retry.current?.payload !== payload) retry.current = { payload, operationId: crypto.randomUUID() }
      await save(action, input, retry.current.operationId)
      const item = await api<Work>('/api/work?id=' + id)
      if (item.help === 'assisted') help(true)
      if (action === 'submit_attempt') count(data.profile, 'check_complete')
      say(
        action === 'save_checkpoint'
          ? 'Draft saved.'
          : action === 'reflect_on_work'
            ? item.reflection
              ? 'Tutor feedback saved.'
              : 'Tutor feedback removed.'
            : action === 'request_hint'
              ? 'Hint recorded.'
              : 'Saved in History.',
      )
      set(item)
      await refresh()
    })
  }
  return (
    <Modal title={w.title} close={() => open(null)} wide>
      <div className="stack">
        <small>
          <Mark name={w.host} />{' '}
          {[
            w.host,
            course?.name,
            w.topic !== course?.name && w.topic,
            stamp(w.updatedAt, data.profile.timezone),
          ]
            .filter(Boolean)
            .join(' · ')}
        </small>
        <p className="work-prompt">{w.prompt}</p>
        {working.view(w.status !== 'open' || task.busy)}
        {previous && (
          <button className="textlink start" onClick={() => view(previous)}>
            From {previous.title} <ArrowRight size={14} />
          </button>
        )}
        {w.firstAnswer && w.firstAnswer !== w.answer && (
          <div className="divided">
            <small>First working{w.firstHelp === 'assisted' ? ' · With help' : ''}</small>
            <p className="work-prompt">{w.firstAnswer}</p>
          </div>
        )}
        {w.shownHint && (
          <p className="callout" role="note" aria-label="Hint received">
            <strong>Hint</strong> {w.shownHint}
          </p>
        )}
        {w.status === 'open' ? (
          <>
            {w.choices ? (
              <fieldset>
                <legend>Choose one answer</legend>
                {w.choices.map((choice) => (
                  <label key={choice} className="tick choice-row">
                    <input
                      type="radio"
                      name="answer"
                      checked={draft === choice}
                      onChange={() => write(choice)}
                    />
                    {choice}
                  </label>
                ))}
              </fieldset>
            ) : (
              <label>
                {working.written ? 'Your answer (optional if you finish every step)' : 'Your answer'}
                <textarea rows={3} maxLength={5000} value={draft} onChange={(e) => write(e.target.value)} />
              </label>
            )}
            <div className="fields">
              <label className="tick">
                <input
                  type="checkbox"
                  disabled={w.help === 'assisted'}
                  checked={helped}
                  onChange={(e) => help(e.target.checked)}
                />{' '}
                I used help
              </label>
              <label>
                Time spent (min)
                <input
                  aria-label="Time spent in minutes"
                  type="number"
                  min="0"
                  max="720"
                  placeholder="Optional"
                  value={time}
                  onChange={(e) => duration(e.target.value)}
                />
              </label>
            </div>
            <label>
              Confidence (optional)
              <select value={confidence} onChange={(e) => rate(e.target.value)}>
                <option value="">Leave blank</option>
                <option value="sure">I’m sure</option>
                <option value="unsure">I’m not sure</option>
                <option value="guess">I guessed</option>
              </select>
            </label>
            <div className="row">
              <button
                className="solid"
                disabled={task.busy || changed || !(draft.trim() || working.combined)}
                onClick={() =>
                  act('submit_attempt', {
                    answer: draft.trim() || working.combined,
                    help: helped ? 'assisted' : 'independent',
                    ...(confidence && { confidence }),
                    minutes: Number(time),
                    timeKind: 'reported',
                  })
                }
              >
                Submit answer <Check size={16} />
              </button>
              <button
                className="textlink"
                disabled={task.busy || changed}
                onClick={() => act('save_checkpoint', { draft, assisted: helped })}
              >
                Save draft
              </button>
              {!w.shownHint && (
                <button
                  className="textlink"
                  disabled={task.busy || changed}
                  onClick={() => act('request_hint', { draft, assisted: helped })}
                >
                  Get a hint
                </button>
              )}
            </div>
            <small>History keeps your first attempt when you save a draft, ask for a hint or submit.</small>
            {data.features?.placement !== false && !changed && !task.busy && (
              <WorkSignal work={w} refresh={refresh} onSaved={set} draft={draft} />
            )}
            {changed && (
              <div className="callout stack">
                <p>A newer version of this question is available. Copy your draft before loading it.</p>
                <button
                  onClick={() => {
                    const n = data.work.find((r) => r.id === w.id)!
                    working.reset()
                    set(n)
                    write(n.answer)
                    help(n.help === 'assisted')
                  }}
                >
                  Load the newer version
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {w.answer && w.answer !== working.combined && (
              <div className="divided">
                <small>Your answer</small>
                <p>{w.answer}</p>
              </div>
            )}
            {w.feedback && (
              <div className="callout">
                <b>{w.correction ? 'Original feedback' : resultLabel(w)}</b>
                <p>{w.feedback}</p>
              </div>
            )}
            {w.next && (
              <div>
                <small>Next step</small>
                <p>{w.next}</p>
              </div>
            )}
            <small>
              {w.marker !== 'pending' || w.status === 'review'
                ? evidenceLabel(w)
                : 'Saved ' + nice[w.kind].toLowerCase()}
              {w.teachingMethod ? ' · ' + methodLabels[w.teachingMethod] : ''}
              {w.details?.languageFocus ? ' · ' + focusLabels[w.details.languageFocus] : ''}
              {w.help === 'assisted' ? ' · Help used' : ''}
              {w.minutes ? ' · ' + minutes(w.minutes) + ' ' + w.timeKind : ''}
            </small>
            {canReflect(w) && (
              <details>
                <summary>Tell my tutor{w.reflection && ' · ' + signalLabels[w.reflection.signal]}</summary>
                <form
                  key={w.version}
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const fields = new FormData(e.currentTarget)
                    const signal = fields.get('signal')
                    if (signal) act('reflect_on_work', { signal, step: fields.get('step') })
                  }}
                >
                  <label>
                    What would help next?
                    <select name="signal" required defaultValue={w.reflection?.signal || ''}>
                      <option value="" disabled>
                        Select one
                      </option>
                      {SIGNALS.map((s) => (
                        <option key={s} value={s}>
                          {signalLabels[s]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Which step? (optional)
                    <input
                      name="step"
                      maxLength={160}
                      defaultValue={w.reflection?.step || ''}
                      placeholder="Choosing the original price"
                    />
                  </label>
                  <small>
                    {w.reflection?.via === 'assistant' && 'Recorded by a connected assistant. '}
                    Your connected tutors can use this feedback to guide practice on this topic for up to 30
                    days. It won’t change your mark.
                  </small>
                  <div className="row">
                    <button className="solid" disabled={task.busy || changed}>
                      Save tutor feedback
                    </button>
                    {w.reflection && (
                      <button
                        type="button"
                        className="textlink"
                        disabled={task.busy || changed}
                        onClick={() => act('reflect_on_work', { signal: null })}
                      >
                        Remove feedback
                      </button>
                    )}
                  </div>
                </form>
              </details>
            )}
            {data.features?.placement !== false && !changed && !task.busy && (
              <WorkSignal work={w} refresh={refresh} onSaved={set} />
            )}
            {w.correction && (
              <p>
                <b>Correction · {w.correct === null ? 'Unsure' : w.correct ? 'Correct' : 'Needs work'}</b>
                <br />
                {w.correction}
              </p>
            )}
            {w.status === 'completed' && ['check', 'graph'].includes(w.kind) && w.answer && (
              <details>
                <summary>Correct this result</summary>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    act('correct_result', {
                      correct: f.get('mark') === 'unsure' ? null : f.get('mark') === 'yes',
                      reason: f.get('reason'),
                    })
                  }}
                >
                  <p>
                    Your correction updates the plan and removes this result from accuracy. Your original
                    answer and feedback stay in History.
                  </p>
                  <label>
                    Your judgement
                    <select name="mark">
                      <option value="unsure">Unsure</option>
                      <option value="no">Needs work</option>
                      <option value="yes">Correct</option>
                    </select>
                  </label>
                  <label>
                    Reason for correction
                    <textarea required maxLength={1200} name="reason" />
                  </label>
                  <button className="solid" disabled={task.busy || changed}>
                    Save correction
                  </button>
                </form>
              </details>
            )}
            {w.status === 'review' && (
              <details>
                <summary>Record my own review</summary>
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    act('propose_assessment', {
                      correct: f.get('correct') === 'yes',
                      feedback: f.get('feedback'),
                      evaluation: w.details?.criteria?.map((criterion, i) => ({
                        criterion,
                        result: f.get('grade' + i),
                        evidence: f.get('evidence' + i),
                      })),
                    })
                  }}
                >
                  {w.details?.criteria?.map((criterion, i) => (
                    <div key={criterion}>
                      <label>
                        {criterion}
                        <select name={'grade' + i}>
                          <option value="met">Demonstrated</option>
                          <option value="revise">Revise</option>
                          <option value="unclear">Unclear</option>
                        </select>
                      </label>
                      <label>
                        Evidence for {criterion}
                        <input name={'evidence' + i} maxLength={500} required />
                      </label>
                    </div>
                  ))}
                  <select aria-label="Mark" name="correct">
                    <option value="yes">Correct</option>
                    <option value="no">Needs work</option>
                  </select>
                  <label>
                    Feedback
                    <textarea name="feedback" maxLength={2400} required />
                  </label>
                  <button className="solid" disabled={task.busy || changed}>
                    Save review
                  </button>
                </form>
              </details>
            )}
            {next.map((item) => (
              <button className="textlink start" key={item.id} onClick={() => view(item)}>
                Follow-up · {item.title} <ArrowRight size={14} />
              </button>
            ))}
            {course && !course.archived && ['check', 'graph'].includes(w.kind) && (
              <button
                className="outline start"
                onClick={() =>
                  open({
                    kind: 'suggestion',
                    item:
                      plan({ ...data, subjectId: course.id, topic: w.topic }).suggestions.find(
                        (s) => s.workId === w.id && !s.commitmentId && s.kind !== 'resume',
                      ) ?? retryPrompt(course, w, data.profile.preferences.minutes),
                  })
                }
              >
                Try a fresh question
              </button>
            )}
            {course && !course.archived && (
              <a
                className="textlink start"
                href={'#progress/' + course.id + '/practice'}
                onClick={() => open(null)}
              >
                <BookOpen size={16} /> See suggested practice <ArrowRight size={14} />
              </a>
            )}
          </>
        )}
        {w.originalTopic && <small>Earlier topic name · {w.originalTopic}</small>}
        {w.source && !w.details?.sourceId && <small>Source · {w.source}</small>}
        {course?.materials
          ?.filter((m) => m.id === w.details?.sourceId)
          .map((m) => (
            <SourceLine source={m} key={m.id} />
          ))}
        {notice && (
          <p role="status" className="notice">
            {notice}
          </p>
        )}
        <ErrorLine message={task.error} />
        <details>
          <summary>Continue in a different AI</summary>
          <Handover key={w.id + '-' + w.version} work={w} course={course?.name || w.topic} />
        </details>
      </div>
    </Modal>
  )
}
