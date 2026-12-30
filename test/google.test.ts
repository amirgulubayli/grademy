import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import { handle } from '../src/server/app'
import { openLocalDatabase } from '../src/server/local-db'
import { digest } from '../src/server/identity'
import { publicAssetRequest } from '../src/server/edge'

const origin = 'https://grademy.test'
const broker = 'https://identity.invalid'
const apiKey = 'public-for-test'
const code = 'temporary-code'
const create = { name: 'Alex Sample', role: 'student', terms: true }

function service(db = openLocalDatabase(':memory:')) {
  const events: string[] = []
  const person = {
    sub: 'subject-one',
    email: 'sample@example.test',
    given_name: 'Alex',
    email_verified: true,
  }
  const proofs = new Set<string>()
  let failure = ''
  async function request(url: string, init: RequestInit) {
    events.push(url)
    assert.equal(init.redirect, 'manual')
    const headers = new Headers(init.headers)
    if (url === broker + '/auth/v1/token?grant_type=pkce') {
      const body = JSON.parse(String(init.body))
      assert.equal(headers.get('apikey'), apiKey)
      assert.equal(body.auth_code, code)
      proofs.add(await digest(body.code_verifier))
      if (failure === 'network') throw Error('do-not-expose-secret')
      if (failure === 'exchange') return new Response('untrusted-error', { status: 400 })
      return Response.json({
        access_token: 'temporary-broker-token',
        refresh_token: 'unused-refresh-token',
        provider_token: failure === 'provider' ? undefined : 'temporary-google-token',
        user: {
          user_metadata: { sub: 'ignored', email: 'forged@example.test' },
          identities: [
            {
              provider: failure === 'other' ? 'email' : 'google',
              identity_data: { sub: failure === 'identity' ? 'someone-else' : person.sub },
            },
          ],
        },
      })
    }
    if (url === broker + '/auth/v1/logout?scope=local') {
      assert.equal(headers.get('authorization'), 'Bearer temporary-broker-token')
      return new Response(null, { status: 204 })
    }
    assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo')
    assert.equal(headers.get('authorization'), 'Bearer temporary-google-token')
    assert.equal(headers.get('apikey'), null)
    if (failure === 'userinfo') return new Response('untrusted-error', { status: 403 })
    return Response.json(person)
  }
  function browser(enabled = true) {
    const cookies = new Map<string, string>()
    async function call(action: string, input?: unknown, expected = 200, from = origin) {
      const response = await handle(
        new Request(origin + '/api/auth/' + action, {
          method: input === undefined ? 'GET' : 'POST',
          headers: {
            Origin: from,
            'X-Grademy': '1',
            'Content-Type': 'application/json',
            Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '),
          },
          body: input === undefined ? undefined : JSON.stringify(input),
        }),
        {
          db,
          ip: 'test',
          origin,
          staticFile: async () => new Response(''),
          google: enabled ? { url: broker, publishableKey: apiKey, request } : undefined,
        },
      )
      const raw = await response.text()
      assert.equal(response.status, expected, action + ' ' + raw)
      assert.doesNotMatch(
        raw,
        /temporary-(broker|google)-token|unused-refresh-token|subject-one|forged@|untrusted-error|do-not-expose-secret/,
      )
      assert.match(response.headers.get('Cache-Control')!, /no-store/)
      for (const cookie of response.headers.getSetCookie()) {
        assert.match(
          cookie,
          /^__Host-grademy(-google)?=.+; HttpOnly; Path=\/; SameSite=Lax; Max-Age=\d+; Secure$|^__Host-grademy=; HttpOnly; Path=\/; SameSite=Lax; Max-Age=0; Secure$/,
        )
        const [key, value] = cookie.split(';')[0].split('=')
        cookies.set(key, value)
      }
      return JSON.parse(raw)
    }
    async function start(intent: 'login' | 'link' = 'login') {
      const { url, flow } = await call('google/start', { intent })
      const target = new URL(url)
      assert.equal(target.origin + target.pathname, broker + '/auth/v1/authorize')
      assert.equal(target.searchParams.get('provider'), 'google')
      assert.equal(target.searchParams.get('scopes'), 'openid')
      assert.equal(target.searchParams.get('redirect_to'), origin + '/auth/callback')
      assert.equal(target.searchParams.get('code_challenge_method'), 's256')
      assert.doesNotMatch(url, /[?&](?:key|access_token|state)=/)
      assert.ok(!url.includes(flow))
      const challenge = target.searchParams.get('code_challenge')
      assert.equal(challenge, await digest(cookies.get('__Host-grademy-google')!))
      return { flow, code }
    }
    const verify = async (intent: 'login' | 'link' = 'login') => {
      const response = await call('google/finish', await start(intent))
      assert.ok(proofs.delete(await digest(cookies.get('__Host-grademy-google')!)))
      return response
    }
    return { cookies, call, start, verify }
  }
  return {
    db,
    browser,
    events,
    person,
    fail: (v: string) => {
      failure = v
    },
  }
}

