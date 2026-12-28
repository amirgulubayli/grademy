import { calculationItem } from './calculations'
import { byName, canonicalTopic } from '../domain/course'
import { flatEdit, newObjective, validateCourse } from './outline'
import { studyUpdate } from './sync'
import { attachPlacement } from './placement'
import { activityTimeVersion, reportedWorkOverlap } from './effort'
import { classHomeworkWrites } from './checkins'
import { classCheckInChanged } from '../domain/checkins'
import { ensure, id, ApiError, type Context } from './http'
import { digest } from './identity'
import { getSubject, getWork } from './records'
import { matchesKey, normalise, quantityKey } from './marking'
import { topicKey, itemKey, familyKey } from '../domain/evidence'
import { studySchemas, type StudyAction } from './contracts'
import { makePractice } from './practice'
import type { Work, WorkDetails, Reflection } from '../domain/types'
import { canReflect } from '../domain/teaching'
import type { z } from 'zod'

type Receipt = {
  id: string
  version: number
  savedAt: number
  correct?: boolean | null
  feedback?: string
  hint?: string
  status?: string
  keyOrigin?: Work['keyOrigin']
  independent?: boolean
  verified?: boolean
  keyMatch?: boolean
  languageReview?: Pick<WorkDetails, 'languageFocus' | 'criteria'>
  placementVersion?: number
}
type Change = {
  statement: D1PreparedStatement
  receipt: Receipt
  attachment?: D1PreparedStatement | D1PreparedStatement[]
}
type Agent = { host: string; client: 'web' | 'mcp' }
const conflict =
  'This record changed on another device. Refresh to see the saved version before trying again.'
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
  async function prior(): Promise<Receipt | null> {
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
    const result = JSON.parse(row.result) as Receipt
    // Older receipts have no evidence of how the key was produced.
    if (action === 'submit_attempt' && typeof result.correct === 'boolean' && result.verified === undefined)
      return { ...result, correct: null, keyMatch: result.correct, keyOrigin: 'legacy', verified: false }
    return result
  }
  const cached = await prior()
  if (cached) return cached
  try {
    const time = body as { minutes?: number; timeKind?: string }
    const effortVersion =
      (action === 'record_study' || action === 'submit_attempt') &&
      time.timeKind === 'reported' &&
      time.minutes
        ? await activityTimeVersion(ctx, time.minutes)
        : null
    const { statement, receipt, attachment } = await prepareChange(ctx, action, body, actor)
    // SQLite changes() refers to the previous write in this same atomic D1 batch.
    // A lost placement or class check-in race must also roll back its study write.
    const writes = await db.batch([
      statement,
      ...(attachment ? (Array.isArray(attachment) ? attachment : [attachment]) : []),
      db
        .prepare(
          `INSERT INTO receipts(owner,operation_id,fingerprint,result,created_at) VALUES(?,?,?,CASE WHEN changes()=1
            AND (? IS NULL OR coalesce((SELECT version FROM effort_state WHERE owner=?),0)=?)
            AND (? IS NULL OR NOT EXISTS(${reportedWorkOverlap}))
            AND NOT EXISTS (SELECT 1 FROM papers WHERE owner=? AND sealed IS NULL AND deadline>?) THEN ? END,?)`,
        )
        .bind(
          user.id,
          op,
          fingerprint,
          effortVersion,
          user.id,
          effortVersion,
          effortVersion,
          user.id,
          receipt.id,
          now - (time.minutes ?? 0) * 60000,
          now,
          user.id,
          now,
          JSON.stringify(receipt),
          now,
        ),
      studyUpdate(ctx, action, actor.client === 'mcp' ? 'assistant' : 'dashboard'),
    ])
    ensure(writes[0].meta.changes && writes.at(-2)?.meta.changes, 409, conflict)
    return receipt
  } catch (e) {
    const raced = await prior()
    if (raced) return raced
    if (String(e).includes('receipts.result'))
      throw new ApiError(409, 'classCheckIn' in body && body.classCheckIn ? classCheckInChanged : conflict)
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
      ensure(
        !p.approach && !p.coreTopics,
        400,
        'Preview changes to existing objectives with preview_course_update.',
      )
      const current = await getSubject(ctx, p.id)
      ensure(
        actor.client === 'web' || (p.archived === undefined && !current.archived),
        403,
        'Manage archived courses from Subjects.',
      )
      ensure(
        !p.topics || current.topics.length <= 80,
        409,
        'Use a reviewed course update to change a large outline.',
      )
      const outline = p.topics ? flatEdit(current.outline ?? [], p.topics) : (current.outline ?? [])
      validateCourse(outline, current.materials ?? [])
      return build(
        db
          .prepare(
            'UPDATE subjects SET name=?,goal=?,source=?,topics=?,outline=?,colour=?,deadline=?,archived=?,updated_at=?,version=version+1 WHERE owner=? AND id=? AND version=?',
          )
          .bind(
            p.name ?? current.name,
            p.goal ?? current.goal,
            p.source ?? current.source,
            JSON.stringify((p.topics ?? current.topics).slice(0, 80)),
            JSON.stringify(outline),
            p.colour ?? current.colour,
            p.deadline ?? current.deadline,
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
    ensure(p.name, 400, 'Include a name for the new subject.')
    const priority = new Set(p.coreTopics?.map(topicKey))
    const outline = (p.topics ?? []).map((name) => ({
      ...newObjective(name),
      ...(p.approach && { approach: p.approach }),
      ...(priority.has(topicKey(name)) && { core: true }),
    }))
    ensure(!p.approach || outline.length, 400, 'Include a topic to practise with this approach.')
    ensure(
      outline.filter((row) => row.core).length === priority.size,
      400,
      'Choose priority topics from the agreed outline.',
    )
    validateCourse(outline, [])
    const count = Number(
      await db.prepare('SELECT COUNT(*) FROM subjects WHERE owner=?').bind(owner).first<number>('COUNT(*)'),
    )
    ensure(count < 100, 400, 'This account already has 100 subjects.')
    const key = id()
    return build(
      db
        .prepare(
          'INSERT INTO subjects (id,owner,name,goal,source,topics,outline,colour,deadline,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)',
        )
        .bind(
          key,
          owner,
          p.name,
          p.goal ?? '',
          p.source ?? '',
          JSON.stringify(p.topics ?? []),
          JSON.stringify(outline),
          p.colour ?? count % 7,
          p.deadline ?? '',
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
    ensure(!p.classCheckIn || !p.id, 400, 'Only new homework can resolve a class check-in.')
    const subject = await getSubject(ctx, p.subjectId)
    ensure(!subject.archived, 409, 'Restore this subject first.')
    const topic = p.topic
      ? subject.topics.find((t) => topicKey(t) === topicKey(canonicalTopic(subject, p.topic!)))
      : p.topic
    ensure(!p.topic || topic, 400, 'Choose an existing topic for this assignment.')
    if (p.id)
      return build(
        db
          .prepare(
            'UPDATE commitments SET title=COALESCE(?,title),date=COALESCE(?,date),minutes=COALESCE(?,minutes),done=COALESCE(?,done),topic=COALESCE(?,topic),version=version+1 WHERE owner=? AND subject_id=? AND id=? AND version=?',
          )
          .bind(
            p.title ?? null,
            p.date ?? null,
            p.minutes ?? null,
            p.done === undefined ? null : Number(p.done),
            topic ?? null,
            owner,
            p.subjectId,
            p.id,
            p.version!,
          ),
        p.id,
        p.version! + 1,
      )
    ensure(p.title && p.date, 400, 'Include a task and date for the new deadline.')
    const key = id()
    const task = build(
      db
        .prepare(
          'INSERT INTO commitments (id,owner,subject_id,title,date,minutes,done,topic) VALUES(?,?,?,?,?,?,?,?)',
        )
        .bind(
          key,
          owner,
          p.subjectId,
          p.title,
          p.date,
          p.minutes ?? 30,
          Number(p.done ?? false),
          topic ?? '',
        ),
      key,
      1,
    )
    if (p.classCheckIn) task.attachment = await classHomeworkWrites(ctx, p.subjectId, p.classCheckIn)
    return task
  }
  if (
    action === 'issue_activity' ||
    action === 'issue_calculation' ||
    action === 'record_study' ||
    action === 'start_practice'
  ) {
    const detail = await newWork(ctx, action, body, actor)
    const target = (body as { placementVersion?: number }).placementVersion
    ensure(
      !target || ctx.options?.placement !== false,
      409,
      'Lesson placement is paused. Your saved work remains available.',
    )
    const attachment = target
      ? await attachPlacement(ctx, detail, target, actor.client === 'mcp' ? 'assistant' : 'dashboard')
      : undefined
    const prepared = build(
      db
        .prepare(
          `INSERT INTO work
      (id,owner,subject_id,topic,title,kind,mode,host,created_at,updated_at,source,minutes,time_kind,help,status,
       correct,marker,prompt,answer,feedback,choices,visual,next,answer_key,explanation,hint,key_origin,purpose,related_id,teaching_method,details)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
        CASE WHEN ? IN ('computed','built-in') AND EXISTS(
          SELECT 1 FROM work WHERE owner=? AND subject_id=? AND prompt=? AND kind IN ('lesson','check','graph'))
        THEN json_set(COALESCE(?, '{}'),'$.rehearsal',json('true')) ELSE ? END)`,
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
          detail.keyOrigin ?? 'none',
          detail.purpose ?? 'practice',
          detail.relatedId ?? null,
          detail.teachingMethod ?? null,
          detail.keyOrigin ?? 'none',
          owner,
          detail.subjectId,
          detail.prompt,
          detail.details ? JSON.stringify(detail.details) : null,
          detail.details ? JSON.stringify(detail.details) : null,
        ),
      detail.id,
      1,
      { status: detail.status, keyOrigin: detail.keyOrigin, ...(target && { placementVersion: target + 1 }) },
    )
    return { ...prepared, attachment }
  }
  const { id: key, version } = body as { id: string; version: number }
  const old = await db
    .prepare(
      'SELECT status,version,answer_key,explanation,hint,help,answer,choices,next,visual,marker,kind,key_origin,first_answer,first_help,first_at,reflection,details FROM work WHERE id=? AND owner=?',
    )
    .bind(key, owner)
    .first<{
      status: Work['status']
      details: string | null
      reflection: string | null
      kind: Work['kind']
      key_origin: NonNullable<Work['keyOrigin']>
      first_answer: string
      first_help: Work['help']
      first_at: number | null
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
  const details: NonNullable<Work['details']> = old.details ? JSON.parse(old.details) : {}
  const where = ' WHERE owner=? AND id=? AND version=?'
  if (action === 'reflect_on_work') {
    ensure(
      canReflect({ ...old, keyOrigin: old.key_origin }),
      409,
      'Choose a finished lesson, question or diagram.',
    )
    const prior: Reflection | null = old.reflection ? JSON.parse(old.reflection) : null
    ensure(
      actor.client === 'web' || prior?.via !== 'learner',
      403,
      'Change feedback you entered yourself in History.',
    )
    const { signal, step } = studySchemas.reflect_on_work.parse(body)
    ensure(
      !step || (signal !== null && !/[\r\n]/.test(step)),
      400,
      'Save one short step with the feedback, or omit the step to clear it.',
    )
    const reflection: Reflection | null =
      signal === null
        ? null
        : {
            signal,
            ...(step && { step }),
            via: actor.client === 'web' ? 'learner' : 'assistant',
            at: now,
          }
    // No updated_at write. Reporting a difficulty is neither a study session
    // nor a new exposure. Receipts store no copy of a cleared response.
    return build(
      db
        .prepare('UPDATE work SET reflection=?,version=version+1' + where)
        .bind(reflection ? JSON.stringify(reflection) : null, owner, key, version),
      key,
      version + 1,
      { status: old.status },
    )
  }
  if (action === 'correct_result') {
    ensure(actor.client === 'web', 403, 'Make corrections in History.')
    ensure(
      old.status === 'completed' && (old.kind === 'check' || old.kind === 'graph') && !!old.answer,
      409,
      'Choose a submitted check.',
    )
    const p = studySchemas.correct_result.parse(body)
    // Keep the original feedback and study time. A personal correction can withdraw
    // credit but can never certify the learner's answer or turn it into a new session.
    return build(
      db
        .prepare("UPDATE work SET correction=?,marker='self',correct=?,version=version+1" + where)
        .bind(p.reason, p.correct === null ? null : Number(p.correct), owner, key, version),
      key,
      version + 1,
      { status: 'completed', correct: p.correct, feedback: p.reason, verified: false },
    )
  }
  if (action === 'propose_assessment') {
    ensure(
      old.status === 'review' && old.marker === 'pending',
      409,
      'Only unmarked written attempts can receive a review.',
    )
    const p = studySchemas.propose_assessment.parse(body)
    if (p.evaluation || (details.criteria && actor.client === 'mcp')) {
      const results = p.evaluation ?? []
      ensure(
        details.criteria &&
          results.length === details.criteria.length &&
          details.criteria.every((c) => results.some((r) => r.criterion === c)),
        400,
        'Review each named criterion exactly once.',
      )
      details.evaluation = results
      if ((details.languageFocus || details.languageReview) && actor.client === 'mcp')
        ensure(
          p.correct === null ||
            (p.correct
              ? results.every((r) => r.result === 'met')
              : results.some((r) => r.result === 'revise')),
          400,
          'Make the provisional feedback agree with the criteria. Use null when unsure.',
        )
    }
    // A review changes the judgement. Keep the time of the learner's answer
    // so a later review cannot move a reported period into a new session.
    return build(
      db
        .prepare(
          "UPDATE work SET correct=?,marker=?,feedback=?,next=?,details=?,status='completed',version=version+1" +
            where,
        )
        .bind(
          p.correct === null ? null : Number(p.correct),
          actor.client === 'web' ? 'self' : 'model',
          p.feedback,
          p.next,
          JSON.stringify(details),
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
  // Preserve one deliberate first effort, not a log of every keystroke.
  // The version guard keeps the snapshot, hint and final answer in the same write.
  const snapshot = (draft: string, help: string) => {
    if (old.first_answer) return [old.first_answer, old.first_help, old.first_at] as const
    if (old.answer.trim()) return [old.answer, old.help, now] as const
    return draft.trim() ? ([draft, help, now] as const) : (['', 'unknown', null] as const)
  }
  const progress = body as { responses?: string[]; visual?: Work['visual'] }
  if (progress.responses) {
    ensure(
      details.steps && details.steps.length === progress.responses.length,
      400,
      'Supply one response per step, using empty text for an unfinished part.',
    )
    details.responses = progress.responses
  }
  const visual = progress.visual
  if (visual) {
    ensure(old.visual, 400, 'This activity has no diagram.')
    const before = JSON.parse(old.visual) as NonNullable<Work['visual']>
    ensure(before.kind === visual.kind, 400, 'Diagram type changed.')
    if (old.answer_key)
      ensure(JSON.stringify(visual) === old.visual, 400, 'Keep the original diagram for a checked question.')
    if (visual.kind === 'series')
      ensure(
        JSON.stringify({ ...visual, selected: 0 }) === JSON.stringify({ ...before, selected: 0 }),
        400,
        'Only the highlighted point can change.',
      )
    details.originalVisual ??= before
  }
  const stepDraft = progress.responses?.filter(Boolean).join('\n') ?? ''
  if (action === 'submit_attempt' || action === 'request_hint') delete details.response
  if (action === 'submit_attempt') {
    const confidence = studySchemas.submit_attempt.parse(body).confidence
    if (confidence) details.confidence = confidence
  }
  const state = [JSON.stringify(details), visual ? JSON.stringify(visual) : old.visual] as const
  const firstFields = 'details=?,visual=?,first_answer=?,first_help=?,first_at=?,'
  if (action === 'save_checkpoint') {
    const p = studySchemas.save_checkpoint.parse(body)
    return build(
      db
        .prepare(
          'UPDATE work SET ' + firstFields + 'answer=?,help=?,next=?,version=version+1,updated_at=?' + where,
        )
        .bind(
          ...state,
          ...snapshot(p.draft || stepDraft, p.assisted ? 'assisted' : old.help),
          p.draft ?? old.answer,
          p.assisted ? 'assisted' : old.help,
          p.next ?? old.next,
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
    const input = studySchemas.request_hint.parse(body)
    const draft = input.draft ?? old.answer
    const hint =
      old.hint ||
      (details.languageFocus || details.languageReview
        ? 'Who are you talking to, and what do you want them to understand? Start with the simplest phrase you know.'
        : 'What do you need to work out or show? Start with one thing you know.')
    return build(
      db
        .prepare(
          'UPDATE work SET ' +
            firstFields +
            "answer=?,help='assisted',hint_shown=1,hint=?,version=version+1,updated_at=?" +
            where,
        )
        .bind(
          ...state,
          ...snapshot(draft || stepDraft, input.assisted ? 'assisted' : old.help),
          draft,
          hint,
          now,
          owner,
          key,
          version,
        ),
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
  const match = old.answer_key ? matchesKey(p.answer, old.answer_key, !!old.choices) : null
  // Older clients may send a single model phrase for an open question.
  // Different wording cannot diagnose an error. Route it to review instead.
  const alternative =
    match === false &&
    !old.choices &&
    old.key_origin === 'assistant' &&
    !!old.answer_key &&
    !quantityKey(old.answer_key)
  const correct = alternative ? null : match
  const help = old.help === 'assisted' ? 'assisted' : p.help
  const status = correct === null ? 'review' : 'completed'
  const verified = correct !== null && (old.key_origin === 'built-in' || old.key_origin === 'computed')
  const feedback =
    correct === null
      ? alternative
        ? 'The wording differs from the example. Check the meaning before marking this answer.'
        : old.answer_key
          ? 'Please check the method and units. This answer needs a review.'
          : 'Waiting for feedback.'
      : !correct && details.confidence === 'sure'
        ? 'Tell me which step led to this answer. We can compare it with a different example.'
        : [
            verified ? '' : 'Provisional comparison. Confirm the key and reasoning before using this result.',
            correct ? 'Matches the stored key.' : 'The stored answer is ' + old.answer_key + '.',
            old.explanation,
          ]
            .filter(Boolean)
            .join(' ')
  return build(
    db
      .prepare(
        'UPDATE work SET ' +
          firstFields +
          'answer=?,help=?,minutes=?,time_kind=?,status=?,marker=?,feedback=?,correct=?,version=version+1,updated_at=?' +
          where,
      )
      .bind(
        ...state,
        ...snapshot(stepDraft || p.answer, help),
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
    {
      correct: verified ? correct : null,
      keyMatch: correct ?? undefined,
      ...(status === 'review' && actor.client === 'mcp' && (details.languageFocus || details.languageReview)
        ? { languageReview: { languageFocus: details.languageFocus, criteria: details.criteria } }
        : {}),
      feedback,
      status,
      keyOrigin: old.key_origin,
      independent: verified && help === 'independent' && !details.rehearsal && details.confidence !== 'guess',
      verified,
    },
  )
}

type NewWork = Work & { solution?: string; explanation?: string; hint?: string }
type Activity = z.infer<typeof studySchemas.issue_activity>
// The availability probe and issuance use the same seed and filter. Never return a key from a probe.
export async function quickCheck(
  ctx: Context,
  request: z.infer<typeof studySchemas.start_practice>,
  savedSubject?: import('../domain/types').Subject,
  savedPrevious?: Work,
) {
  if (ctx.options?.catalogue === false) return null
  const subject = savedSubject ?? (await getSubject(ctx, request.subjectId))
  const previous = savedPrevious ?? (request.relatedId ? await getWork(ctx, request.relatedId) : undefined)
  if (
    subject.archived ||
    (previous &&
      (previous.status === 'open' ||
        previous.subjectId !== subject.id ||
        (request.topic && topicKey(previous.topic) !== topicKey(request.topic))))
  )
    return null
  const topic = request.topic || previous?.topic || ''
  const seed = [...request.operationId].reduce((i, c) => (i * 31 + c.charCodeAt(0)) & 65535, 0)
  const recent = (
    await ctx.db
      .prepare(
        "SELECT topic,prompt FROM work WHERE owner=? AND subject_id=? AND kind IN ('check','graph','lesson') ORDER BY updated_at DESC LIMIT 120",
      )
      .bind(ctx.user.id, subject.id)
      .all<{ topic: string; prompt: string }>()
  ).results
  const seen = new Set(recent.map(itemKey))
  if (previous) seen.add(itemKey(previous))
  const transfer = request.purpose === 'transfer'
  let generated: ReturnType<typeof makePractice> = null
  for (let i = 0; i < 24; i++) {
    const candidate = makePractice(subject, topic, seed + i, transfer)
    if (!candidate) break
    if (previous && topicKey(candidate.topic) !== topicKey(previous.topic)) continue
    if (seen.has(itemKey(candidate))) continue
    if (transfer && previous && familyKey(previous) === familyKey(candidate)) continue
    generated = candidate
    break
  }

  return generated
}

async function newWork(
  ctx: Context,
  action: 'record_study' | 'issue_activity' | 'issue_calculation' | 'start_practice',
  body: unknown,
  actor: Agent,
): Promise<NewWork> {
  const subject = await getSubject(ctx, (body as { subjectId: string }).subjectId)
  ensure(!subject.archived, 409, 'Restore this subject before adding more work.')
  const link = body as {
    parentId?: string
    criterion?: string
    confidence?: NonNullable<Work['details']>['confidence']
    relatedId?: string
    purpose?: Work['purpose']
    topic?: string
    sourceId?: string
    task?: import('../domain/tutor').Task
    languageFocus?: import('../domain/types').LanguageFocus
  }
  const ref = link.sourceId ? subject.materials?.find((r) => r.id === link.sourceId) : undefined
  ensure(!link.sourceId || ref, 400, 'Choose an approved source version in this subject.')
  const reference = ref ? [ref.title, ref.edition, ref.location].filter(Boolean).join(' · ') : ''
  const previous = link.relatedId ? await getWork(ctx, link.relatedId) : undefined
  if (link.parentId) {
    const parent = await getWork(ctx, link.parentId)
    ensure(
      parent.subjectId === subject.id &&
        parent.status === 'open' &&
        !parent.details?.response &&
        !parent.paperId,
      409,
      'Choose an open question in this subject to come back to.',
    )
  }
  if (previous) {
    ensure(
      previous.subjectId === subject.id && previous.status !== 'open',
      409,
      'Choose a completed item from this subject.',
    )
    ensure(
      !link.topic || topicKey(previous.topic) === topicKey(canonicalTopic(subject, link.topic)),
      409,
      'Continue on the same topic or start a separate activity.',
    )
  }
  const objective = byName(subject, link.topic || previous?.topic || '')
  ensure(
    !ref?.links.length || (objective && ref.links.includes(objective.id)),
    409,
    'This source version is linked to a different objective.',
  )
  const base = {
    details: {
      objectiveRef: objective?.id,
      sourceId: ref?.id,
      task: link.task,
      languageFocus: link.languageFocus,
      parentId: link.parentId,
      criterion: action === 'issue_activity' || action === 'record_study' ? link.criterion : undefined,
      confidence: link.confidence,
    },
    id: id(),
    relatedId: previous?.id,
    purpose: link.purpose ?? ('practice' as const),
    subjectId: subject.id,
    host: actor.host,
    createdAt: ctx.now,
    updatedAt: ctx.now,
    version: 1,
  }
  if (action === 'record_study') {
    const p = studySchemas.record_study.parse(body)
    ensure(!p.teachingMethod || p.kind === 'lesson', 400, 'Record a teaching method only on a lesson.')
    const assessed = p.kind === 'check' && p.correct !== undefined
    ensure(!assessed || !!p.answer, 400, 'Include the answer being reviewed.')
    return {
      ...base,
      topic: objective?.label ?? p.topic,
      title: p.title,
      kind: p.kind,
      teachingMethod: p.teachingMethod,
      mode: p.mode,
      source: reference || p.source || subject.source,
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
  let calculation: import('../domain/types').Calculation | undefined
  if (action === 'issue_calculation') {
    const { calculation: data, ...input } = studySchemas.issue_calculation.parse(body)
    calculation = data
    p = { ...input, ...calculationItem(data) }
  } else if (action === 'start_practice') {
    const request = studySchemas.start_practice.parse(body)
    const generated = await quickCheck(ctx, request, subject, previous)
    ensure(
      generated,
      422,
      'No fresh built-in check fits this topic. Copy the prompt for a new question in your AI.',
    )
    p = studySchemas.issue_activity.parse({
      ...generated,
      subjectId: subject.id,
      operationId: request.operationId,
      source: 'grademy original practice',
    })
  } else p = studySchemas.issue_activity.parse(body)
  const openLanguage =
    action === 'issue_activity' && (objective?.approach === 'language' || !!p.languageFocus) && !p.choices
  if (openLanguage) {
    ensure(
      !p.solution,
      400,
      'A natural reply can have several valid phrasings. Omit solution and use criteria for an open language task.',
    )
    p.criteria ??=
      p.languageFocus === 'comprehension'
        ? ['Identifies the intended message', 'Uses a relevant detail from the message']
        : p.languageFocus === 'form'
          ? ['Recognises the intended meaning', 'Uses or explains the target pattern in context']
          : ['Conveys the intended meaning', 'Uses language appropriate to the situation']
    p.hint ||=
      p.languageFocus === 'comprehension'
        ? 'Which word or phrase tells you what the speaker needs?'
        : p.languageFocus === 'form'
          ? 'Compare the two phrases. Which small change affects the meaning or tone?'
          : 'Think about your listener. What short phrase would get the main idea across?'
  }
  ensure(
    !p.criteria || (!p.solution && new Set(p.criteria.map(normalise)).size === p.criteria.length),
    400,
    'Use distinct criteria on a written item without an answer key.',
  )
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
    // Apply the same review rules when a client omitted the focus. Do not
    // invent evidence that the learner practised a particular skill.
    details: {
      ...base.details,
      ...(openLanguage && !p.languageFocus ? { languageReview: true as const } : {}),
      calculation,
      steps: p.steps,
      criteria: p.criteria,
    },
    topic: objective?.label ?? p.topic,
    title: p.title,
    kind: p.visual ? 'graph' : 'check',
    mode: p.mode,
    source: reference || p.source || subject.source,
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
    keyOrigin: calculation
      ? 'computed'
      : !p.solution
        ? 'none'
        : action === 'start_practice'
          ? 'built-in'
          : actor.client === 'web'
            ? 'learner'
            : 'assistant',
    solution: p.solution,
    hint: p.hint,
    explanation: p.explanation,
  }
}
