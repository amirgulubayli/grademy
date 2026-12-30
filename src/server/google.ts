import { z } from 'zod'
import { ApiError, ensure, json } from './http'
import { cookie, digest, random, recent, sessionName, setCookie, type Session } from './identity'

export type GoogleConfig = {
  url: string
  publishableKey: string
  request?: (url: string, init: RequestInit) => Promise<Response>
}

const retry = 'This Google sign-in expired. Start again in the same tab.'
const unavailable = 'We couldn’t reach the sign-in service. Try again in this tab.'
const handle = z.string().regex(/^[\w-]{43}$/)
const lifetime = 5 * 60_000
const cookieName = (origin: string) => sessionName(origin) + '-google'

// Only this Worker exchanges the code. The browser never receives provider credentials,
// and a Supabase email address (including a matching address) never selects a study record.
async function verifiedIdentity(config: GoogleConfig, code: string, verifier: string) {
  const request = config.request || fetch
  const auth = config.url + '/auth/v1'
  const apikey = config.publishableKey
  let sessionToken = ''
  let problem = unavailable
  try {
    const exchange = await request(auth + '/token?grant_type=pkce', {
      method: 'POST',
      headers: { apikey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    })
    problem = 'We couldn’t confirm this sign-in. Choose your Google account again in this tab.'
    if (!exchange.ok) throw new Error()
    const session = z
      .object({
        access_token: z.string().min(1),
        provider_token: z.string().min(1).optional(),
        user: z.object({
          identities: z.array(
            z.object({
              provider: z.string(),
              identity_data: z.object({ sub: z.string().optional() }).nullish(),
            }),
          ),
        }),
      })
      .parse(await exchange.json())
    sessionToken = session.access_token
    problem = 'We couldn’t verify your Google profile. Try again and allow access to your name and email.'
    if (!session.provider_token) throw new Error()
    const response = await request('https://openidconnect.googleapis.com/v1/userinfo', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + session.provider_token },
      redirect: 'manual',
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) throw new Error()
    const user = z
      .object({
        sub: z.string().trim().min(1).max(255),
        email_verified: z.literal(true),
        email: z.string().max(320).email(),
        given_name: z.string().trim().max(256).optional(),
      })
      .parse(await response.json())
    problem = 'We couldn’t match your Google account. Try again with one account.'
    if (!session.user.identities.some((i) => i.provider === 'google' && i.identity_data?.sub === user.sub))
      throw new Error()
    return {
      subject: await digest('google:subject:' + user.sub),
      email: user.email,
      name: user.given_name?.slice(0, 64),
    }
  } catch {
    throw new ApiError(401, problem)
  } finally {
    // End only the temporary broker session. Do not sign the person out on other devices.
    if (sessionToken) {
      await request(auth + '/logout?scope=local', {
        method: 'POST',
        headers: { apikey, Authorization: 'Bearer ' + sessionToken },
        redirect: 'manual',
        signal: AbortSignal.timeout(2500),
      }).catch(() => {})
    }
  }
}

type Context = {
  req: Request
  db: D1Database
  origin: string
  session: Session | null
  now: number
}
type Purpose = 'google-login' | 'google-link' | 'google-create' | 'google-confirm'

// Bind each step to both the initiating browser and the tab. A session change invalidates
// pending account links. The PKCE verifier stays in a short-lived HttpOnly cookie.
function fingerprint(ctx: Context, value: string, verifier: string, purpose: Purpose) {
  return digest([purpose, ctx.origin, ctx.session?.hash || '', value, verifier].join(':'))
}
async function issue(ctx: Context, verifier: string, purpose: Purpose, subject = '-') {
  const token = random()
  await ctx.db
    .prepare('INSERT INTO challenges(token_hash,challenge,purpose,owner,expires_at) VALUES(?,?,?,?,?)')
    .bind(
      await fingerprint(ctx, token, verifier, purpose),
      subject,
      purpose,
      ctx.session?.user.id ?? null,
      ctx.now + lifetime,
    )
    .run()
  return token
}
async function consume(ctx: Context, token: string, purpose: Purpose) {
  const verifier = cookie(ctx.req, cookieName(ctx.origin))
  ensure(/^[\w-]{64}$/.test(verifier), 401, retry)
  const subject = await ctx.db
    .prepare(
      'DELETE FROM challenges WHERE token_hash=? AND purpose=? AND owner IS ? AND expires_at>? RETURNING challenge',
    )
    .bind(await fingerprint(ctx, token, verifier, purpose), purpose, ctx.session?.user.id ?? null, ctx.now)
    .first<string>('challenge')
  ensure(subject, 401, retry)
  return { verifier, subject }
}