test('Google signup requires terms, binds PKCE, issues no key and returns to the same record', async () => {
  const { browser, db, events, person } = service()
  const b = browser()
  assert.deepEqual(await b.call('session'), { google: true, profile: null })
  const pending = await b.verify()
  assert.equal(pending.purpose, 'signup')
  assert.equal(pending.email, person.email)
  assert.equal(pending.name, 'Alex')
  assert.equal(events.length, 3)
  assert.match(events[2], /logout\?scope=local$/)
  assert.equal((await b.call('session')).profile, null)
  const input = { ...create, googleTicket: pending.ticket }
  await b.call('create', { ...input, terms: false }, 400)
  await b.call('create', { googleTicket: pending.ticket }, 400)
  await browser().call('create', input, 401)
  const result = await b.call('create', input)
  assert.ok(result.profile.id)
  assert.ok(!('key' in result))
  assert.deepEqual(await b.call('google/status'), { enabled: true, linked: true, hasKey: false })
  const row = await db
    .prepare('SELECT * FROM google_signins')
    .first<{ subject_hash: string; owner: string }>()
  assert.equal(row?.owner, result.profile.id)
  assert.equal(row?.subject_hash, await digest('google:subject:' + person.sub))
  assert.equal(await db.prepare('SELECT recovery_hash FROM users').first('recovery_hash'), null)
  await b.call('logout', {})
  await b.call('create', input, 401)
  person.email = 'renamed@example.test'
  assert.deepEqual((await b.verify()).profile, result.profile)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 1)
  await b.call('delete', { confirm: 'DELETE' })
  assert.equal(await db.prepare('SELECT count(*) AS n FROM google_signins').first('n'), 0)
  assert.equal((await b.verify()).purpose, 'signup')
})

test('A sign-in key owner must confirm the Google link. Email similarity never merges accounts', async () => {
  const { browser, person } = service()
  const existing = browser()
  const original = await existing.call('create', create)
  await existing.call('google/start', { intent: 'login' }, 409)
  const pending = await existing.verify('link')
  assert.equal(pending.purpose, 'link')
  assert.equal((await existing.call('google/status')).linked, false)
  const other = browser()
  await other.call('create', create)
  await other.call('google/link', { ticket: pending.ticket }, 401)
  await existing.call('google/link', { ticket: pending.ticket })
  await existing.call('google/link', { ticket: pending.ticket }, 401)
  await existing.call('google/start', { intent: 'link' }, 409)
  await other.call('google/finish', await other.start('link'), 409)
  const google = browser()
  assert.deepEqual((await google.verify()).profile, original.profile)
  person.sub = 'different-user-with-same-email'
  assert.equal((await browser().verify()).purpose, 'signup')
  await existing.call('google/unlink', { confirm: false }, 400)
  await existing.call('google/unlink', { confirm: true })
  assert.deepEqual(await existing.call('google/status'), { enabled: true, linked: false, hasKey: true })
  assert.equal((await google.call('session')).profile, null)
  assert.deepEqual((await browser().call('key', { key: original.key })).profile, original.profile)
})

test('Google cannot be removed as the last sign-in method or linked after a session changes', async () => {
  const { browser, db } = service()
  const b = browser()
  const { ticket } = await b.verify()
  const { profile } = await b.call('create', { ...create, googleTicket: ticket })
  await b.call('google/unlink', { confirm: true }, 409)
  assert.equal((await b.call('google/status')).linked, true)
  const { key } = await b.call('rotate', {})
  await b.call('google/unlink', { confirm: true })
  const old = await b.verify('link')
  await b.call('logout', {})
  assert.equal((await b.call('key', { key })).profile.id, profile.id)
  await b.call('google/link', { ticket: old.ticket }, 401)
  await db.prepare('UPDATE sessions SET created_at=0').run()
  await b.call('google/start', { intent: 'link' }, 403)
})

