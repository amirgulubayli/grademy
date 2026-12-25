import type { PlanInput, Work } from './types'

export type EffortLink = {
  subjectId: string
  assessmentId?: string
  commitmentId?: string
  blockId?: string
  workId?: string
}
export type Span = [number, number]
export type RunningTimer = EffortLink & { id: string; segments: Span[]; activeSince?: number }
export type EffortEntry = EffortLink & {
  id: string
  minutes: number
  timeKind: 'reported' | 'timed'
  segments: Span[]
  startedAt: number
  endedAt: number
  savedAt: number
  version: number
  imported?: boolean
}
export type EffortState = { version: number; entries: EffortEntry[]; running?: RunningTimer }
export const duration = (segments: Span[]) => segments.reduce((sum, [start, end]) => sum + end - start, 0)
export const runningDuration = (timer: RunningTimer, now: number) =>
  duration(timer.segments) + (timer.activeSince === undefined ? 0 : Math.max(0, now - timer.activeSince))
export const overlap = (a: Span[], b: Span[]) => a.some(([x, y]) => b.some(([i, j]) => x < j && y > i))

// Never put duration records in the activity stream, the question planner or
// a sharing snapshot. Only the private time report gets this projection.
export function timeRows(input: Pick<PlanInput, 'work' | 'effort' | 'subjects'>): Work[] {
  const entries = input.effort?.entries.filter((e) => !e.imported)
  if (!entries?.length) return input.work
  const lookup = new Map(input.work.map((w) => [w.id, w]))
  const names = new Map(input.subjects.map((s) => [s.id, s.name]))
  const replaced = new Set(entries.map((e) => e.workId).filter(Boolean))
  // An attempt logged during a running block may include a duration from
  // another assistant. Count the block once, preserving the original attempt.
  const rows = input.work.map((w) => {
    if (!w.minutes || w.paperId || w.status === 'open') return w
    const inside =
      w.timeKind === 'reported' &&
      entries.some((e) => overlap(e.segments, [[w.updatedAt - w.minutes * 60000, w.updatedAt]]))
    return replaced.has(w.id) || inside ? { ...w, minutes: 0 } : w
  })
  for (const e of entries) {
    const w = e.workId ? lookup.get(e.workId) : undefined
    rows.push({
      id: 'effort/' + e.id,
      subjectId: e.subjectId,
      topic: w?.topic ?? names.get(e.subjectId) ?? '',
      title: 'Study time',
      kind: 'note',
      mode: 'practice',
      host: 'grademy',
      createdAt: e.startedAt,
      updatedAt: e.endedAt,
      source: '',
      minutes: e.minutes,
      timeKind: e.timeKind,
      help: 'unknown',
      status: 'completed',
      correct: null,
      marker: 'pending',
      prompt: '',
      answer: '',
      feedback: '',
      version: e.version,
    })
  }
  return rows
}

export function effortForecast(input: Pick<PlanInput, 'academic' | 'effort'>, subjectId?: string) {
  const totals = new Map<string, number>()
  for (const e of input.effort?.entries ?? [])
    if (!e.imported && e.assessmentId)
      totals.set(e.assessmentId, (totals.get(e.assessmentId) ?? 0) + e.minutes)
  const assessments = (input.academic?.assessments ?? []).filter(
    (a) => !subjectId || a.subjectId === subjectId,
  )
  return assessments.map((a) => {
    const similar = assessments.filter(
      (b) =>
        b.type === a.type &&
        b.subjectId === a.subjectId &&
        b.id !== a.id &&
        b.status === 'done' &&
        b.minutes > 0 &&
        totals.has(b.id),
    )
    const errors = similar.map((b) => totals.get(b.id)! - b.minutes).sort((a, b) => a - b)
    const n = errors.length
    const median =
      n < 3 ? null : Math.round((errors[Math.floor((n - 1) / 2)] + errors[Math.floor(n / 2)]) / 2)
    return {
      assessmentId: a.id,
      planned: a.minutes,
      actual: totals.get(a.id) ?? 0,
      remaining: a.remaining,
      comparableTasks: n,
      medianDifference: median,
      suggestedTotal: median === null ? null : Math.max(1, a.minutes + median),
    }
  })
}