export async function googleSignup(ctx: Context, ticket: string) {
  ensure(!ctx.session, 409, 'Sign out before creating an account.')
  return (await consume(ctx, handle.parse(ticket), 'google-create')).subject
}

export async function googleRoute(
  ctx: Context,
  config: GoogleConfig,
  data: unknown,
  signedIn: (owner: string) => Promise<Response>,
) {
  const { req, db, session, origin, now } = ctx
  const path = new URL(req.url).pathname
  if (path === '/api/auth/google/start') {
    const { intent } = z
      .object({ intent: z.enum(['login', 'link']) })
      .strict()
      .parse(data)
    ensure((intent === 'link') === !!session, 409, 'Your sign-in changed. Refresh and try again.')
    if (session) {
      recent(session, now)
      const linked = await db
        .prepare('SELECT 1 FROM google_signins WHERE owner=?')
        .bind(session.user.id)
        .first()
      ensure(!linked, 409, 'Google is already linked to this account.')
    }
    const verifier = random(48)
    const flow = await issue(ctx, verifier, session ? 'google-link' : 'google-login')
    const url = new URL('/auth/v1/authorize', config.url)
    url.search = new URLSearchParams({
      provider: 'google',
      // Supabase already includes email and profile. UserInfo needs OpenID identity.
      scopes: 'openid',
      redirect_to: origin + '/auth/callback',
      code_challenge: await digest(verifier),
      code_challenge_method: 's256',
      prompt: 'select_account',
    }).toString()
    const response = json({ url: url.toString(), flow })
    response.headers.append('Set-Cookie', setCookie(origin, cookieName(origin), verifier, 600))
    return response
  }
  if (path === '/api/auth/google/finish') {
    const { code, flow } = z
      .object({ code: z.string().regex(/^[\w-]{8,512}$/), flow: handle })
      .strict()
      .parse(data)
    if (session) recent(session, now)
    const { verifier } = await consume(ctx, flow, session ? 'google-link' : 'google-login')
    const identity = await verifiedIdentity(config, code, verifier)
    const owner = await db
      .prepare('SELECT owner FROM google_signins WHERE subject_hash=?')
      .bind(identity.subject)
      .first<string>('owner')
    if (owner) {
      ensure(!session, 409, 'That Google account is already linked. Choose another one.')
      return signedIn(owner)
    }
    const ticket = await issue(ctx, verifier, session ? 'google-confirm' : 'google-create', identity.subject)
    return json({ ticket, purpose: session ? 'link' : 'signup', email: identity.email, name: identity.name })
  }
  ensure(session, 401, 'Sign in to manage Google.')
  recent(session, now)
  const owner = session.user.id
  if (path === '/api/auth/google/link') {
    const { ticket } = z.object({ ticket: handle }).strict().parse(data)
    const { subject } = await consume(ctx, ticket, 'google-confirm')
    const result = await db
      .prepare(
        'INSERT INTO google_signins(subject_hash,owner,created_at) VALUES(?,?,?) ON CONFLICT DO NOTHING',
      )
      .bind(subject, owner, now)
      .run()
    ensure(result.meta.changes, 409, 'Google is already linked. Check your sign-in settings.')
    return json({ ok: true })
  }
  if (path === '/api/auth/google/unlink') {
    z.object({ confirm: z.literal(true) })
      .strict()
      .parse(data)
    const [, result] = await db.batch([
      db
        .prepare(
          'DELETE FROM sessions WHERE owner=? AND token_hash<>? AND EXISTS (SELECT 1 FROM google_signins g JOIN users u ON u.id=g.owner WHERE g.owner=? AND u.recovery_hash IS NOT NULL)',
        )
        .bind(owner, session.hash, owner),
      db
        .prepare(
          'DELETE FROM google_signins WHERE owner=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND recovery_hash IS NOT NULL)',
        )
        .bind(owner, owner),
    ])
    ensure(result.meta.changes, 409, 'Save a sign-in key before removing Google.')
    return json({ ok: true })
  }
  throw new ApiError(404, 'Unknown Google action.')
}
