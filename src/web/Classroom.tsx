import { useState } from 'react'
import type { ClassroomGoal, ClassReview, Submission } from '../domain/sharing'
import type { Workspace } from '../domain/types'

export function ClassSummary({ summary }: { summary: ClassReview }) {
  const { members, reviewed, submitted, awaiting, missing, criteria } = summary
  return (
    <div className="sh-week sh-review">
      <dl>
        <div>
          <dt>Submitted</dt>
          <dd>
            {submitted} / {members}
          </dd>
        </div>
        <div>
          <dt>Reviewed</dt>
          <dd>{reviewed}</dd>
        </div>
        <div>
          <dt>Awaiting review</dt>
          <dd>{awaiting}</dd>
        </div>
        <div>
          <dt>Missing</dt>
          <dd>{missing}</dd>
        </div>
      </dl>
      <small>
        This shows each learner’s latest attempt. A missing submission means they haven’t handed in any work
        yet.
      </small>
      {criteria.map((row) => (
        <div className="sh-criterion" key={row.criterion}>
          <strong>{row.criterion}</strong>
          <p>
            {row.revise} of {reviewed} reviewed submissions flagged for revision
          </p>
          <small>
            {row.met} demonstrated · {row.unclear} need more evidence ·{' '}
            {reviewed - row.met - row.revise - row.unclear} reviewed without this criterion
          </small>
        </div>
      ))}
      {criteria[0]?.revise > 1 && (
        <details>
          <summary>Plan a short reteach</summary>
          <p>
            Show two anonymous examples that differ on “{criteria[0].criterion}”. Ask the class to spot the
            difference. Then give each learner a fresh example to try alone.
          </p>
          <small>Use invented examples so no learner’s answer is shared with the class.</small>
        </details>
      )}
    </div>
  )
}

type Props = {
  workspace: Workspace
  source: Submission
  goal?: ClassroomGoal
  act: (action: Record<string, unknown>) => Promise<void>
}

export function ReturnToLesson({ workspace, source, goal, act }: Props) {
  const courses = workspace.subjects.filter((s) => !s.archived)
  const [selected, choose] = useState('')
  const subject = courses.find((s) => s.id === selected) ?? (courses.length === 1 ? courses[0] : undefined)
  const [step, setStep] = useState('')
  const [operation, setOperation] = useState<{ key: string; id: string }>()
  function save(input: Record<string, unknown>) {
    const key = JSON.stringify(input)
    const id = operation?.key === key ? operation.id : crypto.randomUUID()
    setOperation({ key, id })
    void act({ ...input, operationId: id, confirm: true })
  }
  if (goal)
    return (
      <div className="sh-goal">
        <strong>
          Private practice · {courses.find((s) => s.id === goal.subjectId)?.name} · {goal.topic}
        </strong>
        <p>{goal.step}</p>
        <small>
          Based on attempt {goal.revision}. It stays separate from your original lesson and grade.
        </small>
        <div className="row">
          <a className="textlink" href={'#subjects/' + goal.subjectId}>
            Open my lesson →
          </a>
          <button type="button" onClick={() => save({ action: 'remove_return', id: goal.id })}>
            Clear practice goal
          </button>
        </div>
      </div>
    )
  if (workspace.work.some((w) => w.status === 'open' && w.paperDeadline))
    return <small>Finish your timed paper before planning practice.</small>
  return (
    <details className="sh-goal">
      <summary>Practise this privately</summary>
      {!courses.length ? (
        <a href="#subjects" className="textlink">
          Add a subject to choose a practice goal →
        </a>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!subject) return
            const topic = new FormData(e.currentTarget).get('topic')
            save({
              action: 'use_return',
              submission: source.id,
              subjectId: subject.id,
              subjectVersion: subject.version,
              topic,
              step: step.trim(),
            })
          }}
        >
          <label>
            Practice subject
            <select required value={subject?.id ?? ''} onChange={(e) => choose(e.target.value)}>
              <option value="">Choose a subject</option>
              {courses.map((s) => (
                <option value={s.id} key={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {subject && (
            <label key={subject.id}>
              Practice topic
              <select
                name="topic"
                required
                defaultValue={subject.topics.length > 1 ? '' : (subject.topics[0] ?? subject.name)}
              >
                {subject.topics.length > 1 && <option value="">Choose a topic</option>}
                {(subject.topics.length ? subject.topics : [subject.name]).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
          )}
          <label className="sh-goal-step">
            Next step in your own words
            <input
              maxLength={240}
              required
              value={step}
              onChange={(e) => setStep(e.target.value)}
              placeholder="e.g. Link each quote to my claim"
            />
          </label>
          <small>
            Keep names and personal details out of this step, as your connected tutors can read it and the
            topic. Your answer and your teacher’s comments stay here.
          </small>
          <small>
            Your newest goal comes first in your saved lesson, without changing your grade or submitting a
            revision. You can clear the goal when you finish, and leaving the class removes its goals.
          </small>
          <button type="submit" disabled={!subject || !step.trim()}>
            Use in my next lesson
          </button>
        </form>
      )}
    </details>
  )
}
