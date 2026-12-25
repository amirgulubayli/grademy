import { eligible, itemKey, needsRepair } from './evidence'
import { compareOutcomes, type LessonOutcome } from './learning'
import type { LearnerSignal, Profile, Recommendation, Teaching, TeachingMethod, Work } from './types'

const day = 86_400_000

// The same vocabulary appears in History, hand-written lesson records and the
// connected tutor. The format (e.g. a diagram) is a separate choice.
export const methodLabels: Record<TeachingMethod, string> = {
  probe: 'Starting question',
  prerequisite: 'Check a building block',
  'worked-example': 'Worked example',
  'small-steps': 'One step at a time',
  'concrete-link': 'Connect an example to the rule',
  contrast: 'Compare two cases',
  retrieval: 'Recall without notes',
  transfer: 'Apply it somewhere new',
  'self-explanation': 'Explain your reasoning',
}

export const signalLabels: Record<LearnerSignal, string> = {
  start: 'I don’t know how to start',
  pace: 'I lost track of the steps',
  why: 'I can do it but I don’t know why',
  choose: 'I’m unsure which method to use',
  remember: 'I forget it later',
  clearer: 'That explanation helped',
  stretch: 'I’d like a harder question',
}

const moves: Record<TeachingMethod, Pick<Teaching, 'first' | 'ifStuck' | 'ifReady'>> = {
  probe: {
    first: 'Ask for one prediction or first step that reveals how the learner thinks. Wait for it.',
    ifStuck: 'Find the first uncertain step. Offer a single cue and ask for a revision.',
    ifReady: 'Check the reason for the choice on a fresh example before increasing difficulty.',
  },
  prerequisite: {
    first:
      'Isolate one prerequisite the harder task depends on. Ask a tiny question about just that idea and wait.',
    ifStuck: 'Demonstrate that building block on an easier case. Leave the next step for the learner.',
    ifReady: 'Return to the original difficulty with a new example and remove the cue.',
  },
  'worked-example': {
    first:
      'Model only the first decision on a simpler parallel example. Say why it fits, then leave the next step blank and wait.',
    ifStuck:
      'Compare the last sound step with the first uncertain one. Give one clue and let the learner revise.',
    ifReady: 'Remove the example. Give a fresh problem to start and finish without help.',
  },
  'small-steps': {
    first: 'Ask where the last clear step ended. Wait and keep the rest of the task out of view.',
    ifStuck: 'Show one short step there and ask the learner to supply the next part.',
    ifReady: 'Join two steps together, then let the learner try a fresh example without prompts.',
  },
  'concrete-link': {
    first: 'Use one familiar case. Ask what would change if one detail changed and wait for a prediction.',
    ifStuck: 'Map each part of the example to the idea. Ask which link explains the change.',
    ifReady: 'Ask where the rule stops working. Check the explanation against a different case.',
  },
  contrast: {
    first:
      'Give two short cases that differ in one decisive detail. Ask which needs a different approach and wait.',
    ifStuck: 'Keep the cases side by side. Point to the changed detail and ask what it affects.',
    ifReady: 'Remove the pair. Give a third case and ask the learner to choose a method unaided.',
  },
  retrieval: {
    first:
      'Ask one unseen question from memory before showing notes, options or a hint. Wait for the attempt.',
    ifStuck: 'Acknowledge what was retrieved. Give one cue, record the help and try again on a new item.',
    ifReady: 'Check the reasoning briefly and move on. Leave a gap before the next check.',
  },
  transfer: {
    first:
      'Change the setting and the decision required. Ask the learner to choose a method without naming it and wait.',
    ifStuck: 'Compare the old and new settings. Ask what stays the same, then let the learner retry.',
    ifReady: 'Ask for one boundary case where that choice would fail, then move on.',
  },
  'self-explanation': {
    first: 'Ask the learner to justify the key step in their own words and wait. Accept a short answer.',
    ifStuck: 'Offer two possible reasons for one step. Ask which one fits the evidence.',
    ifReady: 'Ask for an example of their own or let them switch topics.',
  },
}

const requests: Record<LearnerSignal, [TeachingMethod, string]> = {
  start: ['worked-example', 'Start together, then leave the next decision to you.'],
  pace: ['small-steps', 'Pick up at the last step that made sense to you.'],
  why: ['concrete-link', 'Test why the rule works, even if the answer was right.'],
  choose: ['contrast', 'Practise spotting the detail that changes which method to use.'],
  remember: ['retrieval', 'Try retrieving the idea before looking at it again.'],
  clearer: ['probe', 'Check what you can now do with the explanation put away.'],
  stretch: ['transfer', 'Try the idea in a less familiar setting.'],
}

export function canReflect(w: Pick<Work, 'status' | 'kind' | 'keyOrigin'>) {
  return w.status !== 'open' && ['lesson', 'graph', 'check'].includes(w.kind) && w.keyOrigin !== 'imported'
}

