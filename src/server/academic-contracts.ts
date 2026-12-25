import { z } from 'zod'
import { maxPaperMinutes } from '../domain/papers'
import { calendar, operationId, subjectId } from './contracts'
import { string, version, zone } from './identity'
import { assessmentTypes, studyStages } from '../domain/academic'

const date = calendar.refine((s) => s >= '1900-01-01' && s < '2200-01-01', 'Use a date in 1900–2199.')
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/, 'Use HH:MM in the 24-hour clock.')
const end = z.union([time, z.literal('24:00')])
const at = z.int().min(-2_209_075_200_000).max(7_258_291_200_000)
const period = z.enum(['class', 'free', 'busy', 'holiday'])
const interval = z.enum(['once', 'daily', 'weekly', 'fortnightly'])
const buffer = z.int().min(0).max(240)
const move = z.strictObject({ date, start: time, end })
const exception = z.strictObject({ date, moveTo: move.optional() })
const calendarFields = {
  kind: period,
  subjectId: subjectId.optional(),
  date,
  start: time,
  end,
  repeat: interval,
  until: date.optional(),
  timezone: zone,
  exceptions: z.array(exception).max(120),
  bufferBefore: buffer,
  bufferAfter: buffer,
}
const ruleInput = z
  .strictObject({
    id: subjectId.optional(),
    ...calendarFields,
    start: time.optional(),
    end: end.optional(),
    repeat: interval.optional(),
    timezone: zone.optional(),
    exceptions: calendarFields.exceptions.optional(),
    bufferBefore: buffer.optional(),
    bufferAfter: buffer.optional(),
    origin: z.enum(['manual', 'photo', 'assistant']).optional(),
  })
  .describe(
    'One local window. A weekly or fortnightly rule starts on the first actual occurrence. Busy windows store times only. Use a separate row for each weekday.',
  )
const rule = z.strictObject({
  ...calendarFields,
  id: subjectId,
  origin: z.enum(['manual', 'photo', 'assistant', 'calendar']),
  updatedAt: at,
  calendarKey: string(64).optional(),
  calendarRevision: z.int().nonnegative().optional(),
  calendarChangedAt: at.optional(),
  restored: z.boolean().optional(),
})
const estimate = z.int().min(1).max(43200)
const remaining = z.int().min(0).max(43200)
const scope = {
  subjectId,
  title: string(140),
  type: z.enum(assessmentTypes),
  dueDate: date,
  dueTime: time.optional(),
  timezone: zone,
  topics: z.array(string(130)).max(80),
  criteria: z.array(string(260)).max(32),
  allowed: z.string().trim().max(350),
  source: z.string().trim().max(320),
  weights: z.array(z.strictObject({ topic: string(130), weight: z.number().positive().max(100) })).max(80),
  sourceId: string(64).optional(),
  sourceRevision: version.optional(),
  minutes: estimate,
  remaining,
  mockMinutes: z
    .int()
    .min(5)
    .max(maxPaperMinutes, 'Split longer assessments into sittings of up to 300 minutes.')
    .optional(),
  status: z.enum(['open', 'ready', 'done']),
  commitmentId: subjectId.optional(),
  assignmentId: subjectId.optional(),
}
const assessmentInput = z
  .strictObject(scope)
  .omit({ sourceRevision: true })
  .partial()
  .extend({
    id: subjectId.optional(),
    dueTime: time.nullish(),
    sourceId: string(64).nullish(),
    mockMinutes: scope.mockMinutes.nullish(),
    reportedSubmission: z.boolean().optional(),
    distinctTask: z
      .boolean()
      .optional()
      .describe('Only true if the learner confirms a similar task is separate.'),
  })
  .describe(
    'New targets require subjectId, type, title, dueDate and agreed minutes. Omit dueTime if unknown. On edit pass id and changed fields. Keep minutes as the original estimate. Update remaining only when the learner confirms the work left.',
  )
const assessment = z.strictObject({
  ...scope,
  id: subjectId,
  version,
  dueAt: at,
  submission: z.enum(['none', 'awaiting', 'reported', 'submitted', 'returned']),
  scopeChanged: z.boolean().optional(),
  restored: z.boolean().optional(),
  taskVersion: version.optional(),
})
const block = z.strictObject({
  id: subjectId,
  subjectId,
  assessmentId: subjectId,
  title: string(240),
  topic: string(130).optional(),
  date,
  minutes: z.int().positive().max(1440),
  stage: z.enum(studyStages),
  startAt: at.optional(),
  endAt: at.optional(),
  status: z.enum(['planned', 'done', 'missed']),
  restored: z.boolean().optional(),
})
const conflict = z.strictObject({
  assessmentId: subjectId,
  subjectId,
  missing: estimate,
  deadline: at,
  reason: string(350),
  suggestion: string(350),
  continuous: z.int().positive().max(maxPaperMinutes).optional(),
})

export const academicBackupSchema = z.strictObject({
  version,
  rules: z.array(rule).max(200),
  assessments: z.array(assessment).max(200),
  blocks: z.array(block).max(1500),
  conflicts: z.array(conflict).max(200),
})
const changes = z.strictObject({
  rules: z.array(ruleInput).max(80).optional(),
  removeRuleId: subjectId.optional(),
  exception: exception
    .extend({ ruleId: subjectId, restore: z.boolean().optional() })
    .optional()
    .describe(
      'Skip a single occurrence on its original date, move it with moveTo or undo the exception with restore.',
    ),
  snapshot: z
    .strictObject({
      calendar: string(80),
      ics: z.string().max(110000),
      timezone: zone.optional(),
      kind: z.enum(['busy', 'class', 'free', 'holiday']).default('busy'),
      subjectId: subjectId.optional(),
    })
    .optional()
    .describe(
      'Prefer importing an ICS file locally in the signed-in app. This is a snapshot. Use the same calendar label to refresh. Never include credentials.',
    ),
  uncertain: z
    .array(string(150))
    .max(10)
    .optional()
    .describe(
      'List only unclear times or dates for review. The learner may save the other confirmed entries.',
    ),
  assessment: assessmentInput.optional(),
  removeAssessmentId: subjectId.optional(),
  block: z
    .strictObject({
      id: subjectId,
      status: z.enum(['done', 'missed']),
      remaining: remaining.optional(),
    })
    .optional()
    .describe(
      'An explicit report about an existing reservation. Never subtract booked minutes from the work left.',
    ),
  rebalance: z
    .boolean()
    .optional()
    .describe(
      'Preview replacement of remaining reservations across courses. Always obtain approval of the moves.',
    ),
})
export const previewAcademicSchema = z.strictObject({
  version: z.int().nonnegative(),
  change: changes,
})
export const applyAcademicSchema = previewAcademicSchema.extend({
  previewId: string(96),
  operationId,
  confirm: z.literal(true),
})
export const academicReadSchema = z.strictObject({
  from: date.optional(),
  days: z.int().min(1).max(62).optional(),
  subjectId: subjectId.optional(),
  assessmentId: subjectId.optional(),
  rules: z
    .boolean()
    .optional()
    .describe('Include editable recurrence identifiers, local windows and exceptions.'),
})
export type AcademicProposal = z.infer<typeof previewAcademicSchema>
export type AcademicChange = AcademicProposal['change']
export type AssessmentEdit = NonNullable<AcademicChange['assessment']>
export type TimetableEdit = NonNullable<AcademicChange['rules']>[number]
export type Snapshot = NonNullable<AcademicChange['snapshot']>
export type AcademicRead = z.infer<typeof academicReadSchema>
