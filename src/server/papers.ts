import { paperBase } from '../domain/papers'
import { studyUpdate } from './sync'
import { commitChange } from './changes'
import {
  checkPersonalPaper,
  paperPracticeSchema,
  writtenPractice,
  type StoredOutline,
} from './personal-paper'
import { operationId, itemRef } from './contracts'
import { z } from 'zod'
import { matchesKey } from './marking'
import {
  paperSchema,
  starters,
  type Blueprint,
  type Draft,
  type Paper,
  type PaperReview,
  type Question,
  type Summary,
} from '../domain/papers'
import type { Work } from '../domain/types'
import { ensure, id, json, type Context } from './http'

// Keep worked solutions and keys out of the web bundle.
const sets: Record<keyof typeof starters, Question[]> = {
  moments: [
    {
      topic: 'Moments',
      kind: 'number',
      marks: 1,
      prompt: 'A mechanic pulls perpendicular to a 0.35 m spanner with 40 N. Give the moment in N m.',
      key: '14',
      explanation: 'Force × perpendicular distance gives 40 × 0.35 = 14 N m.',
    },
    {
      topic: 'Moments',
      kind: 'choice',
      marks: 1,
      prompt:
        'With the same pull and spanner, the angle between them falls from 90° to 30°. What happens to the moment?',
      choices: ['It halves', 'It doubles', 'It stays constant'],
      key: 'It halves',
      explanation: 'Only 40 sin(30°) = 20 N acts perpendicular to the handle. The new moment is 7 N m.',
    },
    {
      topic: 'Equilibrium',
      kind: 'written',
      marks: 2,
      prompt:
        'A 6 N weight hangs 0.4 m left of a pivot. Explain where a 12 N weight should hang to balance a light rod.',
      explanation:
        'Look for equal opposite moments. The left moment is 2.4 N m, so hang the weight 2.4 ÷ 12 = 0.2 m to the right.',
    },
  ],
  rates: [
    {
      topic: 'Unit rates',
      kind: 'number',
      marks: 1,
      prompt:
        'A printer produces 84 labels in 2 minutes 20 seconds. How many labels per minute at that rate?',
      key: '36',
      explanation: '140 seconds gives 84 ÷ 140 = 0.6 labels per second. Multiply by 60 to get 36.',
    },
    {
      topic: 'Percentages',
      kind: 'choice',
      marks: 1,
      prompt: 'Output rises from 50 labels to 65 in the same time. Find the percentage increase.',
      choices: ['15%', '23%', '30%'],
      key: '30%',
      explanation: 'Divide the extra 15 by the original 50. The result is 0.30 or 30%.',
    },
    {
      topic: 'Unit rates',
      kind: 'written',
      marks: 2,
      prompt:
        'A second printer takes 3 minutes to warm up, then prints 45 labels per minute. Can it finish 300 labels in 9 minutes? Explain.',
      explanation: 'Allow 6 minutes for printing. It produces 6 × 45 = 270 labels, leaving 30 unfinished.',
    },
  ],
  sources: [
    {
      topic: 'Evidence',
      kind: 'choice',
      marks: 1,
      prompt:
        'Fictional town notice, 1895: “Our new tram shall bring every household closer to market.” What does this directly show?',
      choices: ['A promise of improved access', 'A measured fall in fares', 'Universal tram use'],
      key: 'A promise of improved access',
      explanation: '“Shall” expresses an expectation. The notice gives no fares or passenger counts.',
    },
    {
      topic: 'Corroboration',
      kind: 'written',
      marks: 3,
      prompt:
        'A diary from 1896 says “I still walk. The tram costs half my lunch money.” Assess the town’s promise that the tram would help every household reach market. What further evidence would you seek?',
      explanation:
        'The diary suggests price limited access for one person. Avoid generalising from one account. Compare fares with local wage records and ridership by district.',
    },
  ],
}
type Row = {
  id: string
  blueprint: string
  key_origin: 'built-in' | 'assistant' | 'learner' | 'legacy'
  created: number
  started: number | null
  deadline: number | null
  sealed: number | null
  draft: string
  reviews: string
  version: number
}
const read = (row: Row): Blueprint & { outline?: StoredOutline } => JSON.parse(row.blueprint)
function summary(row: Row): Summary {
  const { id, created, started, deadline, sealed, version } = row
  const {
    subjectId,
    title,
    source,
    minutes,
    notesAllowed,
    questions,
    sections,
    paperKind,
    sourceId,
    personal,
    outline,
  } = read(row)
  return {
    id,
    keyOrigin: row.key_origin,
    created,
    started,
    deadline,
    sealed,
    version,
    subjectId,
    title,
    source,
    minutes,
    notesAllowed,
    sections,
    paperKind,
    sourceId,
    purpose: personal?.request.purpose,
    markingMaterial: personal?.request.furnished?.markingMaterial,
    conditions: outline?.conditions,
    count: questions.length,
    marks: questions.reduce((n, q) => n + q.marks, 0),
    topics: [...new Set(questions.map((q) => q.topic))],
  }
}

