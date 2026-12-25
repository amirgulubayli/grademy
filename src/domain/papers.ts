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
const section = z.strictObject({
  title: label,
  count: z.int().min(1).max(30),
  marks: z.int().min(1).max(900),
  minutes: z.int().min(0).max(300),
})
export const paperBase = z.strictObject({
  operationId: label,
  subjectId: label,
  title: label,
  source: label,
  minutes: z.int().min(0).max(300).describe('Use zero for untimed practice'),
  notesAllowed: z.boolean(),
  sourceId: z
    .string()
    .regex(/^[0-9a-f-]{32,36}$/)
    .optional()
    .describe('Approved source version for this paper, if available.'),
  paperKind: z.enum(['original', 'provided', 'extract']).optional(),
  sections: z.array(section).min(1).max(12).optional(),
  questions: z
    .array(question)
    .min(1)
    .max(90)
    .refine((q) => distinct(q.map((i) => i.prompt)), 'Repeated question'),
})
export const paperSchema = paperBase.superRefine(({ sections, questions, minutes }, ctx) => {
  if (!sections) {
    if (questions.length > 30)
      ctx.addIssue({
        code: 'custom',
        path: ['sections'],
        message: 'Split papers over 30 questions into named sections.',
      })
    return
  }
  let offset = 0,
    time = 0
  if (!distinct(sections.map((s) => s.title)))
    ctx.addIssue({ code: 'custom', path: ['sections'], message: 'Give each section a distinct name.' })
  for (const [i, s] of sections.entries()) {
    const rows = questions.slice(offset, offset + s.count)
    if (rows.length !== s.count || rows.reduce((n, q) => n + q.marks, 0) !== s.marks)
      ctx.addIssue({
        code: 'custom',
        path: ['sections', i],
        message: 'The question count or mark total is wrong.',
      })
    time += s.minutes
    offset += s.count
  }
  if (offset !== questions.length || time !== minutes)
    ctx.addIssue({
      code: 'custom',
      path: ['sections'],
      message: 'Cover every question once and allocate exactly the full time.',
    })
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
export function paperSections(p: Pick<Summary, 'sections'>) {
  let start = 0
  return (
    p.sections?.map((section) => {
      const row = { ...section, start, end: start + section.count }
      start = row.end
      return row
    }) ?? []
  )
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