// Only the most recent learning event on this objective can steer the next
// turn. Revisiting an old record must never turn it into a new study session.
export function currentReflection(history: Work[], now: number) {
  const last = history.at(-1)
  const report = last?.reflection
  if (!last || !canReflect(last) || !report || report.at > now || now - report.at > 30 * day) return
  return report
}

export function distinctMisses(checks: Work[], now: number) {
  const latest = checks.at(-1)
  if (!latest || latest.correct !== false) return false
  for (let i = checks.length - 2; i >= 0; i--) {
    const w = checks[i]
    if (w.correct !== false || now - w.updatedAt > 14 * day) break
    if (itemKey(w) !== itemKey(latest)) return true
  }
  return false
}

const explanations = new Set<TeachingMethod>(['worked-example', 'small-steps', 'concrete-link', 'contrast'])
export function methodComparison(outcomes: LessonOutcome[]) {
  // Asking for recall and reteaching solve different problems. Compare only
  // alternatives we could actually substitute during a repair.
  const trend = compareOutcomes(outcomes, (o) =>
    o.method && explanations.has(o.method) ? o.method : undefined,
  )
  if (!trend) return
  const { best, a, other, b } = trend
  return {
    best,
    detail: `Later independent checks on this topic · ${methodLabels[best]} ${a.passed}/${a.total}, ${methodLabels[other]} ${b.passed}/${b.total}. The questions may differ in difficulty.`,
  }
}

type Decision = [TeachingMethod, string]

export function teach(
  item: Omit<Recommendation, 'prompt'>,
  history: Work[],
  now: number,
  prefs: Profile['preferences'],
  outcomes: LessonOutcome[],
  repeated: boolean,
): Teaching | undefined {
  if (item.kind === 'resume' || item.needsTaskTopic) return
  const last = history.at(-1)
  const report = currentReflection(history, now)
  const usePatterns = prefs.inferModes && !prefs.preferredMode && !report
  const trend = usePatterns ? methodComparison(outcomes) : undefined
  const outcome = usePatterns && last ? outcomes.find((o) => o.checkId === last.id) : undefined

  const needsRepairLast = last && needsRepair(last)
  function decide(): Decision {
    if (report && !(item.kind === 'review' && report.signal === 'clearer')) return requests[report.signal]
    if (item.kind === 'review' && item.stage === 'practise')
      return ['retrieval', 'Revisit the lesson after a gap with a question you haven’t seen.']
    if (last?.keyOrigin === 'computed' && last.correct === true)
      return [
        'self-explanation',
        'Explain what the calculation establishes and what could change the conclusion.',
      ]
    if (item.kind === 'new') return ['probe', 'Find your starting point with one short question.']
    if (item.kind === 'practice' && item.mode === 'teach-back' && !needsRepairLast)
      return ['self-explanation', 'See whether you can explain the key decision.']
    if (last?.kind === 'lesson') return ['probe', 'Try the key step with the example put away.']
    if (last && needsRepairLast) {
      if (repeated)
        return ['prerequisite', 'Two different questions were difficult. Check one building block first.']
      if (!eligible(last)) return ['probe', 'Check the reasoning before deciding what to reteach.']
      if (trend && trend.best !== outcome?.method)
        return [trend.best, 'Try a method followed by stronger results here, then check again.']
      if (outcome?.method && explanations.has(outcome.method))
        return [
          outcome.method === 'contrast' ? 'concrete-link' : 'contrast',
          'Try a different explanation after the last delayed check.',
        ]
      return ['worked-example', 'Work through the first decision, then try one yourself.']
    }
    if (last && (!eligible(last) || item.stage === 'practise'))
      return ['probe', 'Try a new example on your own before we draw conclusions.']
    if (item.purpose === 'transfer' || item.stage === 'remembered')
      return ['transfer', 'See whether you can choose the method in a different situation.']
    if (item.kind === 'review') return ['retrieval', 'Check what you still remember after a gap.']
    if (item.stage === 'applied' || item.stage === 'independent')
      return ['self-explanation', 'Check why the method works before another round of practice.']
    return ['probe', 'Find the smallest useful starting point for this task.']
  }
  let [method, reason] = decide()
  const avoid = prefs.avoidModes
  if (
    (method === 'self-explanation' && avoid.includes('teach-back')) ||
    (method === 'retrieval' && avoid.includes('recall')) ||
    (['worked-example', 'concrete-link'].includes(method) && avoid.includes('explain'))
  ) {
    method = 'contrast'
    reason = 'Compare two examples using a format you’re comfortable with.'
  }
  const move = moves[method]
  const exam = item.mode === 'exam'
  return {
    method,
    reason,
    ...move,
    first: exam
      ? 'Give one original exam-style item and wait until submission. Only then use this follow-up. ' +
        move.first
      : move.first,
    later:
      'On a later day, check the same idea on a fresh question without help. If it holds, change the context. If it slips, revisit the first uncertain step.',
    ...(trend && { observation: trend.detail }),
    ...(report && { fromFeedback: true }),
  }
}
