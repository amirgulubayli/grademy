import { ensure, id, ApiError, type Context } from './http'
import { digest } from './identity'
import { getSubject } from './records'
import { studySchemas, type StudyAction } from './contracts'
import { makePractice } from './practice'
import type { Work } from '../domain/types'
import type { z } from 'zod'

type Receipt = {
  id: string
  version: number
  savedAt: number
  correct?: boolean | null
  feedback?: string
  hint?: string
  status?: string
}
type Change = { statement: D1PreparedStatement; receipt: Receipt }
type Agent = { host: string; client: 'web' | 'mcp' }
const conflict =
  'This record changed on another device. Refresh to see the saved version before trying again.'
const normalise = (s: string) => s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en')
function matchesKey(answer: string, key: string) {
  const numeric = /^[+-]?(?:\d+\.?\d*|\.\d+)$/
  if (numeric.test(key) && numeric.test(answer))
    return Number.isFinite(Number(key)) && Number(key) === Number(answer)
  return normalise(answer) === normalise(key)
}
export async function change(
  ctx: Context,
  action: StudyAction,
  input: unknown,
  actor: Agent = { host: 'grademy', client: 'web' },
): Promise<Receipt> {
  ensure(Object.hasOwn(studySchemas, action), 404, 'Unknown study action.')
  const { db, user, now } = ctx
  const body = studySchemas[action].parse(input)
  const op = body.operationId
  const fingerprint = await digest(JSON.stringify([action, body, actor.client]))
  async function prior() {
    const row = await db
      .prepare('SELECT fingerprint,result FROM receipts WHERE owner=? AND operation_id=?')
      .bind(user.id, op)
      .first<{ fingerprint: string; result: string }>()
    if (!row) return null
    ensure(
      row.fingerprint === fingerprint,
      409,
      'This request identifier has already been used for a different change.',
    )
    return JSON.parse(row.result) as Receipt
  }
  const cached = await prior()
  if (cached) return cached
  try {
    const { statement, receipt } = await prepareChange(ctx, action, body, actor)
    // SQLite changes() refers to the previous write in this same atomic D1 batch.
    const [updated, recorded] = await db.batch([
      statement,
      db
        .prepare(
          'INSERT INTO receipts(owner,operation_id,fingerprint,result,created_at) SELECT ?,?,?,?,? WHERE changes()=1',
        )
        .bind(user.id, op, fingerprint, JSON.stringify(receipt), now),
    ])
    ensure(updated.meta.changes && recorded.meta.changes, 409, conflict)
    return receipt
  } catch (e) {
    const raced = await prior()
    if (raced) return raced
    if (String(e).includes('UNIQUE constraint failed: subjects.'))
      throw new ApiError(409, 'That subject already exists. Open it to edit the topics.')
    throw e
  }
}

