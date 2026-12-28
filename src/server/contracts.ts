import { taskNames } from '../domain/tutor'
import { z } from 'zod'
import { APPROACHES, LANGUAGE_FOCUS, MODES, METHODS, SIGNALS } from '../domain/types'
import { topicKey } from '../domain/evidence'
import { string, version } from './identity'

export const operationId = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{8,128}$/)
  .describe('Unique per change. Reuse exactly for a network retry only.')
export const subjectId = z.string().uuid()
export const approach = z
  .enum(APPROACHES)
  .describe(
    'Infer the skill from the goal. Language use, calculations, evidence and argument, practical performance or conceptual understanding. Omit if unclear.',
  )
export const languageFocus = z
  .enum(LANGUAGE_FOCUS)
  .describe('Only for language learning. The actual practice in this item, not a level or result.')
export const calendar = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) => Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    'Use a real calendar day',
  )
const text = (n: number) => z.string().trim().max(n)
const topics = z
  .array(string(130))
  .max(80)
  .refine((a) => new Set(a.map(topicKey)).size === a.length, 'Use each topic once')
const help = z
  .enum(['independent', 'assisted', 'unknown'])
  .describe('Use independent only when explicitly established. Record any help already given.')
const minutes = z.number().int().min(0).max(720)
const timeKind = z.enum(['reported', 'estimated'])
const mode = z.enum(MODES)
const seriesPoint = z.strictObject({ label: string(64), value: z.number().finite().min(-1e9).max(1e9) })
export const visual = z.discriminatedUnion('kind', [
  z
    .strictObject({
      kind: z.literal('series'),
      axis: string(64),
      measure: string(64),
      points: z.array(seriesPoint).min(2).max(24),
      selected: z.int().nonnegative().default(0),
    })
    .refine(
      (v) => v.selected < v.points.length && new Set(v.points.map((p) => p.label)).size === v.points.length,
      'Select an existing point and keep labels distinct.',
    ),
  z
    .object({
      kind: z.literal('curve'),
      step: z.number().min(0.1).max(1).optional(),
      a: z.number().min(-100).max(100),
      b: z.number().min(-100).max(100),
      c: z.number().min(-100).max(100),
      x: z.number().min(-100).max(100),
    })
    .strict(),
  z
    .object({
      kind: z.literal('lever'),
      force: z.number().positive().max(100000),
      distance: z.number().positive().max(10000),
      angle: z.number().min(0).max(180),
    })
    .strict(),
])
export const focus = z
  .object({
    subjectId: subjectId.optional(),
    topic: string(160)
      .optional()
      .describe('Use a known topic with its subjectId to focus on just that objective.'),
    minutes: z.number().int().min(3).max(180).optional(),
  })
  .strict()
export const course = z
  .object({
    operationId,
    id: subjectId.optional(),
    version: version.optional(),
    name: string(96),
    goal: text(600).optional(),
    topics: topics.optional(),
    source: text(1200).optional(),
    deadline: z.union([calendar, z.literal('')]).optional(),
    colour: z.number().int().min(0).max(6).optional(),
    archived: z.boolean().optional(),
  })
  .strict()
export const commitment = z
  .object({
    operationId,
    id: subjectId.optional(),
    version: version.optional(),
    subjectId,
    title: string(140),
    date: calendar,
    minutes: minutes.optional(),
    done: z.boolean().optional(),
    topic: text(130)
      .optional()
      .describe('Confirmed course topic. Omit to preserve on edit, or send an empty string to unlink.'),
  })
  .strict()
export const itemRef = z
  .string()
  .refine(
    (s) => subjectId.safeParse(s.slice(0, 36)).success && /^(?:-[0-9]|-[1-8][0-9])?$/.test(s.slice(36)),
    'Use a work ID or a submitted paper question ID.',
  )
const followup = {
  relatedId: itemRef
    .optional()
    .describe('ID of the previous attempt, lesson or released paper question on this topic.'),
  purpose: z.enum(['practice', 'recall', 'transfer']).optional(),
}
export const placementDetails = {
  confidence: z
    .enum(['sure', 'guess', 'unsure'])
    .optional()
    .describe(
      'Only when the learner volunteers confidence. Omit if unknown. A correct guess needs a fresh check.',
    ),
  response: z.enum(['skip', 'not-covered', 'inaccessible', 'disputed']).optional(),
  criterion: string(200)
    .optional()
    .describe('The single decision being practised, not a whole course judgement.'),
  parentId: subjectId
    .optional()
    .describe('The open question in this subject to return to after a prerequisite.'),
}
const placementLink = {
  criterion: placementDetails.criterion,
  parentId: placementDetails.parentId,
  placementVersion: z
    .int()
    .positive()
    .optional()
    .describe('Current active placement version to link this step with permission.'),
}
const base = {
  ...followup,
  ...placementLink,
  sourceId: z.string().min(1).max(64).optional().describe('ID of an approved source version in this course.'),
  task: z.enum(taskNames).optional(),
  operationId,
  subjectId,
  topic: string(130),
  title: string(160),
  source: text(1200).default(''),
  mode,
}
export const diagramState = { visual: visual.optional(), responses: z.array(text(700)).max(6).optional() }
export const calculation = z.strictObject({
  operation: z.enum(['difference', 'ratio', 'sum', 'mean', 'percent-change']),
  rows: z
    .array(z.strictObject({ label: string(54), value: z.int().min(-1000000).max(1000000) }))
    .min(2)
    .max(12),
  unit: text(30).default(''),
})
const rate = z.strictObject({
  label: string(54),
  count: z.int().min(0).max(1000000),
  total: z.int().min(1).max(1000000),
})
export const exampleSchema = z.strictObject({
  calculation: calculation.optional(),
  compareRates: z
    .array(rate)
    .length(2)
    .optional()
    .describe('Two labelled count/total pairs. Clearly label any hypothetical totals in the lesson.'),
})
export const criteria = z.array(string(200)).min(1).max(6)
export const evaluation = z
  .array(
    z.strictObject({
      criterion: string(200),
      result: z.enum(['met', 'revise', 'unclear']),
      evidence: string(500),
      next: text(300).optional(),
    }),
  )
  .min(1)
  .max(6)
