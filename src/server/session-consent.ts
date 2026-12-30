import { z } from 'zod'
import { ensure, id, json, type Context } from './http'
import type { OAuth } from './oauth'

const duration = 60 * 60 * 1000
const requestSchema = z
  .object({
    type: z.enum(['key', 'oauth']),
    id: z.string().min(1).max(256),
    action: z.enum(['start', 'stop']),
  })
  .strict()

export async function clearRoutinePermission({ db, user }: Context, connection: string) {
  await db
    .prepare('DELETE FROM routine_permissions WHERE owner=? AND connection=?')
    .bind(user.id, connection)
    .run()
}

export async function routineExpiries({ db, user, now }: Context) {
  const times = new Map<string, number>()
  if (user.preferences.pauseSaves) return times
  const { results } = await db
    .prepare('SELECT connection,expires_at FROM routine_permissions WHERE owner=? AND expires_at>?')
    .bind(user.id, now)
    .all<{ connection: string; expires_at: number }>()
  for (const row of results) times.set(row.connection, row.expires_at)
  return times
}

// Only the signed-in dashboard can start a session. Resolve the connection on
// the server using the same per-grant identity as the authenticated MCP call.
export async function sessionConsent(req: Request, ctx: Context, auth?: OAuth) {
  ensure(req.method === 'POST', 405, 'Use POST to change lesson logging.')
  const target = requestSchema.parse(await req.json())
  const { db, user, now } = ctx
  let connection: string
  let expiresAt = now + duration
  if (target.type === 'key') {
    const key = await db
      .prepare('SELECT expires_at FROM access_keys WHERE owner=? AND id=? AND can_write=1 AND expires_at>?')
      .bind(user.id, target.id, now)
      .first<{ expires_at: number }>()
    ensure(key, 403, 'Choose a current connection that can save.')
    expiresAt = Math.min(expiresAt, key.expires_at)
    connection = 'key:' + target.id
  } else {
    const grant = (await auth?.list(user.id))?.find((g) => g.id === target.id)
    ensure(
      grant?.statusId && grant.scope.includes('study:write'),
      403,
      'Choose a current connection that can save.',
    )
    connection = 'oauth:' + grant.statusId
  }
  if (target.action === 'stop') {
    await clearRoutinePermission(ctx, connection)
    return json({ expiresAt: null })
  }
  ensure(!user.preferences.pauseSaves, 409, 'AI saves are paused.')
  const [, saved] = await db.batch([
    db.prepare('DELETE FROM routine_permissions WHERE owner=? AND expires_at<=?').bind(user.id, now),
    db
      .prepare(
        `INSERT INTO routine_permissions(owner,connection,session_id,expires_at)
       SELECT id,?,?,? FROM users WHERE id=? AND coalesce(json_extract(preferences,'$.pauseSaves'),0)=0
       ON CONFLICT(owner,connection) DO UPDATE SET session_id=excluded.session_id,expires_at=excluded.expires_at`,
      )
      .bind(connection, id(), expiresAt, user.id),
  ])
  ensure(saved.meta.changes, 409, 'AI saves are paused.')
  return json({ expiresAt })
}

// connection and canWrite must come from the authenticated request, never tool input.
export async function routinePermission(
  { db, user, now }: Context,
  connection: string | undefined,
  canWrite: boolean,
) {
  if (!connection || !canWrite || user.preferences.pauseSaves) return null
  return db
    .prepare(
      'SELECT session_id AS sessionId,expires_at AS expiresAt FROM routine_permissions WHERE owner=? AND connection=? AND expires_at>?',
    )
    .bind(user.id, connection, now)
    .first<{ sessionId: string; expiresAt: number }>()
}

export async function requireRoutinePermission(
  ctx: Context,
  connection: string | undefined,
  canWrite: boolean,
  sessionId: string,
) {
  const permission = await routinePermission(ctx, connection, canWrite)
  ensure(
    permission && permission.sessionId === sessionId,
    403,
    'Lesson logging is off for this session. Continue privately and ask before saving.',
  )
}