async function prepareChange(
  ctx: Context,
  action: StudyAction,
  body: unknown,
  actor: Agent,
): Promise<Change> {
  const { db, user, now } = ctx,
    owner = user.id
  const build = (
    statement: D1PreparedStatement,
    rowId: string,
    version: number,
    extra: Partial<Receipt> = {},
  ): Change => ({
    statement,
    receipt: { id: rowId, version, savedAt: now, ...extra },
  })
  if (action === 'save_course') {
    const p = studySchemas.save_course.parse(body)
    ensure(Boolean(p.id) === Boolean(p.version), 400, 'To edit a subject, include its current version.')
    if (p.id) {
      const current = await getSubject(ctx, p.id)
      ensure(
        actor.client === 'web' || (p.archived === undefined && !current.archived),
        403,
        'Manage archived courses from Subjects.',
      )
      return build(
        db
          .prepare(
            'UPDATE subjects SET name=?,goal=?,source=?,topics=?,colour=?,deadline=?,archived=?,updated_at=?,version=version+1 WHERE owner=? AND id=? AND version=?',
          )
          .bind(
            p.name,
            p.goal,
            p.source,
            JSON.stringify(p.topics),
            p.colour ?? current.colour,
            p.deadline,
            Number(p.archived ?? current.archived),
            now,
            owner,
            p.id,
            p.version!,
          ),
        p.id,
        p.version! + 1,
      )
    }
    const count = Number(
      await db.prepare('SELECT COUNT(*) FROM subjects WHERE owner=?').bind(owner).first<number>('COUNT(*)'),
    )
    ensure(count < 100, 400, 'This account already has 100 subjects.')
    const key = id()
    return build(
      db
        .prepare(
          'INSERT INTO subjects (id,owner,name,goal,source,topics,colour,deadline,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        )
        .bind(
          key,
          owner,
          p.name,
          p.goal,
          p.source,
          JSON.stringify(p.topics),
          p.colour ?? count % 7,
          p.deadline,
          now,
          now,
        ),
      key,
      1,
    )
  }
  if (action === 'save_commitment') {
    const p = studySchemas.save_commitment.parse(body)
    ensure(Boolean(p.id) === Boolean(p.version), 400, 'To edit a deadline, include its current version.')
    ensure(!(await getSubject(ctx, p.subjectId)).archived, 409, 'Restore this subject first.')
    if (p.id)
      return build(
        db
          .prepare(
            'UPDATE commitments SET title=?,date=?,minutes=?,done=?,version=version+1 WHERE owner=? AND subject_id=? AND id=? AND version=?',
          )
          .bind(p.title, p.date, p.minutes, Number(p.done), owner, p.subjectId, p.id, p.version!),
        p.id,
        p.version! + 1,
      )
    const key = id()
    return build(
      db
        .prepare(
          'INSERT INTO commitments (id,owner,subject_id,title,date,minutes,done) VALUES(?,?,?,?,?,?,?)',
        )
        .bind(key, owner, p.subjectId, p.title, p.date, p.minutes, Number(p.done)),
      key,
      1,
    )
  }
  if (action === 'issue_activity' || action === 'record_study' || action === 'start_practice') {
    const detail = await newWork(ctx, action, body, actor)
    return build(
      db
        .prepare(
          `INSERT INTO work
      (id,owner,subject_id,topic,title,kind,mode,host,created_at,updated_at,source,minutes,time_kind,help,status,
       correct,marker,prompt,answer,feedback,choices,visual,next,answer_key,explanation,hint)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        )
        .bind(
          detail.id,
          owner,
          detail.subjectId,
          detail.topic,
          detail.title,
          detail.kind,
          detail.mode,
          detail.host,
          now,
          now,
          detail.source,
          detail.minutes,
          detail.timeKind,
          detail.help,
          detail.status,
          detail.correct === null ? null : Number(detail.correct),
          detail.marker,
          detail.prompt,
          detail.answer,
          detail.feedback,
          detail.choices ? JSON.stringify(detail.choices) : null,
          detail.visual ? JSON.stringify(detail.visual) : null,
          detail.next || '',
          detail.solution || null,
          detail.explanation || '',
          detail.hint || '',
        ),
      detail.id,
      1,
      { status: detail.status },
    )
  }
  const { id: key, version } = body as { id: string; version: number }
  const old = await db
    .prepare(
      'SELECT status,version,answer_key,explanation,hint,help,answer,choices,next,visual,marker FROM work WHERE id=? AND owner=?',
    )
    .bind(key, owner)
    .first<{
      status: string
      version: number
      answer_key: string | null
      explanation: string
      hint: string
      help: string
      answer: string
      choices: string | null
      next: string
      visual: string | null
      marker: string
    }>()
  ensure(old, 404, 'Activity not found.')
  ensure(old.version === version, 409, conflict)
  const where = ' WHERE owner=? AND id=? AND version=?'
  if (action === 'propose_assessment') {
    ensure(
      old.status === 'review' && !old.answer_key && old.marker === 'pending',
      409,
      'Only unmarked written attempts can receive a review.',
    )
    const p = studySchemas.propose_assessment.parse(body)
    return build(
      db
        .prepare(
          "UPDATE work SET correct=?,marker=?,feedback=?,next=?,status='completed',updated_at=?,version=version+1" +
            where,
        )
        .bind(
          p.correct === null ? null : Number(p.correct),
          actor.client === 'web' ? 'self' : 'model',
          p.feedback,
          p.next,
          now,
          owner,
          key,
          version,
        ),
      key,
      version + 1,
      { status: 'completed', correct: p.correct, feedback: p.feedback },
    )
  }
  ensure(old.status === 'open', 409, 'This answer was already submitted.')
  if (action === 'save_checkpoint') {
    const p = studySchemas.save_checkpoint.parse(body)
    if (p.visual) {
      ensure(old.visual, 400, 'This activity has no diagram.')
      const before = JSON.parse(old.visual)
      ensure(p.visual.kind === before.kind, 400, 'Diagram type changed.')
      if (old.answer_key)
        ensure(
          JSON.stringify(p.visual) === old.visual,
          400,
          'Keep the original diagram for a checked question.',
        )
    }
    return build(
      db
        .prepare('UPDATE work SET answer=?,help=?,next=?,visual=?,version=version+1,updated_at=?' + where)
        .bind(
          p.draft ?? old.answer,
          p.assisted ? 'assisted' : old.help,
          p.next ?? old.next,
          p.visual ? JSON.stringify(p.visual) : old.visual,
          now,
          owner,
          key,
          version,
        ),
      key,
      version + 1,
      { status: 'open' },
    )
  }
  if (action === 'request_hint') {
    const hint =
      old.hint ||
      'Identify the quantity or claim being asked for. Which one principle connects it to what you already know?'
    return build(
      db
        .prepare("UPDATE work SET help='assisted',hint_shown=1,version=version+1,updated_at=?" + where)
        .bind(now, owner, key, version),
      key,
      version + 1,
      { hint, status: 'open' },
    )
  }
  ensure(action === 'submit_attempt', 404, 'Unknown study action.')
  const p = studySchemas.submit_attempt.parse(body)
  if (old.choices)
    ensure(
      (JSON.parse(old.choices) as string[]).includes(p.answer),
      400,
      'Choose one of the supplied options.',
    )
  const correct = old.answer_key ? matchesKey(p.answer, old.answer_key) : null
  const help = old.help === 'assisted' ? 'assisted' : p.help
  const status = correct === null ? 'review' : 'completed'
  const feedback =
    correct === null
      ? 'Waiting for feedback.'
      : [
          correct ? 'Matches the stored key.' : 'The stored answer is ' + old.answer_key + '.',
          old.explanation,
        ]
          .filter(Boolean)
          .join(' ')
  return build(
    db
      .prepare(
        'UPDATE work SET answer=?,help=?,minutes=?,time_kind=?,status=?,marker=?,feedback=?,correct=?,version=version+1,updated_at=?' +
          where,
      )
      .bind(
        p.answer,
        help,
        p.minutes,
        p.timeKind,
        status,
        correct === null ? 'pending' : 'key',
        feedback,
        correct === null ? null : Number(correct),
        now,
        owner,
        key,
        version,
      ),
    key,
    version + 1,
    { correct, feedback, status },
  )
}

type NewWork = Work & { solution?: string; explanation?: string; hint?: string }
type Activity = z.infer<typeof studySchemas.issue_activity>
async function newWork(
  ctx: Context,
  action: 'record_study' | 'issue_activity' | 'start_practice',
  body: unknown,
  actor: Agent,
): Promise<NewWork> {
  const subject = await getSubject(ctx, (body as { subjectId: string }).subjectId)
  ensure(!subject.archived, 409, 'Restore this subject before adding more work.')
  const base = {
    id: id(),
    subjectId: subject.id,
    host: actor.host,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    version: 1,
  }
  if (action === 'record_study') {
    const p = studySchemas.record_study.parse(body)
    const assessed = p.kind === 'check' && p.correct !== undefined
    ensure(!assessed || !!p.answer, 400, 'Include the answer being reviewed.')
    return {
      ...base,
      topic: p.topic,
      title: p.title,
      kind: p.kind,
      mode: p.mode,
      source: p.source || subject.source,
      minutes: p.minutes,
      timeKind: p.timeKind,
      help: p.help,
      status: p.kind === 'check' && !assessed ? 'review' : 'completed',
      correct: assessed ? p.correct! : null,
      marker: assessed ? (actor.client === 'web' ? 'self' : 'model') : 'pending',
      prompt: p.prompt,
      answer: p.answer,
      feedback: p.feedback,
      visual: p.visual,
      next: p.next,
    }
  }
  let p: Activity
  if (action === 'start_practice') {
    const request = studySchemas.start_practice.parse(body)
    const generated = makePractice(subject, request.topic, crypto.getRandomValues(new Uint16Array(1))[0])
    ensure(
      generated,
      422,
      'No built-in check matches that topic. Use the suggested prompt in your AI for a tailored question.',
    )
    p = studySchemas.issue_activity.parse({
      ...generated,
      subjectId: subject.id,
      operationId: request.operationId,
      source: 'grademy original practice',
    })
  } else p = studySchemas.issue_activity.parse(body)
  if (p.choices) {
    ensure(
      new Set(p.choices.map(normalise)).size === p.choices.length,
      400,
      'Each option needs to be different.',
    )
    ensure(p.solution && p.choices.includes(p.solution), 400, 'Use one exact choice as the stored key.')
  }
  return {
    ...base,
    topic: p.topic,
    title: p.title,
    kind: p.visual ? 'graph' : 'check',
    mode: p.mode,
    source: p.source || subject.source,
    minutes: 0,
    timeKind: 'reported',
    help: 'unknown',
    status: 'open',
    correct: null,
    marker: 'pending',
    prompt: p.prompt,
    answer: '',
    feedback: '',
    choices: p.choices,
    visual: p.visual,
    solution: p.solution,
    hint: p.hint,
    explanation: p.explanation,
  }
}
