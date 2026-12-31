import { competency, type SkillEvidence } from './competency'
import { topicKey } from './evidence'

export const mistakeKinds = ['conceptual', 'procedural', 'recall', 'slip', 'uncertain'] as const
export type MistakeKind = (typeof mistakeKinds)[number]
export type TeachingIntent = 'learn' | 'explain' | 'harder' | 'easier' | 'review'
export type Mistake = { skill: string; kind: MistakeKind; count: number; lastAt: number; open: boolean }
type Move =
  | 'map'
  | 'explain'
  | 'easier'
  | 'challenge'
  | 'probe'
  | 'worked-example'
  | 'fade'
  | 'diagnose'
  | 'recall'
  | 'transfer'
  | 'defend'
  | 'teach-back'
  | 'mixed'
  | 'complete'
  | 'consolidate'
type Format = 'choice' | 'classification' | 'written' | 'order'
type Check = SkillEvidence['check']

const probes: Record<MistakeKind, string> = {
  conceptual:
    'Use the learner’s stated rule to predict one small counterexample. Ask how that prediction fits the observed result. Check the counterexample yourself first.',
  procedural:
    'Keep the valid steps. Give the remaining operations in shuffled order and ask which must come first and why. Use a written next step if several orders work.',
  recall:
    'Ask for the one fact needed for the next step. Give the smallest useful retrieval cue if asked, and mark that attempt as assisted.',
  slip: 'Ask the learner to check one sign, unit, word or assumption against the original. Only describe a slip if the method was sound.',
  uncertain:
    'Ask for the deciding step or a prediction in a simpler case. Wait for the reasoning before attributing an error.',
}

function kindOf(e: SkillEvidence): MistakeKind {
  return mistakeKinds.find((k) => e.mistake === k) ?? 'uncertain'
}

// Only group observations the caller has scoped to the chosen course and objective.
// A hint, a repeated item or a bare correction cannot close a misconception.
function track(history: SkillEvidence[]) {
  const observed = new Map<MistakeKind, Mistake>()
  const seen = new Set<string>()
  for (const e of history) {
    const key = topicKey(e.question)
    if (e.outcome !== 'correct') {
      const kind = kindOf(e)
      observed.set(kind, {
        kind,
        skill: e.skill,
        lastAt: e.at,
        count: (observed.get(kind)?.count ?? 0) + 1,
        open: true,
      })
    } else if (e.help === 'independent' && !seen.has(key)) {
      // Recover only the most recent type, not unrelated historical gaps.
      const recent = [...observed.values()]
        .filter((m) => m.open && m.lastAt < e.at)
        .sort((a, b) => b.lastAt - a.lastAt)[0]
      if (recent) recent.open = false
    }
    seen.add(key)
  }
  return [...observed.values()]
}

