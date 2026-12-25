import { useState, useRef } from 'react'
import type { Paper, PaperReview, TestRequest, Summary } from '../domain/papers'
import type { PersonalPlan } from '../domain/personal-paper'
import type { Workspace } from '../domain/types'
import { api } from './api'
import { maxPaperMinutes } from '../domain/papers'
import { Copy, useTask } from './ui'

type Props = {
  workspace: Workspace
  open: (id: string) => void
  refresh: () => Promise<void>
  mockId?: string
}
export function PersonalTests({ workspace, open, refresh, mockId }: Props) {
  const courses = workspace.subjects.filter((s) => !s.archived)
  const selected = mockId
    ? workspace.academic?.assessments.find(
        (a) => a.id === mockId && a.status !== 'done' && courses.some((c) => c.id === a.subjectId),
      )
    : undefined
  const [subjectId, subject] = useState(selected?.subjectId ?? courses[0]?.id ?? '')
  const [purpose, choose] = useState<TestRequest['purpose']>(selected ? 'mock' : 'diagnostic')
  const [assessmentId, select] = useState(selected?.id ?? '')
  const [count, questions] = useState('')
  const [marks, score] = useState('')
  const [time, duration] = useState('')
  const [format, kind] = useState<NonNullable<TestRequest['formats']>[number] | ''>('')
  const [materials, allow] = useState('')
  const [outline, show] = useState<PersonalPlan>()
  const [input, setInput] = useState('')
  const attempt = useRef({ signature: '', id: '' })
  const { busy, run, error, say } = useTask()
  const available =
    workspace.academic?.assessments.filter((a) => a.subjectId === subjectId && a.status !== 'done') ?? []
  const item = available.find((a) => a.id === assessmentId)
  const mock = purpose === 'mock'
  if (!courses.length || workspace.work.some((w) => w.status === 'open' && w.paperDeadline)) return null
  function preview() {
    return run(async () => {
      show(undefined)
      const plan = await api<PersonalPlan>('/api/paper-plan', {
        subjectId,
        purpose,
        assessmentId: item?.id,
        count: count ? Number(count) : undefined,
        marks: marks ? Number(marks) : undefined,
        minutes: mock && item?.mockMinutes ? item.mockMinutes : time ? Number(time) : undefined,
        notesAllowed: materials ? materials === 'yes' : undefined,
        formats: format ? [format] : undefined,
      })
      show(plan)
    })
  }
  async function prepare(plan: PersonalPlan, custom: boolean) {
    await run(async () => {
      const raw = custom ? input.trim() : ''
      const signature = plan.personal.fingerprint + '#' + raw
      if (signature !== attempt.current.signature) attempt.current = { signature, id: crypto.randomUUID() }
      const request = { operationId: attempt.current.id, subjectId, personal: plan.personal }
      let questions
      if (custom) {
        try {
          const parsed = JSON.parse(raw)
          questions = Array.isArray(parsed) ? parsed : parsed?.questions
        } catch {
          /* Handle malformed text below */
        }
        if (!Array.isArray(questions))
          throw new Error(
            'Paste the questions as JSON. Include the topic, criterion, marks and explanation for each item.',
          )
      }
      const paper = custom
        ? await api<Summary>('/api/papers', {
            ...request,
            title: plan.title,
            source: plan.source,
            sourceId: plan.sourceId,
            paperKind: plan.paperKind,
            minutes: plan.minutes,
            notesAllowed: plan.notesAllowed,
            questions,
          })
        : await api<Summary>('/api/paper-practice', request)
      open(paper.id)
      await refresh()
    })
  }
  return (
    <details className="gp-personal" open={mockId ? true : undefined}>
      <summary>Personalised test</summary>
      {mockId && !selected && (
        <p role="status">
          That assessment is no longer available. Choose a current assessment or try a short check.
        </p>
      )}
      <form
        onChange={() => {
          show(undefined)
          say('')
        }}
        onSubmit={(e) => {
          e.preventDefault()
          void preview()
        }}
      >
        <fieldset disabled={busy}>
          <div className="gp-fields">
            <label>
              Course
              <select
                value={subjectId}
                onChange={(e) => {
                  subject(e.target.value)
                  select('')
                }}
              >
                {courses.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              What to check
              <select
                value={purpose}
                onChange={(e) => {
                  choose(e.target.value as TestRequest['purpose'])
                  duration('')
                  allow('')
                }}
              >
                <option value="diagnostic">Find gaps</option>
                <option value="repair">Practise a missed step</option>
                {workspace.features?.academic !== false && (
                  <option value="mock">Rehearse an assessment</option>
                )}
              </select>
            </label>
          </div>
          {(available.length > 0 || mock) && (
            <label>
              Assessment
              <select required={mock} value={item?.id ?? ''} onChange={(e) => select(e.target.value)}>
                <option value="">{mock ? 'Choose an assessment' : 'Whole course'}</option>
                {available.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {mock && !available.length && (
            <p>
              In <a href="#progress">Progress</a>, add the assessment, topics and conditions first.
            </p>
          )}
          {mock && item?.allowed && <p>{item.allowed}</p>}
          <div className="gp-fields">
            <label>
              Minutes
              <input
                type="number"
                min={mock ? 1 : 0}
                max={maxPaperMinutes}
                required={mock && !item?.mockMinutes}
                placeholder={purpose === 'repair' ? '5' : mock ? 'Required' : '10'}
                readOnly={mock && !!item?.mockMinutes}
                value={mock && item?.mockMinutes ? item.mockMinutes : time}
                onChange={(e) => duration(e.target.value)}
              />
            </label>
            <label>
              Questions
              <input
                type="number"
                min="1"
                max="30"
                value={count}
                placeholder="Auto"
                onChange={(e) => questions(e.target.value)}
              />
            </label>
            <label>
              Total marks
              <input
                type="number"
                min="1"
                max="900"
                placeholder="Auto"
                value={marks}
                onChange={(e) => score(e.target.value)}
              />
            </label>
          </div>
          <div className="gp-fields">
            <label>
              Question format
              <select value={format} onChange={(e) => kind(e.target.value as typeof format)}>
                <option value="">Tutor’s choice</option>
                <option value="written">Written</option>
                <option value="number">Numeric</option>
                <option value="choice">Multiple choice</option>
              </select>
            </label>
            <label>
              Notes
              <select value={materials} onChange={(e) => allow(e.target.value)}>
                <option value="">{mock ? 'Use agreed conditions' : 'Closed book'}</option>
                <option value="no">No notes</option>
                <option value="yes">Notes allowed</option>
              </select>
            </label>
          </div>
          <button className="gp-action" type="submit">
            Preview test plan
          </button>
        </fieldset>
      </form>
      {outline && (
        <div aria-live="polite">
          <h3>{outline.title}</h3>
          <p>
            {outline.basis} · {outline.minutes ? outline.minutes + ' min' : 'Untimed'} · {outline.marks} marks
            · {outline.notesAllowed ? 'Notes allowed' : 'Closed book'}
          </p>
          {outline.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <ol>
            {outline.items.map((slot, i) => (
              <li key={i}>
                {slot.topic} · {slot.marks} marks
                <small>
                  {slot.criterion !== slot.topic ? slot.criterion + ' · ' : ''}
                  {slot.reason}
                </small>
              </li>
            ))}
          </ol>
          <p>
            Ask your tutor to write new questions from this plan.
            {outline.canWriteLocally
              ? ' You can also prepare written practice here and review each response yourself.'
              : ''}
          </p>
          <div className="gp-line">
            <Copy value={outline.prompt} label="Copy test prompt" variant="textlink" />
            {outline.canWriteLocally && (
              <button
                type="button"
                className="gp-action"
                disabled={busy}
                onClick={() => void prepare(outline, false)}
              >
                Prepare written practice
              </button>
            )}
          </div>
          <details>
            <summary>Use questions from another tutor</summary>
            <label>
              Paste the questions as JSON
              <textarea rows={4} value={input} onChange={(e) => setInput(e.target.value)} />
            </label>
            <p>
              The person preparing the paper can see the key. For a blind attempt ask your connected tutor to
              prepare the paper directly.
            </p>
            <button
              className="gp-action"
              disabled={busy || !input.trim()}
              onClick={() => void prepare(outline, true)}
            >
              Check and prepare
            </button>
          </details>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </details>
  )
}

export function WrittenReview({
  paper,
  index,
  updated,
}: {
  paper: Paper
  index: number
  updated: () => Promise<void>
}) {
  const q = paper.questions[index]
  const [criterion, edit] = useState(q.criterion ?? '')
  const [result, set] = useState<PaperReview['result']>('unclear')
  const [evidence, explain] = useState('')
  const [next, step] = useState('')
  const retry = useRef({ body: '', id: '' })
  const { run, error, busy } = useTask()
  if (q.review)
    return (
      <div>
        <p>
          {q.review.author === 'self' ? 'Self-review' : 'AI review'} ·{' '}
          {q.review.result === 'met' ? 'Criterion met' : q.review.result === 'revise' ? 'Revise' : 'Unclear'}{' '}
          · Provisional
        </p>
        <p>
          {!q.criterion && q.review.criterion + ' · '}
          {q.review.evidence}
        </p>
        {q.review.next && <p>Next · {q.review.next}</p>}
      </div>
    )
  if (!paper.answers[index]?.trim()) return null
  return (
    <details>
      <summary>Review my response</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            const change = {
              id: paper.id + '-' + index,
              version: paper.version,
              criterion,
              result,
              evidence,
              next: next.trim() || undefined,
            }
            const body = JSON.stringify(change)
            if (retry.current.body !== body) retry.current = { body, id: crypto.randomUUID() }
            await api('/api/paper-review', { ...change, operationId: retry.current.id })
            await updated()
          })
        }}
      >
        {!q.criterion && (
          <label>
            Which criterion are you checking?
            <input required maxLength={260} value={criterion} onChange={(e) => edit(e.target.value)} />
          </label>
        )}
        <label>
          My assessment
          <select value={result} onChange={(e) => set(e.target.value as PaperReview['result'])}>
            <option value="unclear">Unsure</option>
            <option value="revise">Needs revision</option>
            <option value="met">Meets this criterion</option>
          </select>
        </label>
        <label>
          Evidence from my answer
          <textarea
            required
            rows={2}
            maxLength={800}
            value={evidence}
            onChange={(e) => explain(e.target.value)}
          />
        </label>
        <label>
          What to try next (optional)
          <input maxLength={300} value={next} onChange={(e) => step(e.target.value)} />
        </label>
        <button type="submit" className="gp-action" disabled={busy}>
          Save self-review
        </button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  )
}
