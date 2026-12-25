import type { Commitment, LearningStage, Mode, TeachingMethod, Work } from './types'
import { eligible, familyKey, isAssessment, itemKey, topicKey } from './evidence'

const dayMs = 86_400_000
export const stageLabel: Record<LearningStage, string> = {
  diagnose: 'Starting point',
  explain: 'Needs explanation',
  practise: 'Practising',
  independent: 'Solved unaided',
  remembered: 'Recalled later',
  applied: 'Applied in a new context',
}

// Never assign a task to the first alphabetical topic. Exact labels beat a
// single whole-phrase match. Leave ambiguous work attached to the task itself.
export function taskTopic(task: Commitment, topics: string[]) {
  const title = ' ' + topicKey(task.title).replace(/[^\p{L}\p{N}]+/gu, ' ') + ' '
  const explicit = topics.find((t) => topicKey(t) === topicKey(task.topic || ''))
  if (explicit) return explicit
  // A removed outline label still belongs to the task, but it needs a new link.
  if (task.topic) return undefined
  const exact = topics.find((t) => topicKey(t) === topicKey(task.title))
  if (exact) return exact
  const matches = topics.filter((t) => {
    const term = topicKey(t)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
    return term && title.includes(' ' + term + ' ')
  })
  return matches.length === 1 ? matches[0] : undefined
}

const reasons: Record<LearningStage, string> = {
  diagnose: 'Start with a short check to find your next step.',
  explain: 'Try a different explanation, then check the first step.',
  practise: 'Check this on a fresh question without help.',
  independent: 'You solved a fresh question without help. Check it again after a gap.',
  remembered: 'You recalled this after a gap. Try it in a different setting.',
  applied: 'You applied this in a different setting. Explain why it works or move on.',
}

export function learningState(history: Work[], day: (time: number) => number, adaptive = true) {
  const seen = new Set<string>()
  const families = new Set<string>()
  const checks: Work[] = []
  let stage: LearningStage = 'diagnose'
  let lastPass: Work | undefined
  let interval = 1
  let recent: Work | undefined
  let repeatedItem = false
  let delayed = false
  let lastExposure = 0
  let checkAgainAt = 0
  const attempts = new Map<string, number>()
  for (const w of history) {
    if (w.details?.response) continue
    if (w.kind === 'lesson') {
      if (stage === 'diagnose') stage = 'practise'
      // A worked question shown in a lesson has already been seen, even
      // when the learner never submitted an answer to that example.
      attempts.set(w.id, w.updatedAt)
      seen.add(itemKey(w))
      families.add(familyKey(w))
      lastExposure = w.updatedAt
    }
    if (!isAssessment(w)) continue
    const sinceExposure = w.createdAt - lastExposure
    lastExposure = w.updatedAt
    recent = w
    const stem = itemKey(w)
    repeatedItem = seen.has(stem)
    seen.add(stem)
    const family = familyKey(w)
    const newContext = !families.has(family)
    families.add(family)
    const linked = w.relatedId ? attempts.get(w.relatedId) : undefined
    attempts.set(w.id, w.updatedAt)
    // A valid calculation says nothing by itself about an essay or its underlying claim.
    if (!eligible(w) || w.keyOrigin === 'computed') {
      if (
        adaptive &&
        w.answer.trim() &&
        !w.correction &&
        w.keyOrigin !== 'legacy' &&
        w.keyOrigin !== 'imported'
      ) {
        // A host can call the first question “recall”. Only an actual later,
        // fresh attempt can consume the reminder. Immediate retries move it
        // past the new exposure instead of cancelling tomorrow's review.
        const followUp = w.purpose === 'recall' || w.purpose === 'transfer' || linked !== undefined
        if (followUp && !repeatedItem && sinceExposure >= dayMs && (checkAgainAt > 0 || linked !== undefined))
          checkAgainAt = 0
        else if (!repeatedItem || checkAgainAt) checkAgainAt = w.updatedAt + dayMs
      }
      if (stage === 'diagnose') stage = 'practise'
      continue
    }
    // A repeat can expose a gap, but remembering the exact answer cannot
    // repair a miss or extend the independent recall interval.
    if (w.correct && repeatedItem) {
      if (stage === 'diagnose') stage = 'practise'
      continue
    }
    checks.push(w)
    if (!w.correct) {
      lastPass = undefined
      delayed = false
      stage = 'explain'
      interval = 1
      continue
    }
    if (!lastPass) {
      lastPass = w
      stage = 'independent'
      continue
    }
    if (delayed && newContext && w.purpose === 'transfer' && w.createdAt >= lastPass.updatedAt)
      stage = 'applied'
    // Check elapsed time at the start of the new question. Opening an old
    // question overnight or crossing midnight cannot establish retention.
    if (
      sinceExposure >= dayMs &&
      w.createdAt - lastPass.updatedAt >= interval * dayMs &&
      day(w.createdAt) > day(lastPass.updatedAt)
    ) {
      interval = Math.min(28, interval * 3)
      lastPass = w
      delayed = true
      if (stage !== 'applied') stage = 'remembered'
    }
  }
  const key = checks.at(-1)
  // The calendar day remains fixed after rehearsal. A new recall check only
  // becomes useful after the same elapsed gap we require for credit.
  // An explicitly taught lesson deserves a follow-up even when no trusted
  // key exists. Keep a single reminder through the immediate exercises.
  // A later attempt consumes it without conferring a mark or a longer interval.
  const lesson = history.findLast((w) => w.kind === 'lesson')
  const lessonReview = !!(
    !key &&
    lesson?.teachingMethod &&
    (!recent ||
      recent.updatedAt <= lesson.updatedAt ||
      (recent.createdAt >= lesson.updatedAt && recent.createdAt - lesson.updatedAt < 3_600_000))
  )
  // An attempt is a reason to revisit. Only a checked result justifies longer intervals.
  // Consume a linked follow-up once, even when another host reports it as ordinary practice.
  const attemptReview = !!(!key && !lessonReview && checkAgainAt && !recent?.correction)
  const pendingReview = lessonReview || attemptReview
  const reviewReadyAt = lastPass
    ? Math.max(lastPass.updatedAt + interval * dayMs, lastExposure + dayMs)
    : pendingReview
      ? attemptReview
        ? checkAgainAt
        : lastExposure + dayMs
      : 0
  const reviewDay = lastPass
    ? Math.max(day(lastPass.updatedAt) + interval, day(lastPass.updatedAt + interval * dayMs))
    : key
      ? day(key.updatedAt)
      : pendingReview
        ? day(reviewReadyAt)
        : Infinity
  const reason =
    recent?.details?.confidence === 'guess' && (recent.correct || recent.keyMatch)
      ? 'You marked this as a guess. Try another example without choices.'
      : recent?.details?.confidence === 'sure' && (recent.correct === false || recent.keyMatch === false)
        ? 'You felt sure. Explain the step you used before comparing examples.'
        : recent?.help === 'assisted'
          ? 'Your last attempt used help. Try a different question unaided.'
          : recent?.keyOrigin === 'computed'
            ? 'Arithmetic checked separately. Explain the decision or interpretation.'
            : recent && !eligible(recent)
              ? 'The latest result still needs an independent check.'
              : repeatedItem && recent?.correct
                ? 'You have seen that exact question. Try a different one.'
                : reasons[stage]
  return {
    stage,
    reason,
    reviewDay,
    reviewReadyAt,
    key,
    checks,
    recent,
    repeatedItem,
    lessonReview,
    attemptReview,
  }
}