function mark(q: Question, answer: string) {
  if (q.kind === 'written') return { correct: null, explanation: q.explanation }
  return {
    correct: answer.trim() ? matchesKey(answer, q.key, q.kind === 'choice') : false,
    solution: q.key,
    explanation: q.explanation,
  }
}
function view(row: Row, now: number): Paper {
  const draft: Draft = JSON.parse(row.draft)
  const spec = read(row)
  const reviews: Record<string, PaperReview> = JSON.parse(row.reviews ?? '{}')
  return {
    ...summary(row),
    now,
    ...draft,
    questions:
      row.started === null
        ? []
        : spec.questions.map((q, i) => ({
            prompt: q.prompt,
            marks: q.marks,
            topic: q.topic,
            kind: q.kind,
            choices: q.kind === 'choice' ? q.choices : undefined,
            criterion: row.sealed === null ? undefined : q.criterion,
            linkedWork: row.sealed === null ? undefined : (spec.outline?.links[i] ?? undefined),
            review: row.sealed === null ? undefined : reviews[i],
            result: row.sealed === null ? undefined : mark(q, draft.answers[i]),
          })),
  }
}
export async function preparePaper(
  ctx: Context,
  input: unknown,
  origin: Row['key_origin'] = 'learner',
): Promise<Summary> {
  const spec = paperSchema.parse(input)
  const { db, user, now } = ctx
  const prior = await db
    .prepare('SELECT * FROM papers WHERE owner=? AND operation_id=?')
    .bind(user.id, spec.operationId)
    .first<Row>()
  if (prior) {
    ensure(
      JSON.stringify(paperSchema.parse(stripOutline(prior))) === JSON.stringify(spec),
      409,
      'That preparation ID was already used.',
    )
    return summary(prior)
  }
  const outline = await checkPersonalPaper(ctx, spec)
  if (spec.sourceId) {
    const reference = await db
      .prepare(
        `SELECT 1 AS present FROM subjects s,json_each(s.materials) m
     WHERE s.id=? AND s.owner=? AND json_extract(m.value,'$.id')=?`,
      )
      .bind(spec.subjectId, user.id, spec.sourceId)
      .first()
    ensure(reference, 400, 'Choose an approved source version for this subject.')
  }
  const blueprint = JSON.stringify({ ...spec, outline })
  ensure(
    new TextEncoder().encode(blueprint).length <= 140000,
    400,
    'Keep the paper under 140 kB. Preview each section before trying again.',
  )
  const draft = JSON.stringify({
    answers: spec.questions.map(() => ''),
    flags: spec.questions.map(() => false),
    current: 0,
  })
  await db.batch([
    db
      .prepare(
        `INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,draft,key_origin)
    SELECT ?,owner,id,?,?,?,?,? FROM subjects WHERE owner=? AND id=? AND archived=0
      AND (? IS NULL OR version=?)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM academic_plans ap,json_each(ap.state,'$.assessments') a
       WHERE ap.owner=subjects.owner AND json_extract(a.value,'$.id')=? AND json_extract(a.value,'$.version')=?))
    ON CONFLICT(owner,operation_id) DO NOTHING`,
      )
      .bind(
        id(),
        spec.operationId,
        blueprint,
        now,
        draft,
        origin,
        user.id,
        spec.subjectId,
        outline?.courseVersion ?? null,
        outline?.courseVersion ?? null,
        outline?.assessmentVersion ?? null,
        spec.personal?.request.assessmentId ?? null,
        outline?.assessmentVersion ?? null,
      ),
    studyUpdate(ctx, 'prepare_paper', origin === 'assistant' ? 'assistant' : 'dashboard'),
  ])
  const row = await db
    .prepare('SELECT * FROM papers WHERE owner=? AND operation_id=?')
    .bind(user.id, spec.operationId)
    .first<Row>()
  ensure(
    row,
    outline ? 409 : 404,
    outline ? 'The course changed. Review the paper plan again.' : 'Choose an active subject.',
  )
  ensure(row.blueprint === blueprint, 409, 'That preparation ID was already used.')
  return summary(row)
}
function stripOutline(row: Row) {
  const { outline: _, ...spec } = read(row)
  return spec
}
export async function runningPaper(ctx: Context) {
  return ctx.db
    .prepare(
      'SELECT id,deadline FROM papers WHERE owner=? AND started IS NOT NULL AND sealed IS NULL AND deadline>? ORDER BY deadline,id LIMIT 1',
    )
    .bind(ctx.user.id, ctx.now)
    .first<{ id: string; deadline: number }>()
}
async function expire({ db, user, now }: Context) {
  await db
    .prepare(
      'UPDATE papers SET sealed=deadline, version=version+1 WHERE owner=? AND sealed IS NULL AND deadline<=?',
    )
    .bind(user.id, now)
    .run()
}
async function rows(ctx: Context, started = false) {
  await expire(ctx)
  return (
    await ctx.db
      .prepare(
        'SELECT * FROM papers WHERE owner=? ' +
          (started ? 'AND started IS NOT NULL ORDER BY started,id' : 'ORDER BY created DESC,id'),
      )
      .bind(ctx.user.id)
      .all<Row>()
  ).results
}
export async function paperEvidence(ctx: Context): Promise<Work[]> {
  let through = 0
  return (await rows(ctx, true)).flatMap((row) => {
    const p = view(row, ctx.now)
    if (p.sealed === null)
      return [
        {
          id: p.id,
          paperId: p.id,
          paperDeadline: p.deadline,
          subjectId: p.subjectId,
          topic: 'Paper in progress',
          title: p.title,
          createdAt: p.started!,
          updatedAt: p.started!,
          version: p.version,
          source: p.source,
          kind: 'paper',
          mode: 'exam',
          host: 'grademy',
          timeKind: 'timed',
          minutes: 0,
          help: 'unknown',
          status: 'open',
          correct: null,
          marker: 'pending',
          prompt: 'Resume in History',
          answer: '',
          feedback: '',
        } satisfies Work,
      ]
    const end = p.sealed
    const minutes =
      p.deadline === null ? 0 : Math.max(0, Math.floor((end - Math.max(through, p.started!)) / 60000))
    if (p.deadline !== null) through = Math.max(through, end)
    return released(p, minutes)
  })
}

