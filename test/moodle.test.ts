import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { handle } from '../src/server/app'
import { openLocalDatabase } from '../src/server/local-db'

const host = 'learn.example.test'
const token = 'fictional_moodle_token_123'
const login = { host, token }
const path = 'academic/moodle'
async function service(t: TestContext) {
  const db = openLocalDatabase(':memory:')
  const origin = 'https://study.test'
  const methods: string[] = []
  let cookie = '',
    account = '',
    fail = false
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://' + host + '/webservice/rest/server.php')
    assert.equal(init.method, 'POST')
    assert.equal(init.credentials, 'omit')
    assert.equal(init.redirect, 'manual')
    const args = new URLSearchParams(String(init.body))
    assert.equal(args.get('wstoken'), token)
    const method = args.get('wsfunction')!
    methods.push(method)
    if (fail) return Response.json({ exception: 'Permission denied', message: token })
    if (method === 'core_webservice_get_site_info')
      return Response.json({ userid: 12, fullname: 'Ignored name' })
    if (method === 'core_enrol_get_users_courses') {
      assert.equal(args.get('userid'), '12')
      return Response.json([{ id: 7, fullname: '<b>Modelling</b> ' + token, summary: 'Ignored summary' }])
    }
    assert.equal(method, 'core_course_get_contents')
    assert.equal(args.get('courseid'), '7')
    return Response.json([
      { name: 'General' },
      { name: 'Hidden', uservisible: false },
      { name: '<b>Rates</b> ' + token, modules: [{ name: 'Private file' }] },
      { name: 'Rates' },
      { name: 'Growth https://example.test/private' },
    ])
  })
  async function api(route: string, data?: unknown, status = 200, moodleHosts = host) {
    const response = await handle(
      new Request(origin + '/api/' + route, {
        method: data === undefined ? 'GET' : 'POST',
        headers: {
          origin,
          cookie,
          'Content-Type': 'application/json',
          'X-Grademy': '1',
          ...(account ? { 'X-Grademy-Account': account } : {}),
        },
        body: JSON.stringify(data),
      }),
      { db, origin, ip: 'local', moodleHosts, staticFile: async () => new Response('') },
    )
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie')!.split(';')[0]
    const body = await response.text()
    assert.ok(!body.includes(token), 'Never return the Moodle token')
    assert.equal(response.status, status, route + ' ' + body.slice(0, 140))
    return JSON.parse(body)
  }
  await api('auth/create', { name: 'Example', timezone: 'Europe/London', adult: true })
  account = (await api('workspace')).profile.id
  return {
    db,
    api,
    methods,
    deny: () => {
      fail = true
    },
  }
}

test('Moodle is opt-in and uses only the configured host, without forwarding service errors', async (t) => {
  const { api, methods, deny } = await service(t)
  assert.deepEqual(await api(path, undefined, 200, ''), { sites: [] })
  await api(path, login, 403, '')
  await api(path, { ...login, host: 'outside.example.test' }, 400)
  assert.deepEqual(methods, [])
  deny()
  await api(path, login, 422)
  assert.deepEqual(methods, ['core_webservice_get_site_info'])
})

test('Moodle previews visible enrolled outlines and saves only the approved course, without credentials', async (t) => {
  const { api, methods, db } = await service(t)
  assert.deepEqual(await api(path, login), { courses: [{ id: 7, name: 'Modelling' }] })
  await api(path, { ...login, courseId: 8 }, 422)
  assert.ok(!methods.includes('core_course_get_contents'))
  const request = { ...login, courseId: 7 }
  const result = await api(path, request)
  assert.deepEqual(result.proposal.modules[0].objectives, [{ label: 'Rates' }, { label: 'Growth' }])
  assert.deepEqual((await api('workspace')).subjects, [])
  const before = methods.length
  const input = { ...result, operationId: crypto.randomUUID(), confirm: true }
  await api(path, { action: 'apply', input: { ...input, confirm: false } }, 400)
  const receipt = await api(path, { action: 'apply', input })
  assert.deepEqual(await api(path, { action: 'apply', input }), receipt)
  assert.equal(methods.length, before)
  await api(path, request, 409)
  const { subjects } = await api('workspace')
  assert.equal(subjects.length, 1)
  assert.equal(subjects[0].name, 'Modelling')
  assert.deepEqual(subjects[0].topics, ['Rates', 'Growth'])
  assert.equal(subjects[0].materials[0].issuer, host)
  for (const table of ['subjects', 'receipts', 'study_updates', 'limits']) {
    const rows = await db.prepare('SELECT * FROM ' + table).all()
    assert.ok(!JSON.stringify(rows.results).includes(token), 'Credential found in ' + table)
  }
})
