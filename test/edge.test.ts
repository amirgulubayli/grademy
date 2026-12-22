import assert from 'node:assert/strict'
import test from 'node:test'
import { edgeRequest } from '../src/server/edge'
import { random, digest } from '../src/server/identity'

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