function released(p: Paper, minutes: number) {
  const end = p.sealed!
  return p.questions.map((q, i): Work => {
    const correct = q.result!.correct
    return {
      id: p.id + '-' + i,
      ...((p.sourceId || q.criterion || q.review) && {
        details: {
          sourceId: p.sourceId,
          criterion: q.criterion ?? q.review?.criterion,
          ...(q.review && {
            evaluation: [
              {
                criterion: q.review.criterion,
                result: q.review.result,
                evidence: q.review.evidence,
                next: q.review.next,
              },
            ],
          }),
        },
      }),
      relatedId: q.linkedWork,
      keyOrigin: q.kind === 'written' ? 'none' : p.keyOrigin,
      paperId: p.id,
      subjectId: p.subjectId,
      topic: q.topic,
      title: p.title + ' · Q' + (i + 1),
      createdAt: end,
      updatedAt: end,
      version: p.version,
      source: p.source,
      kind: 'paper',
      mode: 'exam',
      host: 'grademy',
      timeKind: 'timed',
      minutes: i === 0 ? minutes : 0,
      help: 'unknown',
      status: correct === null && !q.review ? 'review' : 'completed',
      correct: p.keyOrigin === 'built-in' ? correct : null,
      keyMatch: correct ?? undefined,
      marker: q.review?.author ?? (correct === null ? 'pending' : 'key'),
      prompt: q.prompt,
      choices: q.choices,
      answer: p.answers[i],
      next: q.review?.next,
      feedback: q.review
        ? q.review.evidence
        : correct === null
          ? 'Awaiting review'
          : correct
            ? 'Matches the paper key'
            : 'Does not match the paper key',
    }
  })
}

