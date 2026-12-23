import assert from 'node:assert/strict'
import test from 'node:test'
import { edgeRequest, gatewayError, publicAssetRequest } from '../src/server/edge'
import { secureResponse } from '../src/server/app'
import { random, digest } from '../src/server/identity'

test('The landing page and setup bundle need no session or gateway identity', async () => {
  const origin = 'https://original.example'
  for (const path of ['/', '/setup?ai=Claude', '/privacy', '/support/', '/terms', '/?code=private']) {
    const req = new Request(origin + path, {
      headers: {
        Accept: 'text/html',
        Cookie: 'session=private',
        Authorization: 'Bearer private',
        'X-Grademy-Edge': 'invalid',
        'X-Grademy-Visitor': 'unknown',
        'X-Forwarded-Host': 'wrong.example',
      },
    })
    assert.equal(await edgeRequest(req), null)
    const page = publicAssetRequest(req)
    assert.ok(page)
    assert.equal(page.url, origin + '/')
    assert.deepEqual([...page.headers], [['accept', 'text/html']])
    const response = secureResponse(page, new Response('public'))
    assert.equal(response.headers.get('Cache-Control'), 'private, no-store')
    assert.equal(response.headers.get('X-Frame-Options'), 'DENY')
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
    assert.ok(response.headers.has('Content-Security-Policy'))
    assert.ok(response.headers.has('Strict-Transport-Security'))
  }
  for (const path of [
    '/assets/index-x_12.js',
    '/assets/index-a82.css',
    '/grademy.svg',
    '/nunito.woff2',
    '/percentages.txt',
    '/grademy.zip',
    '/notices.txt',
  ]) {
    const asset = publicAssetRequest(
      new Request(origin + path + '?cache=1', {
        method: 'HEAD',
        headers: { 'If-None-Match': '"etag"', Cookie: 'private' },
      }),
    )
    assert.equal(asset?.method, 'HEAD')
    assert.equal(asset.url, origin + path)
    assert.deepEqual([...asset.headers], [['if-none-match', '"etag"']])
  }
})

test('Public delivery excludes protected routes, arbitrary files and writes', () => {
  for (const path of [
    '/app',
    '/authorize',
    '/api/auth/session',
    '/api/workspace',
    '/api/health',
    '/api/export',
    '/mcp',
    '/mcp/',
    '/.well-known/oauth-authorization-server',
    '/oauth/token',
    '/health',
    '/assets/../app',
    '/assets/other/file.js',
    '/assets/script.js.map',
    '/setup/app',
    '/unknown',
  ]) {
    assert.equal(publicAssetRequest(new Request('https://original.example' + path)), null, path)
  }
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) {
    for (const path of ['/', '/setup', '/assets/index.js']) {
      assert.equal(publicAssetRequest(new Request('https://original.example' + path, { method })), null)
    }
  }
})

test('A direct request keeps its original host, and forwarded headers alone do not change identity', async () => {
  const request = new Request('https://original.example/api/health', {
    headers: {
      'X-Forwarded-Host': 'wrong.example',
      'X-Grademy-Visitor': '192.0.2.5',
      'CF-Connecting-IP': '192.0.2.1',
    },
  })
  const direct = await edgeRequest(request)
  assert.equal(direct?.request, request)
  assert.equal(direct.ip, '192.0.2.1')
  const claimed = new Request(request, {
    headers: { 'X-Grademy-Edge': random(), 'X-Grademy-Visitor': '192.0.2.6' },
  })
  assert.equal(await edgeRequest(claimed), null)
  assert.equal(
    await edgeRequest(claimed, { origin: 'https://study.example', digest: await digest(random()) }),
    null,
  )
})

test('A configured proxy transports bodies, cookies and query strings only to its fixed origin', async () => {
  const key = random()
  const config = { origin: 'https://study.example', digest: await digest(key) }
  const make = (ip = '2001:db8::1') =>
    new Request('https://origin.example//untrusted.test/mcp?param=a%2Bb', {
      method: 'POST',
      body: 'test body',
      headers: {
        'X-Grademy-Edge': key,
        'X-Grademy-Visitor': ip,
        'X-Forwarded-Host': 'wrong.example',
        cookie: 'sample=1',
        Authorization: 'Bearer sample',
      },
    })
  assert.equal(await edgeRequest(make('untrusted'), config), null)
  assert.equal(await edgeRequest(make(), { ...config, origin: 'http://study.example' }), null)
  const v = await edgeRequest(make(), config)
  assert.ok(v)
  assert.equal(v.request.url, 'https://study.example//untrusted.test/mcp?param=a%2Bb')
  assert.equal(v.ip, '2001:db8::1')
  assert.equal(v.request.headers.get('X-Grademy-Edge'), null)
  assert.equal(v.request.headers.get('X-Forwarded-Host'), null)
  assert.equal(v.request.headers.get('cookie'), 'sample=1')
  assert.equal(v.request.headers.get('Authorization'), 'Bearer sample')
  assert.equal(await v.request.text(), 'test body')
})

