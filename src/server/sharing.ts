import { z } from 'zod'
import { ensure, id, json, type Context } from './http'
import type { Scope, FamilyWeek, Invitation, Link, Room, Assignment, Submission } from '../domain/sharing'
import { changeClassroomGoal, classReviews, classroomGoals, removeReturn, useReturn } from './classroom'

const key = z.string().min(1).max(200)
const name = z.string().trim().min(1).max(120)
const content = z.string().trim().min(1).max(8000)
const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/)
const count = z.number().int().nonnegative()
const weekSchema = z.strictObject({
  activeDays: count,
  checks: count,
  reported: count,
  estimated: count,
  due: count,
})
const selection = {
  scope: z.enum(['friend', 'family', 'tutor', 'class']),
  target: key,
  weekly: z.boolean().default(false),
}
const command = z.discriminatedUnion('action', [
  useReturn,
  removeReturn,
  z.object({ action: z.literal('preview'), ...selection }),
  z.object({
    action: z.literal('invite'),
    ...selection,
    detail: z.string(),
    week: weekSchema.nullish(),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  }),
  z.object({ action: z.literal('claim'), token: tokenSchema }),
  z.object({ action: z.literal('approve'), id: key, claimant: key }),
  z.object({ action: z.literal('revoke'), id: key }),
  z.object({ action: z.literal('suggest'), id: key, text: content }),
  z.object({ action: z.literal('create'), name }),
  z.object({ action: z.literal('rename'), id: key, name }),
  z.object({ action: z.literal('archive'), id: key }),
  z.object({ action: z.literal('assign'), id: key, topic: name, question: content, due: z.iso.date() }),
  z.object({
    action: z.literal('submit'),
    id: key,
    membership: key,
    answer: content,
    revision: z.number().int().positive(),
  }),
  z.object({
    action: z.literal('feedback'),
    id: key,
    text: content,
    criterion: z.string().trim().max(180).optional(),
    decision: z.enum(['met', 'revise', 'unclear']).optional(),
  }),
])

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const digest = async (token: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
const day = 86400000
const checks = "w.kind IN ('check','graph') AND w.status='completed' AND length(trim(w.answer))>0"
const independent =
  "w.help='independent' AND w.marker='key' AND w.key_origin IN ('built-in','computed') AND w.correct IS NOT NULL AND w.correction='' AND COALESCE(json_extract(w.details,'$.rehearsal'),0)=0 AND json_extract(w.details,'$.response') IS NULL AND COALESCE(json_extract(w.details,'$.confidence'),'')<>'guess'"
const family = `(SELECT s.name || char(10) || total || CASE WHEN total=1 THEN ' completed check' ELSE ' completed checks' END ||
  CASE WHEN unaided>0 THEN ' · ' || right_count || ' of ' || unaided || ' correct without help' ELSE '' END ||
  CASE WHEN assisted>0 THEN ' · ' || assisted || ' with help' ELSE '' END ||
  CASE WHEN total>unaided+assisted THEN ' · ' || (total-unaided-assisted) || ' without a verified score' ELSE '' END
  FROM (SELECT count(*) AS total,
    count(CASE WHEN ${independent} THEN 1 END) AS unaided,
    count(CASE WHEN w.help='assisted' THEN 1 END) AS assisted,
    count(CASE WHEN ${independent} AND w.correct=1 THEN 1 END) AS right_count
    FROM work w WHERE w.owner=s.owner AND w.subject_id=s.id AND ${checks}))`

// Resolve an invitation's purpose for onboarding. The token stays in the URL
// fragment and is only sent in same-origin POST bodies. This never claims it.
export async function inspectInvitation(db: D1Database, body: unknown, now: number) {
  const { token } = z.strictObject({ token: tokenSchema }).parse(body)
  const row = await db
    .prepare(
      `SELECT scope,weekly,claim_until AS claimUntil,expires FROM shares
      WHERE digest=? AND guest IS NULL AND claim_until>? AND expires>?`,
    )
    .bind(await digest(token), now, now)
    .first<Omit<Invitation, 'weekly'> & { weekly: number }>()
  ensure(row, 404, 'This link has expired, was cancelled or has already been used. Ask for a new invitation.')
  return json({ ...row, weekly: !!row.weekly })
}

// One fixed UTC window across viewers. Only server-derived integers and ISO
// dates enter this SQL. Keep every aggregate scoped to the selected subject.
function familyWeek(now: number) {
  const start = Math.floor(now / day) * day
  const date = (offset: number) => new Date(start + offset * day).toISOString().slice(0, 10)
  return `(SELECT json_object(
    'activeDays', count(DISTINCT CAST(w.updated_at/${day} AS INTEGER)),
    'checks', count(CASE WHEN w.kind IN ('check','graph') THEN 1 END),
    'reported', coalesce(sum(CASE WHEN w.time_kind='reported' THEN w.minutes END),0),
    'estimated', coalesce(sum(CASE WHEN w.time_kind='estimated' THEN w.minutes END),0),
    'due', (SELECT count(*) FROM commitments t WHERE t.owner=s.owner AND t.subject_id=s.id
      AND t.done=0 AND t.date BETWEEN '${date(0)}' AND '${date(6)}'))
    FROM work w WHERE w.owner=s.owner AND w.subject_id=s.id AND w.updated_at BETWEEN ${start - 6 * day} AND ${Math.floor(now)}
      AND w.key_origin<>'imported' AND w.status='completed'
      AND (w.kind='lesson' OR (w.kind IN ('check','graph') AND length(trim(w.answer))>0)))`
}

function parseWeek<T extends { week: unknown }>(row: T) {
  return { ...row, week: typeof row.week === 'string' ? (JSON.parse(row.week) as FamilyWeek) : null }
}

// Use exactly the same projection for preview and insertion. A stale preview cannot be shared.
function projection(scope: Scope, weekly: boolean, now: number) {
  ensure(!weekly || scope === 'family', 400, 'Weekly totals are available for family sharing only.')
  if (scope === 'class')
    return 'SELECT name detail,NULL week,NULL subject,NULL attempt,id room FROM classrooms WHERE owner=? AND id=? AND archived=0'
  if (scope === 'tutor')
    return `SELECT s.name || char(10) || w.topic || char(10) || w.prompt ||
    char(10) || 'Answer · ' || w.answer || char(10) || w.help || ' · ' || w.marker || ' · ' ||
    CASE WHEN w.marker='key' AND w.key_origin IN ('built-in','computed') AND w.correction='' AND json_extract(w.details,'$.response') IS NULL THEN CASE w.correct WHEN 1 THEN 'correct' WHEN 0 THEN 'incorrect' ELSE 'ungraded' END ELSE 'unverified' END detail,
    NULL week,s.id subject,w.id attempt,NULL room FROM work w JOIN subjects s ON s.owner=w.owner AND s.id=w.subject_id
    WHERE w.owner=? AND w.id=? AND s.archived=0 AND ${checks}`
  const friend = `s.name || char(10) || (SELECT count(*) || CASE WHEN count(*)=1 THEN ' completed check' ELSE ' completed checks' END
    FROM work w WHERE w.owner=s.owner AND w.subject_id=s.id AND ${checks})`
  return `SELECT ${scope === 'friend' ? friend : family} detail,${weekly ? familyWeek(now) : 'NULL'} week,s.id subject,NULL attempt,NULL room
    FROM subjects s WHERE s.owner=? AND s.id=? AND s.archived=0`
}

async function overview(ctx: Context) {
  const { db, user, now } = ctx
  const me = user.id
  const [links, rooms, tasks, submissions, goals] = await db.batch([
    db
      .prepare(
        `SELECT g.id,g.scope,g.owner=? mine,
      CASE WHEN g.approved AND g.scope='family' AND g.guest=? THEN g.owner END familyOwner,
      CASE WHEN g.owner=? THEN guest.name WHEN g.approved THEN author.name END person,
      CASE WHEN g.owner=? AND g.guest IS NOT NULL THEN coalesce(g.request_id,g.id) END claimant,
      CASE WHEN g.guest IS NOT NULL AND NOT g.approved THEN substr(coalesce(g.request_id,g.id),-8) END reference,g.approved,
      g.expires,g.claim_until claimUntil,g.weekly,
      CASE WHEN g.weekly=1 AND g.scope='family' AND (g.owner=? OR g.approved)
        THEN ${familyWeek(now)} END week,
      CASE WHEN g.owner=? OR g.approved THEN CASE g.scope WHEN 'family' THEN ${family}
        WHEN 'class' THEN c.name ELSE g.snapshot END END detail,
      CASE WHEN g.owner=? OR g.approved THEN g.room END room,g.suggestion
      FROM shares g JOIN users author ON author.id=g.owner LEFT JOIN users guest ON guest.id=g.guest
      LEFT JOIN subjects s ON s.id=g.subject AND s.owner=g.owner
      LEFT JOIN classrooms c ON c.id=g.room AND c.owner=g.owner
      WHERE (g.owner=? OR g.guest=?) AND (g.approved OR g.claim_until>?)
      AND g.expires>? AND (g.room IS NULL OR c.archived=0)
      ORDER BY g.rowid DESC`,
      )
      .bind(me, me, me, me, me, me, me, me, me, now, now),
    db.prepare('SELECT id,name,archived FROM classrooms WHERE owner=? ORDER BY rowid DESC').bind(me),
    db
      .prepare(
        `SELECT a.id,a.room,a.topic,a.question,a.due FROM assignments a JOIN classrooms c ON c.id=a.room
      WHERE c.archived=0 AND (c.owner=? OR EXISTS(SELECT 1 FROM shares g WHERE g.room=c.id
      AND g.scope='class' AND g.owner=c.owner AND g.guest=? AND g.approved AND g.expires>?)) ORDER BY a.due`,
      )
      .bind(me, me, now),
    db
      .prepare(
        `SELECT r.id,r.assignment,r.membership,r.revision,r.answer,r.feedback,r.assessment,
      r.returned_by AS returnedBy,r.returned_at AS returnedAt,u.name FROM submissions r
      JOIN shares g ON g.id=r.membership AND g.scope='class'
      JOIN users u ON u.id=g.guest JOIN classrooms c ON c.id=g.room AND c.owner=g.owner
      JOIN assignments a ON a.id=r.assignment AND a.room=c.id
      WHERE c.archived=0 AND g.approved AND g.expires>? AND (c.owner=? OR g.guest=?)
      ORDER BY r.revision DESC`,
      )
      .bind(now, me, me),
    classroomGoals(ctx),
  ])
  // Group siblings or multiple subjects without exposing a permanent account ID.
  const families = new Map<string, string>()
  const projected = (
    links.results as (Omit<Link, 'week'> & { week: string | null; familyOwner: string | null })[]
  ).map(({ familyOwner, ...row }) => {
    if (familyOwner && !families.has(familyOwner)) families.set(familyOwner, row.id)
    return { ...parseWeek(row), familyGroup: familyOwner ? families.get(familyOwner) : undefined }
  })
  const answers = (
    submissions.results as (Omit<Submission, 'assessment'> & { assessment: string | null })[]
  ).map((row) => ({
    ...row,
    assessment: row.assessment ? (JSON.parse(row.assessment) as Submission['assessment']) : undefined,
  }))
  return json({
    account: me,
    asOf: now,
    links: projected,
    rooms: rooms.results,
    tasks: tasks.results,
    submissions: answers,
    reviews:
      ctx.options?.classroom === false
        ? []
        : classReviews(rooms.results as Room[], projected, tasks.results as Assignment[], answers),
    goals: goals.results,
  })
}

export async function sharingRoute(
  request: Request,
  ctx: Context,
  paperInProgress = false,
): Promise<Response> {
  ensure(new URL(request.url).pathname === '/api/sharing', 404, 'Unknown sharing route.')
  const locked = 'Finish the current paper before opening shared work.'
  ensure(!paperInProgress || request.method === 'POST', 409, locked)
  if (request.method === 'GET') return overview(ctx)
  ensure(request.method === 'POST', 405, 'Use POST to change sharing.')
  const body = await request.json()
  const { actor } = z.object({ actor: key.optional() }).parse(body)
  ensure(!actor || actor === ctx.user.id, 409, 'Account changed. Reload before sharing.')
  const data = command.parse(body)
  ensure(!paperInProgress || data.action === 'revoke', 409, locked)
  if (data.action === 'use_return')
    ensure(
      ctx.options?.classroom !== false && ctx.options?.placement !== false,
      409,
      'Practice goals are paused. Your submissions are still available.',
    )
  const { db, user, now } = ctx
  const me = user.id
  async function change(sql: string, ...args: (string | number)[]) {
    const result = await db
      .prepare(sql)
      .bind(...args)
      .run()
    ensure(result.meta.changes, 409, 'This item is unavailable or has changed. Refresh and try again.')
    return json({ ok: true })
  }
  switch (data.action) {
    case 'use_return':
    case 'remove_return':
      return json(await changeClassroomGoal(ctx, data))
    case 'preview': {
      const row = await db
        .prepare(projection(data.scope, data.weekly, now))
        .bind(me, data.target)
        .first<{ detail: string; week: string | null }>()
      ensure(row, 404, 'Choose an available item.')
      return json(parseWeek({ detail: row.detail, week: row.week }))
    }
    case 'invite': {
      ensure(!!data.week === data.weekly, 409, 'Preview this selection again before sharing.')
      const token = hex(crypto.getRandomValues(new Uint8Array(32)))
      const shareId = id()
      await change(
        `INSERT INTO shares(id,owner,digest,claim_until,expires,scope,weekly,subject,attempt,room,snapshot)
        SELECT ?,?,?,?,?,?,?,subject,attempt,room,detail FROM (${projection(data.scope, data.weekly, now)}) WHERE detail=? AND coalesce(week,'')=?`,
        shareId,
        me,
        await digest(token),
        now + day,
        now + data.days * day,
        data.scope,
        Number(data.weekly),
        me,
        data.target,
        data.detail,
        data.week ? JSON.stringify(data.week) : '',
      )
      return json({ id: shareId, token })
    }
    case 'claim': {
      const result = await db
        .prepare(
          `UPDATE shares SET guest=?,request_id=?,digest=NULL WHERE digest=? AND owner<>?
        AND guest IS NULL AND claim_until>? AND expires>?`,
        )
        .bind(me, id(), await digest(data.token), me, now, now)
        .run()
      ensure(
        result.meta.changes,
        409,
        'This invitation has expired, was withdrawn or claimed, or belongs to you.',
      )
      return json({ ok: true })
    }
    case 'approve':
      return change(
        `UPDATE shares SET approved=1 WHERE id=? AND owner=? AND guest IS NOT NULL AND coalesce(request_id,id)=? AND approved=0
        AND claim_until>? AND (room IS NULL OR NOT EXISTS(SELECT 1 FROM shares AS other
          WHERE other.room=shares.room AND other.guest=shares.guest AND other.approved AND other.expires>?))`,
        data.id,
        me,
        data.claimant,
        now,
        now,
      )
    case 'revoke':
      return change('DELETE FROM shares WHERE id=? AND (owner=? OR guest=?)', data.id, me, me)
    case 'suggest':
      return change(
        "UPDATE shares SET suggestion=? WHERE id=? AND guest=? AND approved AND scope='tutor' AND expires>?",
        data.text,
        data.id,
        me,
        now,
      )
    case 'create':
      return change('INSERT INTO classrooms(id,owner,name) VALUES(?,?,?)', id(), me, data.name)
    case 'rename':
      return change(
        'UPDATE classrooms SET name=? WHERE id=? AND owner=? AND archived=0',
        data.name,
        data.id,
        me,
      )
    case 'archive': {
      const [result] = await db.batch([
        db
          .prepare('UPDATE classrooms SET archived=1 WHERE id=? AND owner=? AND archived=0')
          .bind(data.id, me),
        db.prepare('DELETE FROM shares WHERE room=? AND owner=?').bind(data.id, me),
      ])
      ensure(result.meta.changes, 409, 'Class unavailable.')
      return json({ ok: true })
    }
    case 'assign':
      return change(
        `INSERT INTO assignments(id,room,topic,question,due) SELECT ?,id,?,?,? FROM classrooms
        WHERE id=? AND owner=? AND archived=0`,
        id(),
        data.topic,
        data.question,
        data.due,
        data.id,
        me,
      )
    case 'submit':
      return change(
        `INSERT OR IGNORE INTO submissions(id,assignment,membership,revision,answer)
        SELECT ?,a.id,g.id,?,? FROM assignments a JOIN shares g ON g.room=a.room AND g.scope='class'
        JOIN classrooms c ON c.id=g.room AND c.owner=g.owner AND c.archived=0
        WHERE a.id=? AND g.id=? AND g.guest=? AND g.approved AND g.expires>?
        AND ?=1+(SELECT count(*) FROM submissions r WHERE r.membership=g.id AND r.assignment=a.id AND r.feedback IS NOT NULL)`,
        id(),
        data.revision,
        data.answer,
        data.id,
        data.membership,
        me,
        now,
        data.revision,
      )
    case 'feedback':
      return change(
        `UPDATE submissions SET feedback=?,assessment=NULLIF(?,''),returned_by=?,returned_at=? WHERE id=? AND feedback IS NULL AND membership IN
        (SELECT g.id FROM shares g JOIN classrooms c ON c.id=g.room AND c.owner=g.owner AND c.archived=0
         JOIN assignments a ON a.room=c.id AND a.id=submissions.assignment
         WHERE g.scope='class' AND g.owner=? AND g.approved AND g.expires>?)`,
        data.text,
        data.criterion
          ? JSON.stringify({
              criterion: data.criterion,
              decision: data.decision ?? 'unclear',
              reviewer: ctx.user.name,
              at: now,
            })
          : '',
        ctx.user.name,
        now,
        data.id,
        me,
        now,
      )
  }
}