// Read exactly one owned, sealed question. Never serve a live prompt, answer or
// worked solution through MCP, even if a caller knows the paper ID and index.
export async function releasedQuestion(ctx: Context, id: string): Promise<Work> {
  const paperId = id.slice(0, 36)
  const index = Number(id.slice(37))
  await expire(ctx)
  const row = await ctx.db
    .prepare('SELECT * FROM papers WHERE id=? AND owner=? AND sealed IS NOT NULL AND started IS NOT NULL')
    .bind(paperId, ctx.user.id)
    .first<Row>()
  ensure(row, 404, 'Released question not found.')
  const paper = view(row, ctx.now)
  const question = released(paper, 0)[index]
  ensure(question && question.id === id, 404, 'Released question not found.')
  return { ...question, feedback: question.feedback + ' · ' + paper.questions[index].result!.explanation }
}

export const reviewQuestionSchema = z.strictObject({
  operationId,
  id: itemRef,
  version: z.int().positive(),
  criterion: z.string().trim().min(1).max(260),
  result: z.enum(['met', 'revise', 'unclear']),
  evidence: z.string().trim().min(1).max(800),
  next: z.string().trim().min(1).max(300).optional(),
})
export async function reviewPaperQuestion(
  ctx: Context,
  input: z.infer<typeof reviewQuestionSchema>,
  actor: 'assistant' | 'dashboard',
) {
  const stale = 'This review has changed. Reload the released question before continuing.'
  return commitChange(ctx, 'review_paper_question', actor, input, stale, async () => {
    const { id, version, operationId: _, ...judgement } = input
    const question = await releasedQuestion(ctx, id)
    ensure(
      question.status === 'review' &&
        question.marker === 'pending' &&
        question.paperId &&
        question.answer.trim(),
      409,
      'Choose an answered written question that is still awaiting review.',
    )
    ensure(version === question.version, 409, stale)
    ensure(
      !question.details?.criterion || question.details.criterion === judgement.criterion,
      400,
      'Use the exact criterion on this question.',
    )
    const index = Number(id.slice(37))
    const review: PaperReview = {
      ...judgement,
      author: actor === 'assistant' ? 'model' : 'self',
      at: ctx.now,
    }
    return {
      batch: [
        ctx.db
          .prepare(
            `UPDATE papers SET reviews=json_set(reviews,?,json(?)),version=version+1
      WHERE owner=? AND id=? AND sealed IS NOT NULL AND version=?`,
          )
          .bind('$."' + index + '"', JSON.stringify(review), ctx.user.id, question.paperId, version),
      ],
      receipt: { id, version: version + 1, savedAt: ctx.now, review, verified: false },
    }
  })
}
export async function prepareWrittenSet(ctx: Context, input: unknown) {
  const p = paperPracticeSchema.parse(input)
  const prior = await ctx.db
    .prepare('SELECT * FROM papers WHERE operation_id=? AND owner=?')
    .bind(p.operationId, ctx.user.id)
    .first<Row>()
  if (prior) {
    const spec = read(prior)
    ensure(
      spec.subjectId === p.subjectId && JSON.stringify(spec.personal) === JSON.stringify(p.personal),
      409,
      'That preparation ID was already used.',
    )
    return summary(prior)
  }
  return preparePaper(ctx, await writtenPractice(ctx, p))
}
const starterSchema = paperBase
  .pick({ operationId: true, subjectId: true, minutes: true, notesAllowed: true })
  .extend({ starter: z.enum(['moments', 'rates', 'sources']) })
