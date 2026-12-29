import { maxPaperMinutes, paperSections } from '../domain/papers'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Flag, Plus } from 'lucide-react'
import type { Workspace } from '../domain/types'
import { paperSchema, starters, type Draft, type Paper, type Summary } from '../domain/papers'
import { retryPrompt } from '../domain/prompts'
import { useStudy } from './study'
import { api, RequestError } from './api'
import './papers.css'
import { PersonalTests, WrittenReview } from './PersonalTests'

type Props = { workspace: Workspace; refresh: () => Promise<void>; paperId?: string; mockId?: string }
const base = '/api/papers'
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Please try again.')
const duration = (p: Summary) =>
  (p.started === null ? p.minutes === 0 : p.deadline === null) ? 'Untimed' : p.minutes + ' min'
const status = (p: Summary) => (p.sealed !== null ? 'Review' : p.started !== null ? 'Resume' : 'Preview')

export function Papers(props: Props) {
  return <Library key={props.workspace.profile.id} {...props} />
}
function Library({ workspace, refresh, paperId, mockId }: Props) {
  const selected = paperId
  const select = (id?: string) => {
    location.hash = id ? 'papers/' + encodeURIComponent(id) : 'papers'
  }
  const [adding, add] = useState(false)
  const [list, setList] = useState<Summary[]>()
  const [paper, show] = useState<Paper>()
  const [error, fail] = useState('')
  const [revision, reload] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    add(false)
  }, [paperId])
  useEffect(() => {
    let live = true
    fail('')
    show(undefined)
    setList(undefined)
    if (selected)
      api<Paper>(base + '/' + encodeURIComponent(selected))
        .then((p) => {
          if (live) show(p)
        })
        .catch((e) => live && fail(errorText(e)))
    else if (!adding)
      api<Summary[]>(base)
        .then((rows) => {
          if (live) setList(rows)
        })
        .catch((e) => live && fail(errorText(e)))
    return () => {
      live = false
    }
    // Update the list when an assistant prepares a paper elsewhere. Never
    // replace a learner's open draft while they are typing.
  }, [selected, adding, revision, selected ? null : workspace.sync?.paperRevision])
  function back() {
    select(undefined)
    add(false)
  }
  function update() {
    void refresh().catch(() => fail('Paper saved. Refresh History to update your overview.'))
  }
  async function start(untimed: boolean) {
    setBusy(true)
    fail('')
    try {
      show(await api<Paper>(base + '/' + selected + '/start', { untimed }))
      update()
    } catch (e) {
      fail(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  const subject = (id: string) => workspace.subjects.find((s) => s.id === id)?.name
  const active = paper && paper.started !== null && paper.sealed === null
  return (
    <section className="gm-papers" aria-label="Papers">
      {!active && (selected || adding) && (
        <button disabled={busy} onClick={back}>
          <ArrowLeft size={16} /> All papers
        </button>
      )}
      {error && (
        <p role="alert">
          {error} <button onClick={() => reload((n) => n + 1)}>Reload</button>
        </p>
      )}
      {adding ? (
        <Create
          workspace={workspace}
          open={(id) => {
            select(id)
            add(false)
          }}
          busy={busy}
          setBusy={setBusy}
        />
      ) : selected ? (
        paper?.id === selected && (
          <>
            <p>
              {subject(paper.subjectId)} · {duration(paper)} ·{' '}
              {paper.notesAllowed ? 'Notes allowed' : 'Closed book'}
            </p>
            <h2>{paper.title}</h2>
            <p>
              {paper.purpose || paper.source === 'grademy original'
                ? ''
                : paper.paperKind === 'provided'
                  ? 'Supplied paper · '
                  : paper.paperKind === 'extract'
                    ? 'Extract · '
                    : 'Original practice · '}
              {paper.source === 'grademy original' ? 'Grademy original' : paper.source} · {paper.count}{' '}
              {paper.count === 1 ? 'question' : 'questions'} · {paper.marks}{' '}
              {paper.marks === 1 ? 'mark' : 'marks'}
            </p>
            {paper.conditions && <p>Agreed conditions · {paper.conditions}</p>}
            {paper.markingMaterial && (
              <p>Marking material · {paper.markingMaterial}. Source identified by the learner.</p>
            )}
            {paper.started === null ? (
              <>
                <h3>Topics</h3>
                <p>{paper.topics.join(' · ')}</p>
                {paperSections(paper).map((s) => (
                  <p key={s.title}>
                    {s.title} · Q{s.start + 1}–{s.end} · {s.marks} marks
                    {s.minutes ? ' · ' + s.minutes + ' min' : ''}
                  </p>
                ))}
                <p>
                  Once you start, you can’t change the conditions. If you choose a timed attempt, the clock
                  keeps running when you leave and only saved answers count when time runs out.
                </p>
                <div className="gp-line">
                  {paper.minutes > 0 && (
                    <button className="gp-action" disabled={busy} onClick={() => start(false)}>
                      Start timer
                    </button>
                  )}
                  {paper.purpose !== 'mock' && (
                    <button disabled={busy} onClick={() => start(true)}>
                      Start untimed
                    </button>
                  )}
                </div>
              </>
            ) : paper.sealed !== null ? (
              <Review
                paper={paper}
                updated={async () => {
                  show(await api<Paper>(base + '/' + paper.id))
                  update()
                }}
              />
            ) : (
              <Runner key={paper.id} initial={paper} back={back} update={update} />
            )}
          </>
        )
      ) : (
        <>
          <div className="gp-line">
            <h2>Papers</h2>
            <button className="gp-action" onClick={() => add(true)}>
              <Plus size={17} />
              New paper
            </button>
          </div>
          <PersonalTests
            key={mockId ?? 'all'}
            workspace={workspace}
            open={select}
            refresh={refresh}
            mockId={mockId}
          />
          {list?.length === 0 && (
            <p>
              You can create your first paper here or ask your connected tutor to write one from your
              syllabus.
            </p>
          )}
          {list?.map((p) => (
            <button className="gp-row" key={p.id} onClick={() => select(p.id)}>
              <span>
                <strong>{p.title}</strong>
                <small>
                  {subject(p.subjectId)} · {duration(p)} · {new Date(p.created).toLocaleDateString()}
                </small>
              </span>
              {status(p)}
            </button>
          ))}
        </>
      )}
      {!adding && !error && (selected ? !paper : !list) && <p role="status">Loading papers…</p>}
    </section>
  )
}

function Create({
  workspace,
  open,
  busy,
  setBusy,
}: {
  workspace: Workspace
  open: (id: string) => void
  busy: boolean
  setBusy: (v: boolean) => void
}) {
  const subjects = workspace.subjects.filter((s) => !s.archived)
  const [subjectId, choose] = useState(subjects[0]?.id)
  const [minutes, time] = useState('15')
  const [notesAllowed, allow] = useState(false)
  const [starter, pick] = useState('')
  const [raw, paste] = useState('')
  const [message, say] = useState('')
  const last = useRef({ content: '', operationId: '' })
  if (!subjects.length) return <p>Add a subject in Subjects before preparing a paper.</p>
  const prompt = `Create an original ${+minutes ? minutes + ' minute' : 'untimed'} ${notesAllowed ? 'open' : 'closed'} book paper for ${subjects.find((s) => s.id === subjectId)?.name}. Ask for scope if needed. Return only plain JSON with title, source (label as AI-generated), questions (array of 1–90). Set paperKind to original. For more than 30 questions include sections, each with a distinct title, count (1–30), marks and minutes. Cover all questions in order. Check marks and total time. Each item must have topic, prompt, marks (integer 1–30), explanation (worked solution or review criteria), kind ("choice", "number" or "written"). For choice add choices (2–6 distinct strings) and key (exact correct choice text). For number add key (exact decimal string, units specified in prompt). For written add no extra fields. Check keys and avoid duplicate questions. Keep all prompts self-contained, no markup or extra fields.`
  async function create() {
    setBusy(true)
    say('')
    try {
      const options = { subjectId, minutes: Number(minutes), notesAllowed }
      const content = JSON.stringify({ options, starter, raw })
      if (content !== last.current.content) last.current = { content, operationId: crypto.randomUUID() }
      const params = { ...options, operationId: last.current.operationId }
      let data: unknown = { ...params, starter }
      if (!starter) {
        const input = JSON.parse(
          raw
            .trim()
            .replace(/^\x60{3}(?:json)?/i, '')
            .replace(/\x60{3}$/, ''),
        )
        const parsed = paperSchema.safeParse({ ...input, ...params })
        if (!parsed.success) {
          const issue = parsed.error.issues[0]
          say('Check ' + (issue.path.join('.') || 'the paper') + ' — ' + issue.message)
          return
        }
        data = parsed.data
      }
      open((await api<Summary>(base, data)).id)
    } catch (e) {
      say(e instanceof SyntaxError ? 'Paste the full JSON object, including both braces.' : errorText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void create()
      }}
    >
      <h2>Prepare a paper</h2>
      <label>
        Subject
        <select value={subjectId} onChange={(e) => choose(e.target.value)}>
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Minutes (0 for untimed)
        <input
          type="number"
          min="0"
          max={maxPaperMinutes}
          required
          value={minutes}
          onChange={(e) => time(e.target.value)}
        />
      </label>
      <label>
        <input type="checkbox" checked={notesAllowed} onChange={(e) => allow(e.target.checked)} /> Allow notes
      </label>
      <label>
        Question set
        <select value={starter} onChange={(e) => pick(e.target.value)}>
          <option value="">Import your own or your AI’s paper</option>
          {Object.entries(starters).map(([key, title]) => (
            <option value={key} key={key}>
              {title}
            </option>
          ))}
        </select>
      </label>
      {!starter && (
        <>
          <button
            type="button"
            onClick={() =>
              (navigator.clipboard?.writeText(prompt) ?? Promise.reject())
                .then(() => say('Paste the copied prompt into your tutor chat.'))
                .catch(() => say('Select and copy the prompt below.'))
            }
          >
            Copy prompt for my AI
          </button>
          <details>
            <summary>Prompt and format</summary>
            <p>{prompt}</p>
          </details>
          <label>
            Paste paper JSON
            <textarea rows={5} required value={raw} onChange={(e) => paste(e.target.value)} />
          </label>
          <p>Imported keys can be wrong and may be visible in the original chat.</p>
        </>
      )}
      <p role="status">{message}</p>
      <button className="gp-action" disabled={busy}>
        Save and preview
      </button>
    </form>
  )
}

function Runner({ initial, back, update }: { initial: Paper; back: () => void; update: () => void }) {
  const [saved, setSaved] = useState(initial)
  const [draft, set] = useState<Draft>({
    current: initial.current,
    answers: initial.answers,
    flags: initial.flags,
  })
  const [busy, lock] = useState(false)
  const [submitting, submit] = useState(false)
  const [error, fail] = useState('')
  const dirtySince = useRef(0)
  const [checkedExpiry, checkExpiry] = useState(false)
  const [offset, sync] = useState(() => initial.now - Date.now())
  const [clock, tick] = useState(Date.now)
  const path = base + '/' + saved.id
  const remaining =
    saved.deadline === null ? null : Math.max(0, Math.ceil((saved.deadline - clock - offset) / 1000))
  const expired = remaining === 0
  const dirty =
    draft.current !== saved.current ||
    draft.answers.some((a, i) => a !== saved.answers[i] || draft.flags[i] !== saved.flags[i])
  const closed = saved.sealed !== null
  useEffect(() => {
    if (closed || saved.deadline === null) return
    const timer = setInterval(() => tick(Date.now()), 500)
    return () => clearInterval(timer)
  }, [closed, saved.deadline])
  useEffect(() => {
    if (closed || !dirty) return
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [closed, dirty])
  async function save(action: 'draft' | 'submit' | 'reload', discard = false) {
    if (action === 'reload') checkExpiry(true)
    lock(true)
    fail('')
    submit(action === 'submit' || discard)
    try {
      const next =
        action === 'reload'
          ? await api<Paper>(path)
          : await api<Paper>(path + '/' + action, { ...draft, version: saved.version })
      if (discard) set({ answers: next.answers, flags: next.flags, current: next.current })
      if (next.sealed === null) checkExpiry(false)
      setSaved(next)
      sync(next.now - Date.now())
      tick(Date.now())
      if (next.sealed !== null) update()
    } catch (e) {
      fail(
        e instanceof RequestError
          ? e.message
          : 'Your connection dropped before we could confirm the save. Try again here to keep your changes.',
      )
    } finally {
      lock(false)
      submit(false)
    }
  }
  useEffect(() => {
    if (!dirty || busy) dirtySince.current = 0
    if (closed || busy || (expired ? checkedExpiry : !!error || !dirty)) return
    // Bound the debounce so continuous writing still reaches the server.
    dirtySince.current ||= Date.now()
    const delay = Math.min(450, 1800 - (Date.now() - dirtySince.current))
    const timer = setTimeout(() => void save(expired ? 'reload' : 'draft'), expired ? 0 : delay)
    return () => clearTimeout(timer)
  }, [closed, busy, error, dirty, expired, draft, saved, checkedExpiry])
  const i = draft.current
  const q = saved.questions[i]
  const sections = paperSections(saved)
  const activeSection = sections.find((s) => s.start <= i && s.end > i)
  const answer = (value: string) =>
    set({ ...draft, answers: draft.answers.map((a, n) => (i === n ? value : a)) })
  const blank = draft.answers.filter((a) => !a.trim()).length
  const recovery = (
    <label>
      Local copy · copy any unsaved answers before leaving
      <textarea readOnly rows={5} value={draft.answers.map((a, n) => n + 1 + '. ' + a).join('\n')} />
    </label>
  )
  if (closed)
    return (
      <>
        <button onClick={back}>All papers</button>
        {dirty && (
          <>
            <p role="alert">
              The paper closed before all changes were saved. Check the submitted answers in the review.
            </p>
            {recovery}
          </>
        )}
        <Review
          paper={saved}
          updated={async () => {
            setSaved(await api<Paper>(path))
            update()
          }}
        />
      </>
    )
  return (
    <>
      <div className="gp-line">
        <button disabled={dirty || busy} onClick={back}>
          <ArrowLeft size={16} /> Papers
        </button>
        {remaining !== null && (
          <strong role="timer">
            {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} left
          </strong>
        )}
        <span role="status">
          {expired ? 'Time up' : error ? 'Save unconfirmed' : busy ? 'Saving…' : dirty ? 'Unsaved' : 'Saved'}
        </span>
      </div>
      {error && (
        <>
          <p role="alert">{error}</p>
          {recovery}
          <button onClick={() => void save(expired ? 'reload' : 'draft')}>Retry save</button>
          <button
            onClick={() => {
              if (confirm('Discard local changes and load the server copy?')) void save('reload', true)
            }}
          >
            Reload saved copy
          </button>
        </>
      )}
      <fieldset disabled={expired || submitting}>
        {activeSection && (
          <label>
            Section
            <select
              aria-label="Paper section"
              value={activeSection.start}
              onChange={(e) => set({ ...draft, current: Number(e.target.value) })}
            >
              {sections.map((s) => (
                <option value={s.start} key={s.title}>
                  {s.title} · {s.marks} marks{s.minutes ? ' · ' + s.minutes + ' min' : ''}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="gp-nav">
          {saved.questions.map(
            (_, n) =>
              (!activeSection || (n >= activeSection.start && n < activeSection.end)) && (
                <button
                  key={n}
                  aria-current={i === n ? 'step' : undefined}
                  aria-label={
                    'Question ' +
                    (n + 1) +
                    (draft.flags[n] ? ', flagged' : '') +
                    (draft.answers[n].trim() ? ', answered' : ', blank')
                  }
                  onClick={() => set({ ...draft, current: n })}
                >
                  {n + 1}
                  {draft.flags[n] ? ' ⚑' : draft.answers[n].trim() ? ' ✓' : ''}
                </button>
              ),
          )}
        </div>
        <div className="gp-line">
          <strong>
            Question {i + 1} · {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
          </strong>
          <button
            aria-pressed={draft.flags[i]}
            onClick={() => set({ ...draft, flags: draft.flags.map((v, n) => (n === i ? !v : v)) })}
          >
            <Flag size={16} />
            {draft.flags[i] ? 'Flagged' : 'Flag'}
          </button>
        </div>
        <h3 id="gp-question" aria-live="polite">
          {q.prompt}
        </h3>
        {q.choices ? (
          <div role="radiogroup" aria-labelledby="gp-question">
            {q.choices.map((c) => (
              <label key={c}>
                <input
                  type="radio"
                  name="paper-choice"
                  checked={draft.answers[i] === c}
                  onChange={() => answer(c)}
                />{' '}
                {c}
              </label>
            ))}
            <button onClick={() => answer('')}>Clear answer</button>
          </div>
        ) : q.kind === 'number' ? (
          <label>
            Number only (decimals or fractions)
            <input value={draft.answers[i]} maxLength={100} onChange={(e) => answer(e.target.value)} />
          </label>
        ) : (
          <label>
            Your answer
            <textarea
              rows={7}
              maxLength={4000}
              value={draft.answers[i]}
              onChange={(e) => answer(e.target.value)}
            />
          </label>
        )}
        <div className="gp-line">
          <button disabled={!i} onClick={() => set({ ...draft, current: i - 1 })}>
            Previous
          </button>
          {i + 1 < saved.count && (
            <button className="gp-action" onClick={() => set({ ...draft, current: i + 1 })}>
              Next question
            </button>
          )}
        </div>
        <div className="gp-line">
          <span>
            {blank} unanswered · {draft.flags.filter(Boolean).length} flagged
          </span>
          <button
            disabled={busy || !!error}
            onClick={() => {
              if (
                confirm('Submit this paper with ' + blank + ' unanswered? You cannot edit after submission.')
              )
                void save('submit')
            }}
          >
            Submit paper
          </button>
        </div>
      </fieldset>
    </>
  )
}

function Review({ paper: p, updated }: { paper: Paper; updated: () => Promise<void> }) {
  const { data, open } = useStudy()
  const subject = data.subjects.find((s) => s.id === p.subjectId && !s.archived)
  const missed = p.questions.findIndex((q) => q.result?.correct === false || q.review?.result === 'revise')
  function practise(i: number) {
    const q = p.questions[i]
    if (!subject || !q.result) return
    open({
      kind: 'suggestion',
      item: retryPrompt(
        subject,
        {
          id: p.id + '-' + i,
          topic: q.topic,
          paperId: p.id,
          correct: q.review?.result === 'revise' ? false : q.result.correct,
        },
        data.profile.preferences.minutes,
      ),
    })
  }
  const trusted = p.keyOrigin === 'built-in'
  const total = (filter: (v: boolean | null) => boolean) =>
    p.questions.reduce((n, q) => n + (filter(q.result!.correct) ? q.marks : 0), 0)
  const written = total((v) => v === null)
  const pending = p.questions
    .filter((q) => q.result!.correct === null && !q.review)
    .reduce((n, q) => n + q.marks, 0)
  return (
    <>
      <h3>
        {p.deadline === p.sealed ? 'Time expired' : 'Submitted'} · {new Date(p.sealed!).toLocaleString()}
      </h3>
      {subject && missed >= 0 && (
        <button className="textlink start" onClick={() => practise(missed)}>
          Try a fresh question on {p.questions[missed].topic}
        </button>
      )}
      {written < p.marks && (
        <p>
          {total((v) => v === true)} / {p.marks - written} marks checked against the supplied key
          {trusted ? ' · Built-in paper' : ' · Provisional. Confirm the key with your tutor.'}
        </p>
      )}
      {pending > 0 && (
        <p>
          Awaiting review · {pending} marks. Check a written response here or ask your tutor to review it.
        </p>
      )}
      {p.questions.map((q, i) => {
        const r = q.result!
        return (
          <article key={i}>
            <strong>
              {p.sections && paperSections(p).find((s) => s.start === i)?.title} {i + 1}. {q.topic} ·{' '}
              {r.correct === null
                ? q.review
                  ? 'Reviewed · provisional'
                  : 'Awaiting review'
                : trusted
                  ? r.correct
                    ? 'Correct'
                    : 'Incorrect'
                  : r.correct
                    ? 'Matches supplied key'
                    : 'Check this answer'}{' '}
              · {q.marks} {q.marks === 1 ? 'mark' : 'marks'}
            </strong>
            <h3>{q.prompt}</h3>
            {q.choices && <p>{q.choices.join(' · ')}</p>}
            <p>Your answer · {p.answers[i].trim() ? p.answers[i] : 'Unanswered'}</p>
            <p>{r.solution ? 'Key · ' + r.solution : 'Review criteria'}</p>
            <p>{r.explanation}</p>
            {q.criterion && <p>Criterion · {q.criterion}</p>}
            {r.correct === null && <WrittenReview paper={p} index={i} updated={updated} />}
            {subject && (
              <button type="button" className="textlink" onClick={() => practise(i)}>
                {q.review?.result === 'revise'
                  ? 'Practise this step'
                  : r.correct === false
                    ? 'Practise this mistake'
                    : 'Practise this topic'}
              </button>
            )}
          </article>
        )
      })}
    </>
  )
}