test('Google login resists tab mixups, expired requests, cross-origin posts and replay', async () => {
  const { browser, db, events } = service()
  const b = browser()
  await b.call('google/start', { intent: 'login' }, 403, 'https://other.invalid')
  await b.call('google/start', { intent: 'link' }, 409)
  const first = await b.start()
  await browser().call('google/finish', first, 401)
  const second = await b.start()
  await b.call('google/finish', first, 401)
  await db.prepare('UPDATE challenges SET expires_at=0').run()
  await b.call('google/finish', second, 401)
  assert.equal(events.length, 0)
  const third = await b.start()
  await b.call('google/finish', third)
  await b.call('google/finish', third, 401)
  assert.equal(events.length, 3)
})

test('Unverified or mismatched Google responses fail without leaking provider details', async () => {
  const { person, fail, browser, db } = service()
  const b = browser()
  for (const reason of ['other', 'identity', 'provider', 'network', 'exchange', 'userinfo', 'unverified']) {
    fail(reason)
    person.email_verified = reason !== 'unverified'
    await b.call('google/finish', await b.start(), 401)
  }
  assert.equal((await b.call('session')).profile, null)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM challenges').first('n'), 0)
})

test('Concurrent Google signups create exactly one account and no orphaned records', async () => {
  const { db, browser } = service()
  const a = browser(),
    b = browser()
  const [left, right] = await Promise.all([a.verify(), b.verify()])
  await a.call('create', { ...create, googleTicket: left.ticket })
  await b.call('create', { ...create, googleTicket: right.ticket }, 409)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 1)
  assert.equal((await b.call('session')).profile, null)
})

test('Unconfigured sites keep private key signup and the callback shell strips all credentials', async () => {
  const b = service().browser(false)
  assert.deepEqual(await b.call('session'), { profile: null })
  await b.call('google/start', { intent: 'login' }, 404)
  await b.call('create', { ...create, googleTicket: 'x'.repeat(43) }, 404)
  assert.ok((await b.call('create', create)).key)
  assert.deepEqual(await b.call('google/status'), { enabled: false })
  const asset = publicAssetRequest(
    new Request(origin + '/auth/callback?code=secret', { headers: { Cookie: 'private' } }),
  )
  assert.equal(asset?.url, origin + '/')
  assert.equal(asset?.headers.get('Cookie'), null)
})

test('D1 preserves the original account across Google signup, key recovery and deletion', async (t) => {
  const { Miniflare } = await import('miniflare')
  const worker = new Miniflare({
    host: '127.0.0.1',
    port: 0,
    cf: false,
    workers: [
      {
        config: {
          name: 'grademy-identity-test',
          compatibilityDate: '2026-12-10',
          env: { DB: { type: 'd1', name: 'disposable-google' } },
          manifest: {
            mainModule: 'index.js',
            modules: {
              'index.js': {
                type: 'esm',
                contents: 'export default { fetch() { return new Response(null, {status: 404}) } }',
              },
            },
          },
        },
        dev: { rootPath: process.cwd() },
      },
    ],
  })
  t.after(() => worker.dispose())
  const db = await worker.getD1Database('DB')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir)
    .filter((v) => v.endsWith('.sql'))
    .sort()) {
    const statements = readFileSync(new URL(file, dir), 'utf8')
      .replace(/^--.*$/gm, '')
      .split(/;(?!\s*END;)/i)
      .map((s) => s.trim())
      .filter(Boolean)
    await db.batch(statements.map((s) => db.prepare(s)))
  }
  const { browser } = service(db as unknown as D1Database)
  const owner = browser(),
    returning = browser()
  const { ticket } = await owner.verify()
  const { profile } = await owner.call('create', { ...create, googleTicket: ticket })
  assert.deepEqual((await returning.verify()).profile, profile)
  await returning.call('google/unlink', { confirm: true }, 409)
  const { key } = await returning.call('rotate', {})
  await returning.call('google/unlink', { confirm: true })
  assert.equal((await owner.call('session')).profile, null)
  assert.deepEqual((await owner.call('key', { key })).profile, profile)
  const pending = await owner.verify('link')
  await owner.call('google/link', { ticket: pending.ticket })
  assert.equal((await owner.call('google/status')).linked, true)
  await owner.call('delete', { confirm: 'DELETE' })
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM google_signins').first('n'), 0)
})
