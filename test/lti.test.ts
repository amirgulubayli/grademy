import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
import { openLocalDatabase } from '../src/server/local-db'
import { ltiRoute } from '../src/server/lti'
test('Moodle launch verifies registered identity, deployment, browser and one-time state without linking a learner', async (t) => {
  const db = openLocalDatabase(':memory:'),
    origin = 'https://study.test',
    now = Date.now(),
    iss = 'https://moodle.example.test',
    target = origin + '/lti/launch'
  const raw = JSON.stringify({
    issuer: iss,
    auth: iss + '/auth',
    jwks: iss + '/keys',
    clientId: 'client',
    deploymentId: 'deployment',
  })
  const { publicKey, privateKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  t.mock.method(globalThis, 'fetch', async (url: URL) => {
    assert.equal(String(url), iss + '/keys')
    return Response.json({ keys: [{ ...jwk, kid: 'key' }] })
  })
  const call = (r: Request) => ltiRoute(r, db, origin, '127.0.0.1', now, raw)
  const login = new Request(
    origin + '/lti/login?' + new URLSearchParams({ iss, target_link_uri: target, login_hint: 'login' }),
  )
  await assert.rejects(ltiRoute(login, db, origin, 'test', now), /not registered/)
  for (const deployment of ['wrong', 'deployment']) {
    const start = await call(login)
    const params = new URL(start.headers.get('location')!).searchParams
    const cookie = start.headers.get('set-cookie')!.split(';')[0]
    const claim = 'https://purl.imsglobal.org/spec/lti/claim/'
    const token = await new SignJWT({
      nonce: params.get('nonce'),
      [claim + 'deployment_id']: deployment,
      [claim + 'version']: '1.3.0',
      [claim + 'target_link_uri']: target,
      [claim + 'message_type']: 'LtiResourceLinkRequest',
      [claim + 'resource_link']: { id: 'resource' },
      [claim + 'roles']: ['Learner'],
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'key' })
      .setIssuer(iss)
      .setAudience('client')
      .setIssuedAt()
      .setExpirationTime('2m')
      .sign(privateKey)
    const post = (value = cookie) =>
      call(
        new Request(target, {
          method: 'POST',
          headers: { cookie: value },
          body: new URLSearchParams({ state: params.get('state')!, id_token: token }),
        }),
      )
    await assert.rejects(post(''), /verified/)
    if (deployment === 'wrong') await assert.rejects(post(), /verified/)
    else assert.equal((await post()).headers.get('location'), origin + '/app?from=moodle#progress')
    await assert.rejects(post(), /verified/)
  }
  assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 0)
})
