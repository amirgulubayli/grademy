import { z } from 'zod'
import { ensure, id, json, type Context } from './http'
import type { Scope } from '../domain/sharing'

const key = z.string().min(1).max(200)
const name = z.string().trim().min(1).max(120)
const content = z.string().trim().min(1).max(8000)
const selection = { scope: z.enum(['friend', 'family', 'tutor', 'class']), target: key }
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('preview'), ...selection }),
  z.object({
    action: z.literal('invite'),
    ...selection,
    detail: z.string(),
    days: z.union([z.literal(1), z.literal(7), z.literal(30)]),
  }),
  z.object({ action: z.literal('claim'), token: z.string().regex(/^[a-f0-9]{64}$/) }),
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
  z.object({ action: z.literal('feedback'), id: key, text: content }),
])

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
const digest = async (token: string) =>
  hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
const day = 86400000
const checks = "w.kind IN ('check','graph') AND w.status='completed' AND length(trim(w.answer))>0"
const family = `(SELECT s.name || char(10) || count(*) || ' completed checks · ' ||
  count(CASE WHEN w.help='independent' AND w.marker='key' AND w.key_origin='built-in' AND w.correct IS NOT NULL AND w.correction='' THEN 1 END) || ' independent · ' ||
  count(CASE WHEN w.help='assisted' THEN 1 END) || ' assisted · ' ||
  count(CASE WHEN w.marker='key' AND w.key_origin='built-in' AND w.correct=1 AND w.help='independent' AND w.correction='' THEN 1 END) || ' correct by answer key'
  FROM work w WHERE w.owner=s.owner AND w.subject_id=s.id AND ${checks})`

// Use exactly the same projection for preview and insertion. A stale preview cannot be shared.
function projection(scope: Scope) {
  if (scope === 'class')
    return 'SELECT name detail,NULL subject,NULL attempt,id room FROM classrooms WHERE owner=? AND id=? AND archived=0'
  if (scope === 'tutor')
    return `SELECT s.name || char(10) || w.topic || char(10) || w.prompt ||
    char(10) || 'Answer · ' || w.answer || char(10) || w.help || ' · ' || w.marker || ' · ' ||
    CASE WHEN w.marker='key' AND w.key_origin='built-in' AND w.correction='' THEN CASE w.correct WHEN 1 THEN 'correct' WHEN 0 THEN 'incorrect' ELSE 'ungraded' END ELSE 'unverified' END detail,
    s.id subject,w.id attempt,NULL room FROM work w JOIN subjects s ON s.owner=w.owner AND s.id=w.subject_id
    WHERE w.owner=? AND w.id=? AND s.archived=0 AND ${checks}`
  const friend = `s.name || char(10) || (SELECT count(*) FROM work w WHERE w.owner=s.owner
    AND w.subject_id=s.id AND ${checks}) || ' completed checks'`
  return `SELECT ${scope === 'friend' ? friend : family} detail,s.id subject,NULL attempt,NULL room
    FROM subjects s WHERE s.owner=? AND s.id=? AND s.archived=0`
}

async function overview({ db, user, now }: Context) {
  const me = user.id
  const [links, rooms, tasks, submissions] = await db.batch([
    db
      .prepare(
        `SELECT g.id,g.scope,g.owner=? mine,
      CASE WHEN g.owner=? THEN guest.name WHEN g.approved THEN author.name END person,
      CASE WHEN g.owner=? THEN g.guest END claimant,g.approved,
      g.expires,g.claim_until claimUntil,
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
      .bind(me, me, me, me, me, me, me, now, now),
    db.prepare('SELECT id,name,archived FROM classrooms WHERE owner=? ORDER BY rowid DESC').bind(me),
    db
      .prepare(
        `SELECT a.* FROM assignments a JOIN classrooms c ON c.id=a.room
      WHERE c.archived=0 AND (c.owner=? OR EXISTS(SELECT 1 FROM shares g WHERE g.room=c.id
      AND g.guest=? AND g.approved AND g.expires>?)) ORDER BY a.due`,
      )
      .bind(me, me, now),
    db
      .prepare(
        `SELECT r.*,u.name FROM submissions r JOIN shares g ON g.id=r.membership
      JOIN users u ON u.id=g.guest JOIN classrooms c ON c.id=g.room
      JOIN assignments a ON a.id=r.assignment AND a.room=c.id
      WHERE c.archived=0 AND g.approved AND g.expires>? AND (c.owner=? OR g.guest=?)
      ORDER BY r.revision DESC`,
      )
      .bind(now, me, me),
  ])
  return json({
    account: me,
    links: links.results,
    rooms: rooms.results,
    tasks: tasks.results,
    submissions: submissions.results,
  })
}

export async function sharingRoute(request: Request, ctx: Context): Promise<Response> {
  ensure(new URL(request.url).pathname === '/api/sharing', 404, 'Unknown sharing route.')
  if (request.method === 'GET') return overview(ctx)
  ensure(request.method === 'POST', 405, 'Use POST to change sharing.')
  const body = await request.json()
  const { actor } = z.object({ actor: key.optional() }).parse(body)
  ensure(!actor || actor === ctx.user.id, 409, 'Account changed. Reload before sharing.')
  const data = command.parse(body)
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
    case 'preview': {
      const row = await db.prepare(projection(data.scope)).bind(me, data.target).first()
      ensure(row, 404, 'Choose an available item.')
      return json(row)
    }
    case 'invite': {
      const token = hex(crypto.getRandomValues(new Uint8Array(32)))
      const shareId = id()
      await change(
        `INSERT INTO shares(id,owner,digest,claim_until,expires,scope,subject,attempt,room,snapshot)
        SELECT ?,?,?,?,?,?,subject,attempt,room,detail FROM (${projection(data.scope)}) WHERE detail=?`,
        shareId,
        me,
        await digest(token),
        now + day,
        now + data.days * day,
        data.scope,
        me,
        data.target,
        data.detail,
      )
      return json({ id: shareId, token })
    }
    case 'claim': {
      const result = await db
        .prepare(
          `UPDATE shares SET guest=?,digest=NULL WHERE digest=? AND owner<>?
        AND guest IS NULL AND claim_until>?`,
        )
        .bind(me, await digest(data.token), me, now)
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
        `UPDATE shares SET approved=1 WHERE id=? AND owner=? AND guest=? AND approved=0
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
        SELECT ?,a.id,g.id,?,? FROM assignments a JOIN shares g ON g.room=a.room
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
        `UPDATE submissions SET feedback=? WHERE id=? AND feedback IS NULL AND membership IN
        (SELECT id FROM shares WHERE owner=? AND approved AND expires>? AND room IS NOT NULL)`,
        data.text,
        data.id,
        me,
        now,
      )
  }
}
