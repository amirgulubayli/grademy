import { z } from 'zod'
import { ensure, json, id, type Context } from './http'
import { digest, getProfile, random, recent, string, type Session } from './identity'
import type { OAuth } from './oauth'
import { sessionConsent, routineExpiries, clearRoutinePermission } from './session-consent'
import { serveMcp } from './mcp'
import { briefFor, createPass } from './study-pass'

export async function connections(req: Request, ctx: Context, session: Session, auth?: OAuth) {
  const { db, user, now } = ctx
  const path = new URL(req.url).pathname
  if (path === '/api/connections/session-consent') return sessionConsent(req, ctx, auth)
  const clearStatus = async (connection: string) => {
    await clearRoutinePermission(ctx, connection)
    await db
      .prepare('DELETE FROM connection_status WHERE owner=? AND connection=?')
      .bind(user.id, connection)
      .run()
  }
  const currentPass = () =>
    db
      .prepare(
        'SELECT id,subject_id AS subjectId,expires_at AS expiresAt FROM study_passes WHERE owner=? AND expires_at>?',
      )
      .bind(user.id, now)
      .first()
  if (req.method === 'GET' && path === '/api/connections/pass') return json({ pass: await currentPass() })
  if (req.method === 'GET' && path === '/api/connections/brief') {
    const subjectId = new URL(req.url).searchParams.get('subjectId') || ''
    return json({ subjectId, markdown: await briefFor(ctx, subjectId) })
  }
  if (req.method === 'GET' && path === '/api/connections') {
    const [keys, passkeys, providers, pass, status] = await Promise.all([
      db
        .prepare(
          'SELECT id,label,can_write AS canWrite,created_at AS createdAt,expires_at AS expiresAt,last_used AS lastUsed FROM access_keys WHERE owner=? AND expires_at>? ORDER BY created_at DESC',
        )
        .bind(user.id, now)
        .all(),
      db
        .prepare(
          'SELECT credential_id AS credentialId,created_at AS createdAt FROM passkeys WHERE owner=? ORDER BY created_at DESC',
        )
        .bind(user.id)
        .all(),
      auth?.list(user.id) || [],
      currentPass(),
      db
        .prepare(
          'SELECT connection,read_at AS readAt,saved_at AS savedAt FROM connection_status WHERE owner=?',
        )
        .bind(user.id)
        .all<{ connection: string; readAt: number; savedAt: number }>(),
    ])
    const until = await routineExpiries(ctx)
    const times = new Map(
      status.results.map(({ connection, readAt, savedAt }) => [
        connection,
        { readAt: readAt || null, savedAt: savedAt || null },
      ]),
    )
    return json({
      keys: keys.results.map((k) => ({
        ...k,
        routineUntil: until.get('key:' + k.id),
        ...times.get('key:' + k.id),
      })),
      passkeys: passkeys.results,
      providers: providers.map(({ statusId, ...g }) => ({
        ...g,
        hasStatus: !!statusId,
        routineUntil: statusId ? until.get('oauth:' + statusId) : undefined,
        ...(statusId ? times.get('oauth:' + statusId) : {}),
      })),
      pass,
      oauth: !!auth,
    })
  }
  ensure(req.method === 'POST', 405, 'Use POST to change connections.')
  const body = await req.json()
  if (path === '/api/connections/pass') return createPass(ctx, body)
  if (path === '/api/connections/rotate') {
    recent(session, now)
    const target = z.object({ id: z.string().uuid() }).strict().parse(body)
    const key = 'gmy_' + random()
    const result = await db
      .prepare(
        'UPDATE access_keys SET id=?,token_hash=?,created_at=?,expires_at=?,last_used=NULL WHERE id=? AND owner=? AND expires_at>?',
      )
      .bind(id(), await digest('access:' + key), now, now + 30 * 86400000, target.id, user.id, now)
      .run()
    ensure(result.meta.changes, 409, 'That key is no longer active. Refresh connections.')
    await clearStatus('key:' + target.id)
    return json({ key })
  }
  if (path === '/api/connections/key') {
    recent(session, now)
    const { label, canWrite } = z
      .object({ label: string(48), canWrite: z.boolean() })
      .strict()
      .parse(body)
    const key = 'gmy_' + random()
    const r = await db
      .prepare(
        'INSERT INTO access_keys (id,owner,token_hash,label,can_write,created_at,expires_at) SELECT ?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM access_keys WHERE owner=?)<20',
      )
      .bind(
        id(),
        user.id,
        await digest('access:' + key),
        label,
        Number(canWrite),
        now,
        now + 30 * 86400000,
        user.id,
      )
      .run()
    ensure(r.meta.changes, 400, 'Revoke an unused key before creating another.')
    return json({ key })
  }
  if (path === '/api/connections/revoke') {
    const target = z.object({ type: z.enum(['key', 'oauth', 'pass']), id: string(256) }).parse(body)
    if (target.type === 'pass') {
      await db.prepare('DELETE FROM study_passes WHERE id=? AND owner=?').bind(target.id, user.id).run()
      return json({ ok: true })
    }
    if (target.type === 'oauth') {
      ensure(auth, 400, 'OAuth is unavailable here.')
      const grant = (await auth.list(user.id)).find((g) => g.id === target.id)
      const result = await auth.revoke(user.id, target.id)
      if (grant?.statusId) await clearStatus('oauth:' + grant.statusId)
      return result
    }
    await db.prepare('DELETE FROM access_keys WHERE owner=? AND id=?').bind(user.id, target.id).run()
    await clearStatus('key:' + target.id)
    return json({ ok: true })
  }
  ensure(auth, 400, 'This local instance uses a personal connection key.')
  if (path === '/api/connections/preview') return auth.offer(body)
  if (path === '/api/connections/consent') return auth.decide(req, user.id, body)
  return json({ error: 'Unknown connection action.' }, 404)
}

