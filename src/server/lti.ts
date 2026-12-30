import { createRemoteJWKSet, jwtVerify } from 'jose'
import { z } from 'zod'
import { ApiError, ensure, id } from './http'
import { digest, throttle } from './identity'

const config = z.strictObject({
  issuer: z.url({ protocol: /^https$/ }),
  auth: z.url({ protocol: /^https$/ }),
  jwks: z.url({ protocol: /^https$/ }),
  clientId: z.string().min(1),
  deploymentId: z.string().min(1),
})
const claim = 'https://purl.imsglobal.org/spec/lti/claim/'
const invalid = 'This Moodle launch could not be verified. Open Grademy again from your course.'
// Resource launches never create a session, link identities, or grant data access.
export async function ltiRoute(
  req: Request,
  db: D1Database,
  origin: string,
  ip: string,
  now: number,
  raw?: string,
) {
  ensure(raw && origin.startsWith('https://'), 404, 'Your school has not registered a Moodle launch here.')
  const c = config.parse(JSON.parse(raw))
  const u = new URL(req.url)
  const target = origin + '/lti/launch'
  const start = u.pathname === '/lti/login'
  ensure(
    (start && req.method === 'GET') ||
      (req.method === 'POST' &&
        req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')),
    400,
    invalid,
  )
  await throttle(db, 'lti:' + ip, now, 40, 60)
  const p = req.method === 'GET' ? u.searchParams : new URLSearchParams(await req.text())
  const redirect = (url: string, cookie: string) =>
    new Response(null, {
      status: 303,
      headers: {
        Location: url,
        'Set-Cookie': cookie + '; Path=/; Secure; HttpOnly; SameSite=None',
        'Cache-Control': 'no-store',
      },
    })
  if (start) {
    const hint = p.get('login_hint')
    ensure(
      p.get('iss') === c.issuer &&
        p.get('target_link_uri') === target &&
        hint &&
        hint.length < 4096 &&
        (!p.has('client_id') || p.get('client_id') === c.clientId) &&
        (!p.has('lti_deployment_id') || p.get('lti_deployment_id') === c.deploymentId),
      400,
      invalid,
    )
    const state = id(),
      nonce = id(),
      browser = id()
    await db.batch([
      db.prepare('DELETE FROM lti_logins WHERE expires<=?').bind(now),
      db
        .prepare('INSERT INTO lti_logins VALUES(?,?,?,?)')
        .bind(state, nonce, await digest(browser), now + 300000),
    ])
    const auth = new URL(c.auth)
    for (const [key, value] of Object.entries({
      scope: 'openid',
      response_type: 'id_token',
      response_mode: 'form_post',
      prompt: 'none',
      client_id: c.clientId,
      redirect_uri: target,
      login_hint: hint,
      state,
      nonce,
    }))
      auth.searchParams.set(key, value)
    if (p.has('lti_message_hint')) auth.searchParams.set('lti_message_hint', p.get('lti_message_hint')!)
    return redirect(auth.href, '__Host-gmlti=' + browser + '; Max-Age=300')
  }
  const state = p.get('state'),
    token = p.get('id_token'),
    browser = req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-gmlti=([a-f0-9-]{36})(?:;|$)/)?.[1]
  ensure(state && token && browser, 400, invalid)
  const nonce = await db
    .prepare('DELETE FROM lti_logins WHERE state=? AND browser=? AND expires>? RETURNING nonce')
    .bind(state, await digest(browser), now)
    .first<string>('nonce')
  ensure(nonce, 400, invalid)
  try {
    const { payload: t } = await jwtVerify(
      token,
      createRemoteJWKSet(new URL(c.jwks), { timeoutDuration: 5000 }),
      {
        issuer: c.issuer,
        audience: c.clientId,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'iat', 'nonce'],
        maxTokenAge: 300,
        currentDate: new Date(now),
        clockTolerance: 10,
      },
    )
    const resource = t[claim + 'resource_link'] as { id?: unknown } | undefined
    ensure(
      t.nonce === nonce &&
        t[claim + 'deployment_id'] === c.deploymentId &&
        t[claim + 'message_type'] === 'LtiResourceLinkRequest' &&
        t[claim + 'version'] === '1.3.0' &&
        t[claim + 'target_link_uri'] === target &&
        typeof resource?.id === 'string' &&
        resource.id &&
        Array.isArray(t[claim + 'roles']) &&
        (!t.azp || t.azp === c.clientId) &&
        (!Array.isArray(t.aud) || t.aud.length === 1 || t.azp === c.clientId),
      400,
      invalid,
    )
  } catch {
    throw new ApiError(400, invalid)
  }
  return redirect(origin + '/app?from=moodle#progress', '__Host-gmlti=; Max-Age=0')
}
