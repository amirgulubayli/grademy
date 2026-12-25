import type { TimetableRule } from './academic-time'
import { agenda, localDate } from './academic-time'

export {
  agenda,
  calendarDays,
  localDate,
  localClock,
  civilInstant,
  dateDiff,
  addDays,
  happensOn,
} from './academic-time'
export type {
  TimetableRule,
  Occurrence,
  OccurrenceEdit,
  PeriodKind,
  Recurrence,
  Capacity,
} from './academic-time'

export const assessmentTypes = [
  'exam',
  'essay',
  'homework',
  'presentation',
  'practical',
  'research',
  'project',
] as const
export const studyStages = [
  'diagnostic',
  'practice',
  'mock',
  'correction',
  'research',
  'draft',
  'feedback',
  'revision',
  'hand-in',
  'homework',
  'rehearsal',
] as const
export type AssessmentType = (typeof assessmentTypes)[number]
export type StudyStage = (typeof studyStages)[number]
export const stageNames: Record<StudyStage, string> = {
  diagnostic: 'Find gaps',
  practice: 'Targeted practice',
  mock: 'Timed mock',
  correction: 'Correct mistakes',
  research: 'Find evidence',
  draft: 'Draft',
  feedback: 'Review feedback',
  revision: 'Revise',
  'hand-in': 'Check submission',
  homework: 'Work on assignment',
  rehearsal: 'Rehearse',
}
export type Assessment = {
  id: string
  subjectId: string
  title: string
  type: AssessmentType
  version: number
  dueDate: string
  dueTime?: string
  timezone: string
  dueAt: number
  topics: string[]
  criteria: string[]
  allowed: string
  source: string
  weights: { topic: string; weight: number }[]
  sourceId?: string
  sourceRevision?: number
  minutes: number // initial agreed estimate
  remaining: number // entered explicitly by learner
  mockMinutes?: number
  status: 'open' | 'ready' | 'done'
  submission: 'none' | 'awaiting' | 'reported' | 'submitted' | 'returned'
  assignmentId?: string
  commitmentId?: string
  taskVersion?: number
  scopeChanged?: boolean
  restored?: boolean
}
export type AcademicBlock = {
  id: string
  assessmentId: string
  subjectId: string
  title: string
  topic?: string
  date: string
  minutes: number
  stage: StudyStage
  startAt?: number
  endAt?: number
  status: 'planned' | 'done' | 'missed'
  restored?: boolean
}
export type PlanConflict = {
  assessmentId: string
  subjectId: string
  missing: number
  deadline: number
  reason: string
  suggestion: string
  continuous?: number
}
export type AcademicState = {
  version: number
  assessments: Assessment[]
  rules: TimetableRule[]
  blocks: AcademicBlock[]
  conflicts: PlanConflict[]
}
export const emptyAcademic = (): AcademicState => ({
  version: 0,
  assessments: [],
  rules: [],
  blocks: [],
  conflicts: [],
})

// A client can plan from a private target and its submission status. The ID of
// the external class assignment stays in the authorised sharing interface.
export function assessmentBrief({ assignmentId, taskVersion, ...a }: Assessment) {
  return { ...a, linkedToClass: !!assignmentId }
}
export function ruleBrief({ calendarKey, calendarRevision, calendarChangedAt, ...rule }: TimetableRule) {
  return rule
}

export function academicSummary(
  state: AcademicState | undefined,
  now: number,
  timezone: string,
  subjectId?: string,
) {
  const inScope = (o: { subjectId?: string }) => !subjectId || o.subjectId === subjectId
  const assessments = (state?.assessments ?? [])
    .filter((a) => inScope(a) && a.status !== 'done')
    .sort((a, b) => a.dueAt - b.dueAt)
  const active = new Set(assessments.map((a) => a.id))
  const today = localDate(now, timezone)
  const blocks = (state?.blocks ?? [])
    .filter(
      (b) =>
        inScope(b) &&
        active.has(b.assessmentId) &&
        b.status === 'planned' &&
        (b.endAt !== undefined ? b.endAt > now : b.date >= today),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startAt ?? Infinity) - (b.startAt ?? Infinity))
  const classes = agenda(state, today, 7, timezone).filter(
    (c) => c.kind === 'class' && inScope(c) && c.end > now,
  )
  return {
    version: state?.version ?? 0,
    assessments: assessments.slice(0, 8).map(assessmentBrief),
    blocks: blocks.slice(0, 12),
    classes: classes.slice(0, 8),
    conflicts: (state?.conflicts ?? []).filter((c) => inScope(c) && active.has(c.assessmentId)).slice(0, 6),
    more: assessments.length > 8 || blocks.length > 12 || classes.length > 8,
  }
}