export function resource(origin: string) {
  return {
    resource: origin + '/mcp',
    resource_name: 'grademy',
    authorization_servers: [origin],
    scopes_supported: ['study:read', 'study:write', 'offline_access'],
    bearer_methods_supported: ['header'],
    resource_documentation: origin + '/setup',
  }
}
export async function mcp(
  req: Request,
  db: D1Database,
  origin: string,
  now: number,
  auth?: OAuth,
  options?: Context['options'],
) {
  const key = /^Bearer ([^\s]{1,4096})$/i.exec(req.headers.get('Authorization') || '')?.[1]
  let account: { owner: string; host: string; canWrite: boolean; connection?: string } | null = null
  if (key?.startsWith('gmy_')) {
    const row = await db
      .prepare(
        'SELECT owner,label,can_write,last_used,id FROM access_keys WHERE token_hash=? AND expires_at>?',
      )
      .bind(await digest('access:' + key), now)
      .first<{ owner: string; label: string; can_write: number; last_used: number | null; id: string }>()
    if (row) {
      account = { owner: row.owner, host: row.label, canWrite: !!row.can_write, connection: 'key:' + row.id }
      if (!row.last_used || now - row.last_used > 300000)
        await db
          .prepare('UPDATE access_keys SET last_used=? WHERE id=? AND owner=?')
          .bind(now, row.id, row.owner)
          .run()
    }
  } else if (key && auth) account = await auth.validate(key)
  const user = account && (await getProfile(db, account.owner))
  if (!account || !user) {
    const res = json(
      {
        error: 'unauthorized',
        message: auth
          ? 'Connect your grademy account.'
          : 'Add a connection key from your local grademy account.',
      },
      401,
    )
    res.headers.set(
      'WWW-Authenticate',
      auth
        ? 'Bearer resource_metadata="' +
            origin +
            '/.well-known/oauth-protected-resource/mcp", scope="study:read study:write"'
        : 'Bearer realm="grademy"',
    )
    return res
  }
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  return serveMcp(req, { db, user, now, origin, options }, account.host, account.canWrite, account.connection)
}
