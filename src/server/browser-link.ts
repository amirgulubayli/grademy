import { z } from 'zod'
import { ensure, json, type Context } from './http'
import { bytesToString, digest, throttle } from './identity'

const title = z
  .string()
  .trim()
  .min(1)
  .max(130)
  .refine(
    (s) =>
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]|https?:|www\.|@|(?:token|sesskey|password|apikey)\s*[:=]/iu.test(
        s,
      ),
  )
const payload = z.strictObject({
  courses: z
    .array(
      z.strictObject({
        name: title,
        sections: z
          .array(z.strictObject({ label: title, materials: z.array(title).max(4) }))
          .min(1)
          .max(12),
      }),
    )
    .max(4),
})
const lifetime = 150000
export async function openCourses(ctx: Context) {
  const row = await ctx.db
    .prepare(
      'SELECT observed,courses FROM browser_links b JOIN sessions s ON s.token_hash=b.session AND s.owner=b.owner WHERE b.owner=? AND s.expires_at>?',
    )
    .bind(ctx.user.id, ctx.now)
    .first<{ observed: number; courses: string }>()
  if (!row) return null
  return {
    observed: row.observed,
    courses:
      row.observed > ctx.now - lifetime
        ? (JSON.parse(row.courses) as z.infer<typeof payload>['courses'])
        : [],
  }
}
export async function browserLink(ctx: Context, req: Request, session: string) {
  if (req.method === 'GET') return json({ browser: await openCourses(ctx) })
  const { action } = z.strictObject({ action: z.enum(['pair', 'stop']) }).parse(await req.json())
  if (action === 'stop') {
    await ctx.db.prepare('DELETE FROM browser_links WHERE owner=?').bind(ctx.user.id).run()
    return json({ stopped: true })
  }
  const token = bytesToString(crypto.getRandomValues(new Uint8Array(32)))
  await ctx.db
    .prepare('INSERT OR REPLACE INTO browser_links(owner,session,credential) VALUES(?,?,?)')
    .bind(ctx.user.id, session, await digest('browser:' + token))
    .run()
  return json({ token })
}
// This credential may replace the short-lived tab list or revoke itself. No account reads.
export async function publishTabs(db: D1Database, req: Request, now: number, ip: string) {
  ensure(
    req.method === 'POST' && req.headers.get('content-type') === 'application/json',
    400,
    'Expected a browser update.',
  )
  const token = req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1]
  ensure(token, 401, 'Link this browser again.')
  await throttle(db, 'tab-upload:' + ip, now, 120, 60)
  const credential = await digest('browser:' + token)
  const data = await req.json()
  if (z.strictObject({action:z.literal('stop')}).safeParse(data).success) {
    await db.prepare('DELETE FROM browser_links WHERE credential=?').bind(credential).run()
    return json({ stopped: true })
  }
  const { courses } = payload.parse(data)
  const result = await db
    .prepare(
      'UPDATE browser_links SET observed=?, courses=? WHERE credential=? AND observed<=? AND EXISTS(SELECT 1 FROM sessions s WHERE s.token_hash=browser_links.session AND s.owner=browser_links.owner AND s.expires_at>?)',
    )
    .bind(now, JSON.stringify(courses), credential, now, now)
    .run()
  ensure(result.meta.changes, 401, 'Link this browser again.')
  return json({ accepted: true })
}
