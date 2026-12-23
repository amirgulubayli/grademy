import type { Commitment, LearningStage, Mode, Work } from './types'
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

export function learningState(history: Work[], day: (time: number) => number) {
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
  for (const w of history) {
    if (w.kind === 'lesson') {
      if (stage === 'diagnose') stage = 'practise'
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
    if (!eligible(w)) {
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
  const reviewReadyAt = lastPass ? Math.max(lastPass.updatedAt + interval * dayMs, lastExposure + dayMs) : 0
  const reviewDay = lastPass
    ? Math.max(day(lastPass.updatedAt) + interval, day(lastPass.updatedAt + interval * dayMs))
    : key
      ? day(key.updatedAt)
      : Infinity
  const reason =
    recent?.help === 'assisted'
      ? 'Your last attempt used help. Try a different question unaided.'
      : recent && !eligible(recent)
        ? 'The latest result still needs an independent check.'
        : repeatedItem && recent?.correct
          ? 'You have seen that exact question. Try a different one.'
          : reasons[stage]
  return { stage, reason, reviewDay, reviewReadyAt, key, checks, recent, repeatedItem }
}

// Associate one later independent question with one lesson. Immediate
// exercises are part of the same session. Intervening lessons replace the
// association. An assisted or ambiguous delayed test cannot earn credit.
export function comparison(history: Work[]) {
  const counts = new Map<Mode, { passed: number; total: number }>()
  const seen = new Set<string>()
  let lesson: Work | undefined
  let end = 0
  for (const w of history) {
    if (w.kind === 'lesson') {
      lesson = w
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
    if (w.createdAt - end >= dayMs && fresh && eligible(w)) {
      const c = counts.get(lesson.mode) ?? { passed: 0, total: 0 }
      c.total++
      if (w.correct) c.passed++
      counts.set(lesson.mode, c)
    }
    lesson = undefined
  }
  const rows = [...counts]
    .filter(([, n]) => n.total >= 3)
    .sort(([, a], [, b]) => b.passed / b.total - a.passed / a.total)
  if (rows.length < 2) return
  const [[mode, a], [other, b]] = rows
  if (a.passed / a.total - b.passed / b.total < 0.2) return
  return {
    mode,
    detail: `Later independent checks after ${mode} were ${a.passed}/${a.total}, after ${other} ${b.passed}/${b.total}. Small samples and question difficulty may explain this. You can change formats.`,
  }
}