export function teach(
  skills: string[],
  evidence: SkillEvidence[],
  now: number,
  intent: TeachingIntent = 'learn',
) {
  const map = competency(skills, evidence, now)
  const names = new Map(map.skills.map((s) => [topicKey(s.name), s.name]))
  const history = evidence
    .flatMap((e) => {
      const skill = names.get(topicKey(e.skill))
      return skill && e.question.trim() && Number.isFinite(e.at) && e.at >= 0 && e.at <= now
        ? [{ ...e, skill }]
        : []
    })
    .sort((a, b) => a.at - b.at)
  const latest = history.at(-1)
  const focus = map.focus ?? latest?.skill ?? map.skills[0]?.name ?? null
  const active = latest?.skill ?? focus
  const mistakes = map.skills
    .flatMap((s) => track(history.filter((e) => e.skill === s.name)))
    .sort((a, b) => b.lastAt - a.lastAt)
  const target = Math.min(map.skills.length, Math.max(3, Math.min(5, Math.ceil(map.skills.length / 2))))
  const sampled = map.skills.filter((s) => s.attempts > 0).length
  const diagnostic = { target, sampled: Math.min(sampled, target) }
  function step(
    move: Move,
    skill: string | null,
    check: Check,
    format: Format,
    instruction: string,
    alternateSkill: string | null = null,
  ) {
    return { move, skill, check, format, instruction, alternateSkill, diagnostic, mistakes }
  }
  if (intent === 'explain')
    return step(
      'explain',
      active,
      'explain',
      'written',
      'Answer the request directly with a short worked example. No diagnostic or compulsory question. Let the learner choose when to resume.',
    )
  if (!focus)
    return step(
      'map',
      null,
      'diagnostic',
      'written',
      'Use the stated goal and available material to propose a short ordered set of observable skills. Ask only for an essential missing detail. Start with one useful example while the map is provisional.',
    )
  if (intent === 'easier')
    return step(
      'easier',
      active,
      'practice',
      'choice',
      'Remove one difficulty. Show a smaller case and ask for the next decision between two plausible alternatives. Keep track of the support used.',
    )
  if (intent === 'harder')
    return step(
      'challenge',
      active,
      'transfer',
      'written',
      'Change one constraint or introduce a boundary case. Ask for a prediction and its justification without naming the method.',
    )
  const due = map.skills
    .filter((s) => s.nextCheck === 'recall' && s.nextReview !== null && s.nextReview <= now && !s.needsRepair)
    .sort((a, b) => a.nextReview! - b.nextReview!)
  if (intent === 'review' && history.length) {
    const review = due[0] ?? map.skills.filter((s) => s.attempts).sort((a, b) => a.lastAt! - b.lastAt!)[0]
    if (review)
      return step(
        'recall',
        review.name,
        'recall',
        'written',
        'Ask for one earlier idea from memory in a fresh form, before giving any cues. Early review is rehearsal until a sufficient gap has passed.',
      )
  }

  if (latest) {
    const same = history.filter((e) => e.skill === latest.skill)
    const previous = same.at(-2)
    if (latest.outcome !== 'correct') {
      if (latest.outcome === 'unsure' || (previous && previous.outcome !== 'correct')) {
        return step(
          'worked-example',
          latest.skill,
          'practice',
          'written',
          'Model the missing idea on a different, simpler example. Explain one decision, then leave the last step for the learner. Count this as guided practice. If still stuck, change representation or revisit one prerequisite.',
        )
      }
      const kind = kindOf(latest)
      return step(
        'probe',
        latest.skill,
        'practice',
        kind === 'procedural' ? 'order' : kind === 'conceptual' ? 'classification' : 'written',
        probes[kind],
      )
    }
    if (latest.help !== 'independent') {
      return step(
        'fade',
        latest.skill,
        'practice',
        'written',
        'Remove the scaffold. Give a fresh problem without hints or options. Ask for the missing step and watch for independent reasoning before advancing.',
      )
    }
  }
  if (due.length) {
    const pick = due.find((s) => s.name !== active) ?? due[0]
    return step(
      'recall',
      pick.name,
      'recall',
      'written',
      'Interleave one due idea from an earlier lesson. Use an unfamiliar cue and ask for recall before showing the method. Return to the current topic afterwards.',
      pick.name === active ? null : active,
    )
  }
  if (map.secure)
    return step(
      'complete',
      focus,
      'explain',
      'written',
      'Summarise what the learner demonstrated and one limitation of the evidence. Stop the test. Keep the next delayed review and offer an optional extension.',
    )
  if (
    latest?.check === 'transfer' &&
    map.skills.some((s) => s.name === active && s.stage === 'applied' && !s.needsRepair)
  ) {
    return step(
      'teach-back',
      active,
      'explain',
      'written',
      'Ask for a plain-language explanation for a beginner that handles one exception. Wait and check the explanation against the actual rule.',
    )
  }
  if (map.readyForAssessment) {
    const pending = map.skills.find((s) => s.nextCheck === 'mixed' && s.stage !== 'secure')
    const skill = pending?.name ?? focus
    const partner = map.skills.find((s) => s.name !== skill)?.name ?? null
    return step(
      'mixed',
      skill,
      'mixed',
      'written',
      'Use a fresh mixed assessment, one item at a time, without hints. Vary the order. Include a problem connecting this skill to a different one if available. Record evidence only for the skill actually checked. Revisit any gaps before completion.',
      partner,
    )
  }
  const unseen = map.skills.find((s) => s.attempts === 0)
  if (
    unseen &&
    sampled < target &&
    !map.skills.some((s) => s.needsRepair || s.nextCheck === 'transfer' || s.nextCheck === 'practice')
  ) {
    return step(
      'diagnose',
      unseen.name,
      'diagnostic',
      sampled === 0 ? 'choice' : sampled === 1 ? 'classification' : 'written',
      sampled === 0
        ? 'Start with one accessible prediction. Offer plausible answer buttons and ask for the deciding reason. Wait before revealing any hint.'
        : sampled === 1
          ? 'Contrast two close cases. Ask the learner to classify them by the decisive feature, then wait. Use a written example when categories do not fit.'
          : 'Ask for one self-contained application without answer choices. Stop diagnosing as soon as the first useful gap appears.',
    )
  }
  const row = map.skills.find((s) => s.name === focus)
  if (row?.nextCheck === 'transfer')
    return step(
      'transfer',
      focus,
      'transfer',
      'written',
      'Give an unfamiliar application. Change the setting and surface cues, leave the method unnamed and ask the learner to justify its use.',
    )
  if (row?.needsRepair || row?.nextCheck === 'practice')
    return step(
      'probe',
      focus,
      'practice',
      'written',
      probes[mistakes.find((m) => m.skill === focus && m.open)?.kind ?? 'uncertain'],
    )
  if (row?.nextCheck === 'diagnostic')
    return step(
      'diagnose',
      focus,
      'diagnostic',
      'written',
      'Introduce the next skill through a short prediction connected to a skill already practised.',
    )
  if (latest?.check === 'explain')
    return step(
      'consolidate',
      active,
      'practice',
      'written',
      'Close with a concise recap or move to a new objective. Leave the next independent recall for a later session.',
    )
  if (row?.stage === 'applied')
    return step(
      'teach-back',
      focus,
      'explain',
      'written',
      'Ask for a plain-language explanation for a beginner that handles one exception. Wait and check the explanation against the actual rule.',
    )
  return step(
    'defend',
    focus,
    'explain',
    'written',
    'Offer one plausible objection or edge case. Ask the learner to defend their answer without implying it was wrong. A defence now cannot substitute for later retrieval.',
  )
}
