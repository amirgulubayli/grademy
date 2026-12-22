import { z } from 'zod'
import { MODES } from '../domain/types'
import { string, version } from './identity'

export const operationId = z
  .string()
  .regex(/^[A-Za-z0-9_.:-]{8,128}$/)
  .describe('Unique per change. Reuse exactly for a network retry only.')
export const subjectId = z.string().uuid()
const calendar = z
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
  .refine((a) => new Set(a.map((s) => s.toLowerCase())).size === a.length, 'Use each topic once')
const help = z
  .enum(['independent', 'assisted', 'unknown'])
  .describe('Use independent only when explicitly established. Record any help already given.')
const minutes = z.number().int().min(0).max(720)
const timeKind = z.enum(['reported', 'estimated'])
const mode = z.enum(MODES)
export const visual = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('curve'),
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
  .object({ subjectId: subjectId.optional(), minutes: z.number().int().min(3).max(180).optional() })
  .strict()
export const course = z
  .object({
    operationId,
    id: subjectId.optional(),
    version: version.optional(),
    name: string(96),
    goal: text(600).default(''),
    topics: topics.default([]),
    source: text(1200).default(''),
    deadline: z.union([calendar, z.literal('')]).default(''),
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
    minutes: minutes.default(30),
    done: z.boolean().default(false),
  })
  .strict()
const base = {
  operationId,
  subjectId,
  topic: string(130),
  title: string(160),
  source: text(1200).default(''),
  mode,
}
export const activity = z
  .object({
    ...base,
    prompt: string(5000),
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
    kind: z.enum(['note', 'resource', 'lesson', 'check', 'graph']),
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
    visual: visual.optional(),
  })
  .strict()
export const submission = revise
  .extend({
    answer: string(5000),
    help: help.default('unknown'),
    minutes: minutes.default(0),
    timeKind: timeKind.default('estimated'),
  })
  .strict()
export const feedback = revise
  .extend({ feedback: string(2400), correct: z.boolean().nullable(), next: text(1500).default('') })
  .strict()
export const practice = z.object({ operationId, subjectId, topic: text(130).default('') }).strict()
export const filter = z
  .object({
    query: text(160).optional(),
    subjectId: subjectId.optional(),
    limit: z.number().int().min(1).max(50).default(12),
  })
  .strict()
export const workRef = z.object({ id: subjectId }).strict()
export const studySchemas = {
  save_course: course,
  save_commitment: commitment,
  issue_activity: activity,
  save_checkpoint: checkpoint,
  submit_attempt: submission,
  request_hint: revise.strict(),
  propose_assessment: feedback,
  record_study: record,
  start_practice: practice,
}
export type StudyAction = keyof typeof studySchemas
