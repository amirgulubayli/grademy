import {
  generateRegistrationOptions,
  generateAuthenticationOptions,
  verifyRegistrationResponse,
  verifyAuthenticationResponse,
  type RegistrationResponseJSON,
  type AuthenticationResponseJSON,
} from '@simplewebauthn/server'
import { z } from 'zod'
import { ApiError, ensure, id, json } from './http'
import {
  getProfile,
  sessionName,
  setCookie,
  bytesToString,
  stringToBytes,
  role,
  name,
  zone,
  random,
  digest,
  throttle,
  recent,
  cookie,
  type Session,
} from './identity'

const issueKey = () =>
  'GM-' +
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (n) => n.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
    .match(/.{5}/g)!
    .join('-')
const normalise = (key: string) => key.trim().toUpperCase().replace(/[-\s]/g, '')
const keyDigest = (key: string) => digest('account:' + normalise(key))
const signup = z
  .object({
    name: name.default('Learner'),
    role: role.default('student'),
    timezone: zone.default('UTC'),
    adult: z.literal(true),
  })
  .strict()
const duration = 30 * 86400
export async function authRoute(
  req: Request,
  db: D1Database,
  origin: string,
  now: number,
  session: Session | null,
  ip: string,
) {
  const path = new URL(req.url).pathname
  const seat = sessionName(origin)
  const rpID = new URL(origin).hostname
  const reply = (data: unknown, token: string, ttl: number) => {
    const r = json(data)
    r.headers.append('Set-Cookie', setCookie(origin, seat, token, ttl))
    return r
  }
  async function signedIn(userId: string, key?: string) {
    const token = random()
    const user = await getProfile(db, userId)
    ensure(user, 401, 'Sign in again to access this record.')
    const jobs = [
      db
        .prepare('INSERT INTO sessions(token_hash,owner,created_at,expires_at) VALUES(?,?,?,?)')
        .bind(await digest('session:' + token), userId, now, now + duration * 1000),
    ]
    if (session) jobs.push(db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(session.hash))
    await db.batch(jobs)
    return reply({ profile: user, key }, token, duration)
  }
  if (req.method === 'GET' && path === '/api/auth/session') return json({ profile: session?.user || null })
  ensure(req.method === 'POST', 405, 'Use POST for this action.')
  const data = await req.json()
  if (path === '/api/auth/logout') {
    if (session) await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(session.hash).run()
    return reply({ ok: true }, '', 0)
  }
  await throttle(db, 'auth:' + ip, now, 50, 60)
  if (path === '/api/auth/create') {
    ensure(!session, 409, 'Sign out before creating another account.')
    const p = signup.parse(data)
    await throttle(db, 'signup:' + ip, now, 18, 3600)
    const uid = id(),
      key = issueKey()
    await db
      .prepare('INSERT INTO users(id,name,role,timezone,recovery_hash,created_at) VALUES(?,?,?,?,?,?)')
      .bind(uid, p.name, p.role, p.timezone, await keyDigest(key), now)
      .run()
    return signedIn(uid, key)
  }
  if (path === '/api/auth/key') {
    const { key } = z.object({ key: z.string().max(130) }).parse(data)
    const uid = await db
      .prepare('SELECT id FROM users WHERE recovery_hash=?')
      .bind(await keyDigest(key))
      .first<string>('id')
    ensure(uid, 401, 'We could not match that sign-in key. Check it and try again.')
    return signedIn(uid)
  }
  if (path === '/api/auth/rotate' && session) {
    recent(session, now)
    const key = issueKey()
    await db.batch([
      db.prepare('UPDATE users SET recovery_hash=? WHERE id=?').bind(await keyDigest(key), session.user.id),
      db.prepare('DELETE FROM sessions WHERE owner=? AND token_hash<>?').bind(session.user.id, session.hash),
      db.prepare('DELETE FROM study_passes WHERE owner=?').bind(session.user.id),
    ])
    return json({ key })
  }
  if (path === '/api/auth/delete' && session) {
    recent(session, now)
    z.object({ confirm: z.literal('DELETE') })
      .strict()
      .parse(data)
    const owner = session.user.id
    await db.batch([
      db
        .prepare('DELETE FROM oauth_store WHERE name GLOB ? OR name GLOB ?')
        .bind('grant:' + owner + ':*', 'token:' + owner + ':*'),
      db.prepare('DELETE FROM users WHERE id=?').bind(owner),
    ])
    return reply({ ok: true }, '', 0)
  }
  if (path === '/api/auth/passkey/remove' && session) {
    recent(session, now)
    const { credentialId } = z.object({ credentialId: z.string().max(1600) }).parse(data)
    await db
      .prepare('DELETE FROM passkeys WHERE credential_id=? AND owner=?')
      .bind(credentialId, session.user.id)
      .run()
    return json({ ok: true })
  }
  const purpose = z.enum(['register', 'login']).parse((data as { purpose?: unknown })?.purpose)
  const registration = purpose === 'register'
  if (registration) {
    ensure(session, 401, 'Sign in before adding a passkey.')
    recent(session, now)
  }
  const owner = registration ? session!.user.id : null
  const challengeCookie = seat + '-challenge'
  if (path === '/api/auth/passkey/options') {
    const options = registration
      ? await generateRegistrationOptions({
          rpName: 'grademy',
          rpID,
          userName: session!.user.name + ' · ' + owner!.slice(0, 6),
          userDisplayName: session!.user.name,
          userID: new TextEncoder().encode(owner!),
          attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          excludeCredentials: (
            await db
              .prepare('SELECT credential_id FROM passkeys WHERE owner=?')
              .bind(owner)
              .all<{ credential_id: string }>()
          ).results.map((row) => ({ id: row.credential_id })),
        })
      : await generateAuthenticationOptions({ rpID, userVerification: 'required' })
    const challengeId = random()
    await db
      .prepare('INSERT INTO challenges(token_hash,challenge,purpose,owner,expires_at) VALUES(?,?,?,?,?)')
      .bind(await digest(challengeId), options.challenge, purpose, owner, now + 300_000)
      .run()
    const r = json(options)
    r.headers.append('Set-Cookie', setCookie(origin, challengeCookie, challengeId, 300))
    return r
  }
  ensure(path === '/api/auth/passkey/verify', 404, 'Unknown account action.')
  const challenge = await db
    .prepare(
      'DELETE FROM challenges WHERE token_hash=? AND purpose=? AND owner IS ? AND expires_at>? RETURNING challenge',
    )
    .bind(await digest(cookie(req, challengeCookie)), purpose, owner, now)
    .first<string>('challenge')
  ensure(challenge, 401, 'This sign-in expired. Start again.')
  const payload = z.object({ response: z.object({ id: z.string().max(2000) }).passthrough() }).parse(data)
  const expected = {
    expectedChallenge: challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: true,
  }
  const failure = () => new ApiError(401, 'Passkey verification failed. Try again or use your sign-in key.')
  if (registration) {
    const verified = await verifyRegistrationResponse({
      ...expected,
      response: payload.response as unknown as RegistrationResponseJSON,
    }).catch(() => {
      throw failure()
    })
    if (!verified.verified || !verified.registrationInfo) throw failure()
    const { credential } = verified.registrationInfo
    await db
      .prepare(
        'INSERT INTO passkeys(credential_id,owner,public_key,counter,transports,created_at) VALUES(?,?,?,?,?,?)',
      )
      .bind(
        credential.id,
        owner,
        bytesToString(credential.publicKey),
        credential.counter,
        JSON.stringify(credential.transports || []),
        now,
      )
      .run()
    return json({ ok: true })
  }
  const entry = await db
    .prepare('SELECT * FROM passkeys WHERE credential_id=?')
    .bind(payload.response.id)
    .first<{
      credential_id: string
      owner: string
      public_key: string
      counter: number
      transports: string
    }>()
  if (!entry) throw failure()
  const verified = await verifyAuthenticationResponse({
    ...expected,
    response: payload.response as unknown as AuthenticationResponseJSON,
    credential: {
      id: entry.credential_id,
      publicKey: stringToBytes(entry.public_key),
      counter: entry.counter,
      transports: JSON.parse(entry.transports),
    },
  }).catch(() => {
    throw failure()
  })
  if (!verified.verified) throw failure()
  const saved = await db
    .prepare('UPDATE passkeys SET counter=? WHERE credential_id=? AND counter=?')
    .bind(verified.authenticationInfo.newCounter, entry.credential_id, entry.counter)
    .run()
  if (!saved.meta.changes) throw failure()
  return signedIn(entry.owner)
}