test('Verified gateway socket addresses keep the same rate limit across connections', async () => {
  const key = random()
  const config = { origin: 'https://study.example', digest: await digest(key) }
  const request = (visitor: string) =>
    new Request('https://origin.example/app', {
      headers: { 'X-Grademy-Edge': key, 'X-Grademy-Visitor': visitor },
    })
  for (const [visitor, expected] of [
    ['192.0.2.8', '192.0.2.8'],
    ['192.0.2.8:49152', '192.0.2.8'],
    ['192.0.2.8:49153', '192.0.2.8'],
    ['[2001:db8::1]', '2001:db8::1'],
    ['[2001:db8::1]:443', '2001:db8::1'],
    ['2001:DB8:0:0:0:0:0:1', '2001:db8::1'],
    ['2001:db8::1:443', '2001:db8::1:443'],
  ]) {
    const edge = await edgeRequest(request(visitor), config)
    assert.equal(edge?.ip, expected, visitor)
    assert.equal(edge.request.url, 'https://study.example/app')
    assert.equal(edge.request.headers.has('X-Grademy-Visitor'), false)
  }
  for (const visitor of [
    'bad',
    '999.0.0.1',
    '192.0.2.8:65536',
    '[2001:db8::1]:invalid',
    '192.0.2.8, 192.0.2.9',
    ':::',
    '192.0.2.8/24',
    '[::1]@wrong.example',
    '[192.0.2.8]',
  ]) {
    assert.equal(await edgeRequest(request(visitor), config), null, visitor)
  }
})

test('Only a verified gateway can use the shared limit when the visitor address is unavailable', async () => {
  const key = random()
  const config = { origin: 'https://study.example', digest: await digest(key) }
  const make = (secret: string, extra: Record<string, string> = {}) =>
    new Request('https://origin.example/api/auth/session', {
      headers: { 'X-Grademy-Edge': secret, 'X-Forwarded-For': '192.0.2.5', ...extra },
    })
  const missing = await edgeRequest(make(key), config)
  const empty = await edgeRequest(
    make(key, {
      'X-Grademy-Visitor': '',
      'X-Forwarded-For': '192.0.2.20',
    }),
    config,
  )
  assert.ok(missing && empty)
  assert.equal(missing.ip, 'shared-gateway')
  assert.equal(empty.ip, missing.ip)
  assert.equal(missing.request.url, 'https://study.example/api/auth/session')
  assert.equal(missing.request.headers.get('X-Forwarded-For'), null)
  assert.equal(missing.request.headers.get('X-Grademy-Edge'), null)
  assert.equal(await edgeRequest(make(key)), null)
  assert.equal(await edgeRequest(make(''), config), null)
  assert.equal(await edgeRequest(make(random()), config), null)
  assert.equal(await edgeRequest(make(random(), { 'X-Grademy-Visitor': '[::1]:443' }), config), null)
})

test('Gateway rejections offer a browser retry and never echo request details or replay a write', async () => {
  for (const [method, accept] of [
    ['GET', 'text/html'],
    ['GET', 'application/json'],
    ['POST', 'text/html'],
  ]) {
    const request = new Request('https://origin.example/authorize?state=private-state', {
      method,
      headers: { Accept: accept, 'X-Grademy-Edge': 'private-key', Authorization: 'Bearer private-token' },
    })
    const response = gatewayError(request)
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('Cache-Control'), 'no-store')
    assert.equal(response.headers.get('Location'), null)
    const body = await response.text()
    assert.doesNotMatch(body, /private-|origin\.example/)
    if (method === 'GET' && accept === 'text/html') {
      assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer')
      assert.match(body, /<a href="">Try again<\/a>/)
    } else {
      assert.match(JSON.parse(body).error, /try again/i)
    }
  }
})
