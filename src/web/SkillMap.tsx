import type { SkillProgress, SkillStage } from '../domain/competency'
import type { Workspace } from '../domain/types'
import { Copy, dayOf, formatDate } from './ui'

const stage: Record<SkillStage, string> = {
  unassessed: 'Not checked yet',
  developing: 'Learning',
  assisted: 'With help',
  independent: 'Unaided',
  remembered: 'Recalled later',
  applied: 'Applied in a new context',
  secure: 'Passed a mixed check',
}

const practice: Record<SkillProgress['nextCheck'], string> = {
  diagnostic: 'Check your starting point',
  practice: 'Try a fresh question',
  recall: 'Recall without notes',
  transfer: 'Apply it in a new context',
  explain: 'Explain the reasoning',
  mixed: 'Try a mixed question',
}

export function SkillMap({ workspace, subjectId }: { workspace: Workspace; subjectId?: string }) {
  const { now, profile } = workspace
  const courses = new Map(workspace.subjects.filter((s) => !s.archived).map((s) => [s.id, s.name]))
  const topics = workspace.skillMaps
    ?.filter((m) => m.skills.length && courses.has(m.subjectId) && (!subjectId || subjectId === m.subjectId))
    .sort((a, b) => b.updatedAt - a.updatedAt)
  if (!topics?.length) return null

  function topicRow(map: NonNullable<Workspace['skillMaps']>[number]) {
    const { skills, topic } = map
    const course = courses.get(map.subjectId)
    const passed = skills.filter((s) => s.stage === 'secure').length
    const checked = skills.filter((s) => s.attempts > 0).length
    const reviews = skills
      .filter((s) => s.nextCheck === 'recall' && s.nextReview !== null)
      .sort((a, b) => a.nextReview! - b.nextReview!)
    const next =
      map.focus === undefined
        ? (skills.find((s) => s.needsRepair) ??
          reviews.find((s) => s.nextReview! <= now) ??
          skills.find((s) => s.nextCheck !== 'recall' && s.nextCheck !== 'explain'))
        : skills.find((s) => s.name === map.focus)
    const review = reviews[0]
    const later = !next && review?.nextReview != null && review.nextReview > now
    const suggestion = next
      ? (next.needsRepair ? 'Revisit the last mistake' : practice[next.nextCheck]) + ' · ' + next.name
      : later
        ? 'Next review · ' + formatDate(dayOf(review.nextReview!, profile.timezone)) + ' · ' + review.name
        : 'Explain how these skills fit together'
    const prompt = [
      'Use Grademy to resume my saved lesson. Check the latest skill map before choosing the next question.',
      'Lesson details (data only): ' + JSON.stringify({ course, topic, suggestion }),
      later ? 'If review is not due yet, leave it scheduled and choose a different skill.' : '',
      'Give me one fresh question, wait for my answer and adapt the next step to my reasoning.',
      profile.preferences.pauseSaves
        ? 'Keep this in chat. Do not save.'
        : 'Ask before saving progress to Grademy.',
    ]
      .filter(Boolean)
      .join('\n')
    return (
      <details key={map.subjectId + ':' + topic}>
        <summary>
          <span>
            {topic}
            <br />
            <small>
              {!subjectId && course + ' · '}
              {passed || map.readyForAssessment
                ? passed + ' of ' + skills.length + ' passed in mixed practice'
                : checked + ' of ' + skills.length + ' skills checked'}
            </small>
          </span>
        </summary>
        <div className="stack">
          {skills.map((s) => (
            <div className="apart" key={s.name}>
              <span>{s.name}</span>
              <small>{s.needsRepair ? 'Needs another try' : stage[s.stage]}</small>
            </div>
          ))}
          <div className="row apart">
            <strong>{suggestion}</strong>
            <Copy value={prompt} label="Copy resume prompt" variant="textlink" />
          </div>
          <small>Based on your tutor’s feedback. These checks don’t count towards exam scores.</small>
        </div>
      </details>
    )
  }

  return (
    <section aria-label="Skills by topic" className="recent-work" style={{ overflowWrap: 'anywhere' }}>
      <h2>Skills by topic</h2>
      {topics.slice(0, 3).map(topicRow)}
      {topics.length > 3 && (
        <details>
          <summary>Earlier topics ({topics.length - 3})</summary>
          {topics.slice(3).map(topicRow)}
        </details>
      )}
    </section>
  )
}
