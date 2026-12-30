import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy } from './study-driver'
test('existing MCP sessions discover only linked, fresh course headings and stop on revocation', async (t) => {
  const { learner, origin, route, advance } = localStudy(t)
  const a = await learner(),
    b = await learner()
  const read = await a.connect('Existing chat'),
    other = await b.connect('Other learner')
  const link = () => a.api<{ token: string }>('academic/browser', { action: 'pair' })
  const publish = (token: string, data: unknown) =>
    route(origin + '/api/browser/update', {
      method: 'POST',
      headers: {
        Origin: 'chrome-extension://example',
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
  const course = { name: 'Methods 3', sections: [{ label: 'Fourier series', materials: ['Sheet 2'] }] }
  const data = { courses: [course] }
  const { token } = await link()
  assert.equal((await publish(token, { courses: [{ ...course, url: 'secret' }] })).status, 400)
  assert.equal((await publish(token, data)).status, 200)
  const visible = JSON.stringify(await read('get_study_context', {}))
  assert.match(visible, /Fourier series/)
  assert.ok(!visible.includes(token))
  assert.doesNotMatch(JSON.stringify(await other('get_study_context', {})), /Fourier series/)
  advance(151000)
  assert.doesNotMatch(JSON.stringify(await read('get_study_context', {})), /Fourier series/)
  const second = await link()
  assert.equal((await publish(token, data)).status, 401)
  assert.equal((await publish(second.token, data)).status, 200)
  await a.api('academic/browser', { action: 'stop' })
  assert.equal((await publish(second.token, data)).status, 401)
  assert.equal((await a.api('academic/browser')).browser, null)
  assert.equal((await a.web()).subjects.length, 0)
})
