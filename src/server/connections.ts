import { z } from 'zod'
import { ensure, json, id, type Context } from './http'
import { digest, getProfile, random, recent, string, type Session } from './identity'
import type { OAuth } from './oauth'
import { serveMcp } from './mcp'
import { briefFor, createPass } from './study-pass'

export async function connections(req: Request, ctx: Context, session: Session, auth?: OAuth) {
  const { db, user, now } = ctx
  const path = new URL(req.url).pathname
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
    const [keys, passkeys, providers, pass] = await Promise.all([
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
    ])
    return json({ keys: keys.results, passkeys: passkeys.results, providers, pass, oauth: !!auth })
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
      return auth.revoke(user.id, target.id)
    }
    await db.prepare('DELETE FROM access_keys WHERE owner=? AND id=?').bind(user.id, target.id).run()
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
export async function mcp(req: Request, db: D1Database, origin: string, now: number, auth?: OAuth) {
  const key = /^Bearer ([^\s]{1,4096})$/i.exec(req.headers.get('Authorization') || '')?.[1]
  let account: { owner: string; host: string; canWrite: boolean } | null = null
  if (key?.startsWith('gmy_')) {
    const row = await db
      .prepare(
        'SELECT owner,label,can_write,last_used,id FROM access_keys WHERE token_hash=? AND expires_at>?',
      )
      .bind(await digest('access:' + key), now)
      .first<{ owner: string; label: string; can_write: number; last_used: number | null; id: string }>()
    if (row) {
      account = { owner: row.owner, host: row.label, canWrite: !!row.can_write }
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
  return serveMcp(req, { db, user, now, origin }, account.host, account.canWrite)
}
