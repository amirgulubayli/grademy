import { z } from 'zod'
import { MODES, type Profile } from '../domain/types'
import { ApiError, ensure, type Context } from './http'
import { checkInCleanup } from './checkin-cleanup'

export const string = (limit: number) => z.string().trim().min(1).max(limit)
export const name = string(64).refine((v) => !/[\u0000-\u001f]/.test(v), 'Use a single line')
export const zone = string(64).refine((v) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: v })
    return true
  } catch {
    return false
  }
}, 'Choose a valid time zone')
export const role = z.enum(['student', 'parent', 'tutor', 'teacher'])
export const preferences = z
  .object({
    minutes: z.number().int().min(3).max(180).default(15),
    preferredMode: z.enum(MODES).optional(),
    avoidModes: z.array(z.enum(MODES)).max(6).default([]),
    instructions: z.string().trim().max(900).default(''),
    host: z.enum(['ChatGPT', 'Claude', 'Gemini', 'NotebookLM', 'Other']).default('ChatGPT'),
    inferModes: z.boolean().default(true),
    analytics: z.boolean().default(false),
    pauseSaves: z.boolean().default(false),
  })
  .strict()
  .refine(
    (p) => !p.preferredMode || !p.avoidModes.includes(p.preferredMode),
    'A preferred method cannot also be on the avoid list',
  )
export const version = z.number().int().min(1).max(1_000_000_000)

export async function getProfile(db: D1Database, owner: string) {
  const p = await db
    .prepare('SELECT id,name,role,timezone,preferences,version FROM users WHERE id=?')
    .bind(owner)
    .first<Omit<Profile, 'preferences'> & { preferences: string }>()
  return p ? { ...p, preferences: preferences.parse(JSON.parse(p.preferences)) } : null
}
export async function updateProfile(ctx: Context, input: unknown) {
  const p = z.object({ name, timezone: zone, role, preferences, version }).strict().parse(input)
  const r = await ctx.db
    .prepare(
      'UPDATE users SET name=?,role=?,timezone=?,preferences=?,version=version+1 WHERE id=? AND version=?',
    )
    .bind(p.name, p.role, p.timezone, JSON.stringify(p.preferences), ctx.user.id, p.version)
    .run()
  ensure(r.meta.changes, 409, 'Your settings changed on another device. Refresh before editing again.')
  return { ...p, id: ctx.user.id, version: p.version + 1 }
}

export function bytesToString(v: Uint8Array) {
  return btoa(String.fromCharCode(...v))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')
}
export function stringToBytes(s: string) {
  return Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
}
export const random = (length = 32) => bytesToString(crypto.getRandomValues(new Uint8Array(length)))
export async function digest(s: string) {
  return bytesToString(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))))
}
export async function throttle(db: D1Database, key: string, now: number, limit: number, seconds: number) {
  const duration = seconds * 1000
  const window = Math.floor(now / duration)
  const bucket = await digest('grademy-limit:' + window + ':' + key)
  const r = await db
    .prepare(
      'INSERT INTO limits (bucket,hits,expires) VALUES (?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits',
    )
    .bind(bucket, (window + 1) * duration)
    .first<number>('hits')
  if (!r || r > limit)
    throw new ApiError(429, 'Too many requests. Please take a short break before trying again.')
}
export function cookie(req: Request, key: string) {
  const match = (req.headers.get('cookie') || '')
    .split(';')
    .map((s) => s.trim())
    .find((part) => part.startsWith(key + '='))
  return match?.slice(key.length + 1) || ''
}
export function setCookie(origin: string, key: string, value: string, seconds: number) {
  return (
    key +
    '=' +
    value +
    '; HttpOnly; Path=/; SameSite=Lax; Max-Age=' +
    seconds +
    (origin.startsWith('https:') ? '; Secure' : '')
  )
}
export function sessionName(origin: string) {
  return origin.startsWith('https:') ? '__Host-grademy' : 'grademy'
}
export async function getSession(db: D1Database, req: Request, now: number, origin: string) {
  const token = cookie(req, sessionName(origin))
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null
  const hash = await digest('session:' + token)
  const row = await db
    .prepare('SELECT owner,created_at FROM sessions WHERE token_hash=? AND expires_at>?')
    .bind(hash, now)
    .first<{ owner: string; created_at: number }>()
  if (!row) return null
  const user = await getProfile(db, row.owner)
  return user ? { user, hash, createdAt: row.created_at } : null
}
export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>
export function recent(session: Session, now: number) {
  ensure(now - session.createdAt < 15 * 60000, 403, 'For this change, sign out and sign in again first.')
}
export async function clearExpired(db: D1Database, now: number) {
  await db.batch([
    ...['sessions', 'challenges', 'access_keys', 'study_passes'].map((t) =>
      db.prepare('DELETE FROM ' + t + ' WHERE expires_at<=?').bind(now),
    ),
    ...['limits', 'oauth_store'].map((t) => db.prepare('DELETE FROM ' + t + ' WHERE expires<=?').bind(now)),
    db.prepare('DELETE FROM receipts WHERE created_at<?').bind(now - 90 * 86400000),
    db.prepare('DELETE FROM connection_status WHERE max(read_at,saved_at)<?').bind(now - 90 * 86400000),
    db
      .prepare("UPDATE browser_links SET courses='[]',observed=0 WHERE observed>0 AND observed<=?")
      .bind(now - 150000),
    ...checkInCleanup(db, now),
  ])
}
