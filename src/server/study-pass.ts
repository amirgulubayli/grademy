import { z } from 'zod'
import { studyBrief } from '../domain/sessions'
import { ensure, json, type Context } from './http'
import { digest, getProfile, random, throttle } from './identity'
import { findWork, getSubject } from './records'
import { runningPaper } from './papers'

// The request carries BOTH a random 128-bit reference and six short words.
// A phrase cannot log in, obtain a token or be exchanged for MCP permissions.
const words = `able acre arch army atom aunt auto away bake ball band bank barn bath bead beam
bean bear bell bird blue boat bolt book bowl bulb calm camp card cart cave chat
city clay clip coat coin cold cook corn cube dark dawn deer desk dive door down
duck duet dune dust each east edge even face fair farm fern fire fish flag flow
foam fold food fork frog game gate gift glow gold grow hair half hand harp hill
home hope idea iron jade jazz jump kite knee knit lake land leaf left lime line
lion list load lock luck mail maps mark maze milk mint moon moss nest note open
page park path pear pine pond pool quiz rain reed ring road rock rose sail sand`.split(/\s+/)
const lifetime = 10 * 60_000
const unavailable = 'This study pass is invalid, expired or already used. Ask the learner for a new summary.'
const ref = z.string().regex(/^[a-zA-Z0-9_-]{22}$/)
const subjectRef = z.string().uuid()
const fingerprint = (id: string, phrase: string) => digest('study-pass:' + id + ':' + phrase)

export async function briefFor(ctx: Context, subjectId: string) {
  ensure(!(await runningPaper(ctx)), 409, 'Finish your timed paper before using a study summary.')
  const subject = await getSubject(ctx, subjectRef.parse(subjectId))
  ensure(!subject.archived, 404, 'Choose an active subject.')
  const work = await findWork(ctx, { subjectId, limit: 50 })
  return studyBrief(subject, work, ctx.user.timezone)
}

export async function createPass(ctx: Context, input: unknown) {
  const { subjectId, preview, replace } = z
    .object({
      subjectId: subjectRef,
      preview: z.string().min(1).max(12000),
      replace: ref.optional(),
    })
    .strict()
    .parse(input)
  const { db, user, now } = ctx
  const brief = await briefFor(ctx, subjectId)
  ensure(brief === preview, 409, 'Your work changed. Preview the latest summary before sharing.')
  const id = random(16)
  const phrase = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => words[b & 127]).join(' ')
  const expiresAt = now + lifetime
  const result = await db
    .prepare(
      `INSERT INTO study_passes(owner,id,subject_id,pass_hash,brief_hash,expires_at)
     VALUES(?,?,?,?,?,?)
     ON CONFLICT(owner) DO UPDATE SET id=excluded.id,subject_id=excluded.subject_id,
     pass_hash=excluded.pass_hash,brief_hash=excluded.brief_hash,expires_at=excluded.expires_at
     WHERE study_passes.id=? OR study_passes.expires_at<=?`,
    )
    .bind(
      user.id,
      id,
      subjectId,
      await fingerprint(id, phrase),
      await digest(brief),
      expiresAt,
      replace || '',
      now,
    )
    .run()
  ensure(result.meta.changes, 409, 'Another study pass is active. Refresh connections to replace it.')
  return json({ id, phrase, subjectId, expiresAt })
}

// Public POST for assistants with outbound HTTP access only. No cookies, redirects,
// identifiers in URLs, or account-wide read or write permissions.
export async function claimPass(req: Request, db: D1Database, origin: string, ip: string, now: number) {
  ensure(req.method === 'POST', 405, 'Use a JSON POST with a one-time study pass.')
  ensure(!new URL(req.url).search, 400, 'Send the pass in a JSON body only.')
  ensure(!req.headers.has('Origin') || req.headers.get('Origin') === origin, 403, 'Open grademy directly.')
  ensure(
    !req.headers.has('Authorization') && !req.headers.has('cookie'),
    400,
    'Send only the study pass, without credentials.',
  )
  ensure(/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type') || ''), 415, 'Use JSON.')
  await throttle(db, 'pass:' + ip, now, 20, 60)
  const input = z
    .object({
      id: ref,
      phrase: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z]{4}(?: [a-z]{4}){5}$/),
    })
    .strict()
    .safeParse(await req.json())
  ensure(input.success, 400, 'Expected a pass reference and six words.')
  const { id, phrase } = input.data
  // Atomic consumption also handles two tools redeeming the same prompt concurrently.
  const pass = await db
    .prepare(
      'DELETE FROM study_passes WHERE id=? AND pass_hash=? AND expires_at>? RETURNING owner,subject_id,brief_hash',
    )
    .bind(id, await fingerprint(id, phrase), now)
    .first<{ owner: string; subject_id: string; brief_hash: string }>()
  ensure(pass, 410, unavailable)
  const user = await getProfile(db, pass.owner)
  ensure(user, 410, unavailable)
  const markdown = await briefFor({ db, origin, now, user }, pass.subject_id)
  ensure(
    (await digest(markdown)) === pass.brief_hash,
    410,
    'The summary changed. Ask the learner to review a fresh copy.',
  )
  return json({ format: 'text/markdown', markdown })
}