const mutation = z.strictObject({
  version: z.int().positive(),
  answers: z.array(z.string().max(4000)).max(90),
  flags: z.array(z.boolean()).max(90),
  current: z.int().nonnegative(),
})
export async function papersRoute(request: Request, ctx: Context): Promise<Response> {
  const { pathname } = new URL(request.url)
  const { method } = request
  const active = await runningPaper(ctx)
  const lock = 'Return to your running paper. Other papers reopen after submission or expiry.'
  if (pathname === '/api/papers') {
    ensure(!active, 409, lock)
    if (method === 'GET') return json((await rows(ctx)).map(summary))
    ensure(method === 'POST', 405, 'Use POST to prepare a paper.')
    const input = await request.json()
    if (input && typeof input === 'object' && 'starter' in input) {
      const { starter, ...options } = starterSchema.parse(input)
      return json(
        await preparePaper(
          ctx,
          {
            ...options,
            title: starters[starter],
            source: 'grademy original',
            questions: sets[starter],
          },
          'built-in',
        ),
      )
    }
    return json(await preparePaper(ctx, input))
  }
  const match = /^\/api\/papers\/([a-f0-9-]{36})(?:\/(start|draft|submit))?$/.exec(pathname)
  ensure(match, 404, 'Paper not found.')
  const [, paperId, action] = match
  ensure(!active || active.id === paperId, 409, lock)
  ensure(method === (action ? 'POST' : 'GET'), 405, 'Method not allowed.')
  const { db, user, now } = ctx
  const load = async () => {
    const row = await db
      .prepare('SELECT * FROM papers WHERE id=? AND owner=?')
      .bind(paperId, user.id)
      .first<Row>()
    ensure(row, 404, 'Paper not found.')
    return row
  }
  await expire(ctx)
  let row = await load()
  if (action === 'start' && row.started === null) {
    const { untimed } = z.strictObject({ untimed: z.boolean().default(false) }).parse(await request.json())
    const minutes = read(row).minutes
    ensure(
      !untimed || read(row).personal?.request.purpose !== 'mock',
      400,
      'Use the agreed timer for this mock. For untimed practice prepare a separate set.',
    )
    await db.batch([
      db
        .prepare(
          `UPDATE papers SET started=?,deadline=?,version=version+1 WHERE id=? AND owner=? AND started IS NULL
            AND NOT EXISTS (SELECT 1 FROM papers other WHERE other.owner=papers.owner
              AND other.started IS NOT NULL AND other.sealed IS NULL AND other.deadline>?)
            AND (?=0 OR NOT EXISTS(SELECT 1 FROM effort_state e WHERE e.owner=papers.owner AND json_extract(e.timer,'$.activeSince') IS NOT NULL))`,
        )
        .bind(
          now,
          untimed || !minutes ? null : now + minutes * 60000,
          paperId,
          user.id,
          now,
          untimed ? 0 : minutes,
        ),
      studyUpdate(ctx, 'start_paper', 'dashboard'),
    ])
    row = await load()
    if (row.started === null) ensure(!(await runningPaper(ctx)), 409, lock)
    ensure(
      row.started !== null,
      409,
      'Pause your study timer before starting a timed paper. You can resume it after submission.',
    )
  }
  if (action === 'draft' || action === 'submit') {
    ensure(row.started !== null, 409, 'Start the paper first.')
    if (row.sealed === null) {
      const { version, ...draft } = mutation.parse(await request.json())
      ensure(
        new TextEncoder().encode(JSON.stringify(draft)).length <= 1450000,
        400,
        'Shorten the paper answers before saving.',
      )
      const qs = read(row).questions
      ensure(
        draft.answers.length === qs.length &&
          draft.flags.length === qs.length &&
          draft.current < qs.length &&
          qs.every(
            (q, i) => q.kind !== 'choice' || !draft.answers[i] || q.choices.includes(draft.answers[i]),
          ),
        400,
        'Check the answer list.',
      )
      const write = db
        .prepare(
          `UPDATE papers SET draft=?, sealed=?, version=version+1
        WHERE id=? AND owner=? AND version=? AND sealed IS NULL AND (deadline IS NULL OR deadline>?)`,
        )
        .bind(JSON.stringify(draft), action === 'submit' ? now : null, paperId, user.id, version, now)
      const result =
        action === 'submit'
          ? (await db.batch([write, studyUpdate(ctx, 'submit_paper', 'dashboard')]))[0]
          : await write.run()
      row = await load()
      ensure(
        result.meta.changes === 1 || row.sealed !== null,
        409,
        'A newer draft exists. Copy your changes before reloading.',
      )
    }
  }
  return json(view(row, now))
}