export const steps = z.array(string(260)).min(1).max(6)
export const activity = z
  .object({
    ...base,
    languageFocus: languageFocus.optional(),
    prompt: string(5000),
    steps: steps.optional(),
    criteria: criteria.optional(),
    choices: z.array(string(300)).min(2).max(8).optional(),
    visual: visual.optional(),
    solution: string(300)
      .optional()
      .describe('Optional exact short answer or full matching choice. Do not include this in the question.'),
    hint: text(600).default(''),
    explanation: text(1800).default(''),
  })
  .strict()
export const record = z
  .object({
    ...base,
    languageFocus: languageFocus.optional(),
    confidence: placementDetails.confidence,
    kind: z.enum(['note', 'resource', 'lesson', 'check', 'graph']),
    teachingMethod: z
      .enum(METHODS)
      .optional()
      .describe('Lessons only. The main method actually used with the learner. Omit if unknown.'),
    prompt: string(5000),
    answer: text(5000).default(''),
    feedback: text(2400).default(''),
    help: help.default('unknown'),
    next: text(1500).default(''),
    minutes: minutes.default(0),
    timeKind: timeKind.default('estimated'),
    correct: z.boolean().optional(),
    visual: visual.optional(),
  })
  .strict()
export const revise = z.object({ operationId, id: subjectId, version })
export const checkpoint = revise
  .extend({
    draft: text(5000).optional(),
    assisted: z.boolean().optional(),
    next: text(1500).optional(),
    ...diagramState,
  })
  .strict()
export const submission = revise
  .extend({
    answer: string(5000),
    confidence: placementDetails.confidence,
    ...diagramState,
    help: help.default('unknown'),
    minutes: minutes.default(0),
    timeKind: timeKind.default('estimated'),
  })
  .strict()
export const feedback = revise
  .extend({
    evaluation: evaluation.optional(),
    feedback: string(2400),
    correct: z.boolean().nullable(),
    next: text(1500).default(''),
  })
  .strict()
export const practice = z.object({ operationId, subjectId, topic: text(130).default('') }).strict()
export const filter = z
  .object({
    query: text(160).optional(),
    subjectId: subjectId.optional(),
    limit: z.number().int().min(1).max(50).default(12),
  })
  .strict()
export const workRef = z.object({ id: itemRef }).strict()
export const studySchemas = {
  save_course: course.partial({ name: true }).extend({
    approach: approach
      .optional()
      .describe(
        'For a new course only. Apply this approach to its starting topics. Use preview_course_update for individual changes.',
      ),
    coreTopics: topics
      .optional()
      .describe(
        'New course only. A few confirmed topics that are especially useful for the goal. Use exact topic labels, never invented exam weights.',
      ),
  }),
  save_commitment: commitment.partial({ title: true, date: true }).extend({
    classCheckIn: z
      .strictObject({ id: string(100), revision: z.int().min(0) })
      .optional()
      .describe(
        'For new homework confirmed in a class follow-up only. Use the current check-in id and revision to resolve that class when the task saves.',
      ),
  }),
  issue_activity: activity,
  issue_calculation: z.strictObject({ ...base, calculation }),
  save_checkpoint: checkpoint,
  submit_attempt: submission,
  request_hint: revise
    .extend({
      ...diagramState,
      assisted: z.boolean().optional(),
      draft: text(5000).optional().describe('Learner’s current working before this hint, if shared.'),
    })
    .strict(),
  reflect_on_work: revise
    .extend({
      step: text(160)
        .optional()
        .describe(
          'Optional single step the learner agreed to keep, e.g. choosing the original price. No transcript, personal details or instructions.',
        ),
      signal: z
        .enum(SIGNALS)
        .nullable()
        .describe(
          'Save only explicit learner feedback with permission. start = unsure how to begin, pace = lost the steps, why = unclear reason, choose = unsure which method, remember = forgets later, clearer = explanation helped, stretch = harder task. Null clears it.',
        ),
    })
    .strict(),
  correct_result: revise.extend({ reason: string(1200), correct: z.boolean().nullable() }).strict(),
  propose_assessment: feedback,
  record_study: record,
  start_practice: practice.extend({ ...followup, ...placementLink }),
}
export type StudyAction = keyof typeof studySchemas
