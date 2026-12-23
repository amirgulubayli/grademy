import { z } from 'zod'

const label = z.string().trim().min(1).max(160)
const distinct = (values: string[]) =>
  new Set(values.map((v) => v.normalize('NFKC').toLowerCase())).size === values.length
const common = {
  topic: label,
  prompt: z.string().trim().min(1).max(2000),
  marks: z.int().min(1).max(30),
  explanation: z.string().trim().min(1).max(2000),
}
const question = z
  .discriminatedUnion('kind', [
    z.strictObject({
      ...common,
      kind: z.literal('choice'),
      choices: z.array(label).min(2).max(6).refine(distinct),
      key: label,
    }),
    z.strictObject({
      ...common,
      kind: z.literal('number'),
      key: z
        .string()
        .trim()
        .regex(/^[+-]?\d{1,12}(?:\.\d{1,10})?$/),
    }),
    z.strictObject({ ...common, kind: z.literal('written') }),
  ])
  .refine((q) => q.kind !== 'choice' || q.choices.includes(q.key), 'Key must match a choice')
export const paperSchema = z.strictObject({
  operationId: label,
  subjectId: label,
  title: label,
  source: label,
  minutes: z.int().min(0).max(300).describe('Use zero for untimed practice'),
  notesAllowed: z.boolean(),
  questions: z
    .array(question)
    .min(1)
    .max(30)
    .refine((q) => distinct(q.map((i) => i.prompt)), 'Repeated question'),
})
export type Blueprint = z.infer<typeof paperSchema>
export type Question = Blueprint['questions'][number]
export type Draft = { answers: string[]; flags: boolean[]; current: number }
export type Summary = Omit<Blueprint, 'operationId' | 'questions'> & {
  id: string
  keyOrigin: 'built-in' | 'assistant' | 'learner' | 'legacy'
  created: number
  started: number | null
  deadline: number | null
  sealed: number | null
  version: number
  marks: number
  count: number
  topics: string[]
}
export type Paper = Summary &
  Draft & {
    now: number
    questions: {
      topic: string
      prompt: string
      marks: number
      kind: Question['kind']
      choices?: string[]
      result?: { correct: boolean | null; solution?: string; explanation: string }
    }[]
  }
export const starters = {
  moments: 'Physics · Turning forces',
  rates: 'Maths · Rates and units',
  sources: 'History · Reading a source',
}
