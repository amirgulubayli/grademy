import { familyKey, topicKey } from './evidence'

export type SkillEvidence = {
  at: number
  skill: string
  outcome: 'correct' | 'partial' | 'incorrect' | 'unsure'
  help: 'independent' | 'assisted' | 'unknown'
  check: 'diagnostic' | 'practice' | 'recall' | 'transfer' | 'explain' | 'mixed'
  question: string
  mistake?: string
}

export type SkillStage =
  'unassessed' | 'developing' | 'assisted' | 'independent' | 'remembered' | 'applied' | 'secure'

export type SkillProgress = {
  name: string
  stage: SkillStage
  nextReview: number | null
  attempts: number
  independentChecks: number
  lastAt: number | null
  needsRepair: boolean
  lastMistake: string | null
  nextCheck: SkillEvidence['check']
}

const day = 86_400_000

function initial(name: string) {
  const row: SkillProgress = {
    name,
    stage: 'unassessed',
    nextReview: null,
    attempts: 0,
    independentChecks: 0,
    lastAt: null,
    needsRepair: false,
    lastMistake: null,
    nextCheck: 'diagnostic',
  }
  return { row, seen: new Set<string>(), families: new Set<string>(), misses: 0 }
}
type State = ReturnType<typeof initial>
const applied = ({ row }: State) => !row.needsRepair && (row.stage === 'applied' || row.stage === 'secure')

// Rebuild from the owner's saved observations. These decisions are coaching estimates;
// they never contribute marks to the verified assessment record.
export function competency(skills: string[], evidence: SkillEvidence[], now: number) {
  const byName = new Map<string, State>()
  for (const name of skills) {
    const key = topicKey(name)
    if (key && !byName.has(key)) byName.set(key, initial(name.trim()))
  }
  const states = [...byName.values()]
  const ready = () => states.length > 0 && states.every(applied)
  const events = evidence
    .filter((e) => Number.isFinite(e.at) && e.at >= 0 && e.at <= now)
    .sort((a, b) => a.at - b.at)
  for (const e of events) {
    const state = byName.get(topicKey(e.skill))
    const key = topicKey(e.question)
    if (!state || !key) continue
    const { row, seen, families } = state
    const family = familyKey({ prompt: e.question })
    const fresh = !seen.has(key)
    const newContext = !families.has(family)
    const gap = row.lastAt === null ? 0 : e.at - row.lastAt
    seen.add(key)
    families.add(family)
    row.attempts++
    row.lastAt = e.at
    if (row.stage === 'unassessed') row.stage = 'developing'
    if (e.outcome !== 'correct') {
      // Preserve prior strengths after a lapse, but require a fresh unaided repair.
      if (row.stage === 'secure') row.stage = 'applied'
      if (fresh && e.help === 'independent' && ++state.misses >= 2) {
        row.stage = 'developing'
        state.misses = 0
      }
      row.needsRepair = true
      row.lastMistake = e.mistake?.trim() || null
      row.nextReview = e.at
      continue
    }
    if (!fresh || e.help !== 'independent') {
      if (e.help === 'assisted' && row.stage === 'developing') row.stage = 'assisted'
      // A hint, repeat or unknown help status is exposure, never proof of recall.
      if (row.stage === 'independent') row.nextReview = e.at + day
      continue
    }
    const repairing = row.needsRepair
    row.needsRepair = false
    state.misses = 0
    row.independentChecks++
    if (row.stage === 'developing' || row.stage === 'assisted') row.stage = 'independent'
    else if (!repairing && gap >= day && e.check === 'recall' && row.stage === 'independent')
      row.stage = 'remembered'
    else if (!repairing && gap > 0 && newContext && e.check === 'transfer' && row.stage === 'remembered')
      row.stage = 'applied'
    else if (!repairing && gap > 0 && e.check === 'mixed' && ready() && row.stage === 'applied')
      row.stage = 'secure'
    if (row.stage === 'independent') row.nextReview = e.at + day
    else if (row.stage === 'remembered') row.nextReview = e.at
    else if (row.stage === 'applied') row.nextReview = e.at + 3 * day
    else if (
      row.stage === 'secure' &&
      (row.nextReview === null || e.check === 'mixed' || (e.check === 'recall' && gap >= day))
    )
      row.nextReview = e.at + 7 * day
  }
  const readyForAssessment = ready()
  const rows = states.map((s) => s.row)
  for (const row of rows) {
    if (row.needsRepair) row.nextCheck = 'practice'
    else if (row.stage === 'unassessed') row.nextCheck = 'diagnostic'
    else if (row.stage === 'developing' || row.stage === 'assisted') row.nextCheck = 'practice'
    else if (row.stage === 'remembered') row.nextCheck = 'transfer'
    else if (row.stage === 'applied') row.nextCheck = readyForAssessment ? 'mixed' : 'explain'
    else row.nextCheck = 'recall'
  }
  // Review due material before new material. Never shorten a recall delay merely
  // because this is the only skill on the map.
  const due = rows
    .filter((r) => r.nextReview !== null && r.nextReview <= now)
    .sort((a, b) => a.nextReview! - b.nextReview!)
  const focus =
    rows.find((r) => r.needsRepair) ??
    due.find((r) => r.nextCheck === 'recall') ??
    rows.find((r) => r.nextCheck === 'mixed') ??
    rows.find((r) => r.nextCheck === 'practice' || r.nextCheck === 'transfer') ??
    rows.find((r) => r.nextCheck === 'diagnostic') ??
    due[0]
  return {
    basis: 'tutor-reported' as const,
    skills: rows,
    focus: focus?.name ?? null,
    readyForAssessment,
    secure: readyForAssessment && rows.every((r) => r.stage === 'secure'),
  }
}
