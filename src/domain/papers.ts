import { z } from 'zod'

export const maxPaperMinutes = 300

const label = z.string().trim().min(1).max(160)
const distinct = (values: string[]) =>
  new Set(values.map((v) => v.normalize('NFKC').toLowerCase())).size === values.length
const common = {
  topic: label,
  criterion: z.string().trim().min(1).max(260).optional(),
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
  minutes: z.int().min(0).max(maxPaperMinutes),
})
export const testRequest = z.strictObject({
  purpose: z.enum(['diagnostic', 'repair', 'mock']),
  assessmentId: z.string().uuid().optional(),
  count: z.int().min(1).max(30).optional(),
  marks: z.int().min(1).max(900).optional(),
  minutes: z.int().min(0).max(maxPaperMinutes).optional(),
  formats: z
    .array(z.enum(['choice', 'number', 'written']))
    .min(1)
    .max(30)
    .optional()
    .describe('One format for the whole paper or one for every question, in order.'),
  notesAllowed: z.boolean().optional(),
  pastPaperRequested: z.boolean().optional(),
  furnished: z
    .strictObject({
      sourceId: z.string().uuid(),
      document: z.literal('question-paper'),
      permitted: z.literal(true),
      extent: z
        .enum(['whole', 'extract'])
        .optional()
        .describe('Use extract when only part of the paper is supplied.'),
      markingMaterial: z.enum(['provided', 'unavailable']),
    })
    .optional()
    .describe(
      'Only when the learner has supplied the actual question paper and confirmed permission. A syllabus alone is insufficient.',
    ),
})
export const planPaperSchema = testRequest.extend({ subjectId: z.string().uuid() })
export type TestRequest = z.infer<typeof testRequest>
export const paperBase = z.strictObject({
  operationId: label,
  subjectId: label,
  title: label,
  source: label,
  minutes: z.int().min(0).max(maxPaperMinutes).describe('Use zero for untimed practice'),
  notesAllowed: z.boolean(),
  sourceId: z
    .string()
    .regex(/^[0-9a-f-]{32,36}$/)
    .optional()
    .describe('Approved source version for this paper, if available.'),
  paperKind: z.enum(['original', 'provided', 'extract']).optional(),
  personal: z
    .strictObject({ request: testRequest, fingerprint: label })
    .optional()
    .describe('Return the unchanged personal field from get_paper_plan for a personalised assessment.'),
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
export type PaperReview = {
  criterion: string
  result: 'met' | 'revise' | 'unclear'
  evidence: string
  next?: string
  author: 'self' | 'model'
  at: number
}
export type Summary = Omit<Blueprint, 'operationId' | 'questions' | 'personal'> & {
  purpose?: TestRequest['purpose']
  conditions?: string
  markingMaterial?: 'provided' | 'unavailable'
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
      criterion?: string
      linkedWork?: string
      review?: PaperReview
      result?: { correct: boolean | null; solution?: string; explanation: string }
    }[]
  }
export const starters = {
  moments: 'Physics · Turning forces',
  rates: 'Maths · Rates and units',
  sources: 'History · Reading a source',
}