// Associate one later independent question with one lesson. Immediate
// exercises are part of the same session. Intervening lessons replace the
// association. An assisted or ambiguous delayed test cannot earn credit.
export type LessonOutcome = {
  mode: Mode
  method?: TeachingMethod
  passed: boolean
  checkedAt: number
  checkId: string
  elapsedDays: number
}
export function lessonOutcomes(history: Work[]): LessonOutcome[] {
  const outcomes: LessonOutcome[] = []
  const seen = new Set<string>()
  let lesson: Work | undefined
  let end = 0
  for (const w of history) {
    if (w.details?.response) continue
    if (w.kind === 'lesson') {
      lesson = w
      seen.add(itemKey(w))
      end = w.updatedAt
      continue
    }
    if (!isAssessment(w)) continue
    const fresh = !seen.has(itemKey(w))
    seen.add(itemKey(w))
    if (!lesson) continue
    if (w.createdAt < lesson.updatedAt || w.createdAt - lesson.updatedAt > 14 * dayMs) {
      lesson = undefined
      continue
    }
    if (w.createdAt - lesson.updatedAt < 60 * 60 * 1000) {
      end = Math.max(end, w.updatedAt)
      continue
    }
    if (w.createdAt - end >= dayMs && fresh && eligible(w) && w.keyOrigin !== 'computed') {
      outcomes.push({
        mode: lesson.mode,
        method: lesson.teachingMethod,
        passed: !!w.correct,
        checkedAt: w.updatedAt,
        checkId: w.id,
        elapsedDays: Math.floor((w.createdAt - end) / dayMs),
      })
    }
    lesson = undefined
  }
  return outcomes
}

// Compare like observations only. Untagged lessons can inform the format,
// never a guess about the teaching method the tutor actually used.
export function compareOutcomes<K extends string>(
  outcomes: LessonOutcome[],
  group: (o: LessonOutcome) => K | undefined,
) {
  const counts = new Map<K, { passed: number; total: number }>()
  for (const outcome of outcomes) {
    const key = group(outcome)
    if (!key) continue
    const count = counts.get(key) ?? { passed: 0, total: 0 }
    count.total++
    if (outcome.passed) count.passed++
    counts.set(key, count)
  }
  const rows = [...counts]
    .filter(([, n]) => n.total >= 3)
    .sort(([, a], [, b]) => b.passed / b.total - a.passed / a.total)
  if (rows.length < 2) return
  const [[best, a], [other, b]] = rows
  // Integer comparison keeps a gap of exactly 20 points (e.g. 3/5 vs
  // 2/5) from being discarded through floating-point subtraction.
  if (5 * (a.passed * b.total - b.passed * a.total) < a.total * b.total) return
  return { best, a, other, b }
}

export function comparison(outcomes: LessonOutcome[]) {
  const trend = compareOutcomes(outcomes, (o) => o.mode)
  if (!trend) return
  const { best: mode, a, other, b } = trend
  return {
    mode,
    detail: `Later independent checks after ${mode} were ${a.passed}/${a.total}, after ${other} ${b.passed}/${b.total}. Small samples and question difficulty may explain this. You can change formats.`,
  }
}
