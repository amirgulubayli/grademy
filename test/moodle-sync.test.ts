import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../src/server/local-db'
import { moodleSyncRoute, moodleTutorContext, scheduledMoodleSync } from '../src/server/moodle-sync'
import type { Context } from '../src/server/http'
const host = 'learn.example.test',
  token = 'fictional_moodle_token_987',
  key = 'ab'.repeat(32)
const connect = { action: 'connect', confirm: true, host, token, courseIds: [23] }
const now = Date.UTC(2027, 0, 1),
  hour = 3600000
async function fixture(t: TestContext) {
  const db = openLocalDatabase(':memory:')
  const ctx: Context = {
    db,
    origin: 'https://study.example.test',
    now,
    user: {
      id: 'owner',
      name: 'Example',
      role: 'student',
      timezone: 'UTC',
      version: 1,
      preferences: {
        minutes: 20,
        avoidModes: [],
        instructions: '',
        analytics: false,
        host: '',
        inferModes: false,
      },
    },
  }
  await db.prepare("INSERT INTO users(id) VALUES('owner'),('other')").run()
  const state = { calls: 0, blocked: false, changed: false, partial: false, assignments: 1 }
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    state.calls++
    assert.equal(url, 'https://' + host + '/webservice/rest/server.php')
    assert.equal(init.redirect, 'manual')
    assert.equal(init.credentials, 'omit')
    const args = new URLSearchParams(String(init.body))
    assert.equal(args.get('wstoken'), token)
    if (state.blocked) return Response.json({ exception: 'bad', message: token })
    switch (args.get('wsfunction')) {
      case 'core_webservice_get_site_info':
        return Response.json({ userid: 42 })
      case 'core_enrol_get_users_courses':
        return Response.json([
          { id: 23, fullname: 'Maths ' + token },
          { id: 25, fullname: 'Private History' },
        ])
      case 'core_course_get_contents':
        assert.equal(args.get('courseid'), '23')
        assert.equal(args.get('options[0][name]'), 'excludecontents')
        return Response.json([
          { name: 'Hidden', uservisible: false },
          {
            name: 'Algebra',
            modules: [
              {
                id: 1,
                name: 'Worksheet https://bad.example/secret',
                modname: 'resource',
                url: 'https://bad.example/secret',
              },
              { id: 2, name: 'Invisible', modname: 'folder', visible: 0 },
              ...(state.changed ? [{ id: 3, name: 'Graphs', modname: 'page' }] : []),
              ...Array.from({ length: state.assignments }, (_, i) => ({
                id: 4 + i,
                name: 'Task ' + i,
                modname: 'assign',
                instance: 50 + i,
              })),
            ],
          },
        ])
      case 'mod_assign_get_assignments':
        assert.equal(args.get('courseids[0]'), '23')
        return Response.json({
          courses: [
            {
              id: 23,
              assignments: Array.from({ length: state.assignments }, (_, i) => ({
                id: 50 + i,
                cmid: 4 + i,
                duedate: now / 1000 + 1800,
              })),
            },
          ],
        })
      case 'mod_assign_get_submission_status':
        if (state.partial) return Response.json({ errorcode: 'forbidden', message: token })
        return Response.json({
          lastattempt: {
            extensionduedate: now / 1000 + (state.changed ? 14400 : 7200),
            submission: { status: state.changed ? 'submitted' : 'draft', text: 'private answer' },
          },
          feedback: {
            gradefordisplay: '8/10',
            plugins: [{ type: 'comments', editorfields: [{ text: '<p>Check signs</p> ' + token }] }],
          },
        })
      default:
        throw Error('Unexpected call')
    }
  })
  async function api(body?: unknown, owner = 'owner', sites = host, secret = key) {
    const req = new Request(
      ctx.origin + '/api/academic/moodle-sync',
      body ? { method: 'POST', body: JSON.stringify(body) } : {},
    )
    const response = await moodleSyncRoute({ ...ctx, user: { ...ctx.user, id: owner } }, req, sites, secret)
    const data = await response.text()
    for (const hidden of [token, 'private answer', 'bad.example', 'Invisible', 'Hidden', 'Private History'])
      assert.ok(!data.includes(hidden))
    return JSON.parse(data)
  }
  return { db, ctx, state, api }
}
test('Moodle sync scopes enrolment, confirmation, credentials, visible resources and student feedback', async (t) => {
  const { api, ctx, db, state } = await fixture(t)
  await assert.rejects(api({ ...connect, confirm: false }))
  await assert.rejects(api({ ...connect, host: 'untrusted.example.test' }))
  await assert.rejects(api(connect, 'owner', host, ''))
  assert.equal(state.calls, 0)
  await assert.rejects(api({ ...connect, courseIds: [99] }), /could not share/)
  const { connection } = await api(connect)
  assert.equal(connection.courses[0].name, 'Maths')
  assert.deepEqual(connection.courses[0].sections, ['Algebra'])
  assert.equal(
    connection.courses[0].resources[0].url,
    'https://learn.example.test/mod/resource/view.php?id=1',
  )
  assert.equal(connection.courses[0].partial, false)
  assert.ok(
    !JSON.stringify((await db.prepare('SELECT * FROM moodle_connections').all()).results).includes(token),
  )
  const tutor = await moodleTutorContext(ctx)
  assert.ok(tutor && !tutor.stale)
  assert.ok(!JSON.stringify(tutor).includes('https:'))
  assert.deepEqual(tutor.courses[0].assignments[0], {
    name: 'Task 0',
    dueAt: now + 2 * hour,
    grade: '8/10',
    feedback: 'Check signs',
    status: 'draft',
  })
  assert.equal((await api(undefined, 'other')).connection, null)
  await api({ action: 'disconnect', id: connection.id }, 'other')
  assert.ok((await api()).connection)
})
test('Scheduled Moodle refresh updates changed deadlines and materials once, marks failures stale, and respects disconnect', async (t) => {
  const { api, db, state, ctx } = await fixture(t)
  const { connection } = await api(connect)
  const calls = state.calls
  state.changed = true
  await scheduledMoodleSync(db, now + hour - 1, host, key)
  await scheduledMoodleSync(db, now + hour, 'other.example.test', key)
  assert.equal(state.calls, calls)
  await Promise.all([
    scheduledMoodleSync(db, now + hour, host, key),
    scheduledMoodleSync(db, now + hour, host, key),
  ])
  assert.equal(state.calls, 2 * calls)
  const update = (await api()).connection
  assert.equal(update.checked, now + hour)
  assert.equal(update.courses[0].assignments[0].dueAt, now + 4 * hour)
  assert.equal(update.changes.length, 3)
  state.blocked = true
  await scheduledMoodleSync(db, now + 2 * hour, host, key)
  assert.equal((await api()).connection.failed, true)
  assert.equal((await moodleTutorContext(ctx))?.stale, true)
  assert.equal((await api({ action: 'disconnect', id: connection.id }, 'owner', '', '')).connection, null)
  const after = state.calls
  await scheduledMoodleSync(db, now + 3 * hour, host, key)
  assert.equal(state.calls, after)
  assert.equal(await moodleTutorContext(ctx), null)
})
test('Permission changes remove grades, bounded requests cap work, account deletion clears Moodle credentials', async (t) => {
  const { api, state, db } = await fixture(t)
  const { connection } = await api(connect)
  state.assignments = 60
  state.partial = true
  const calls = state.calls
  const updated = await api({ action: 'refresh', id: connection.id })
  const course = updated.connection.courses[0]
  assert.equal(course.partial, true)
  assert.equal(course.assignments.length, 32)
  assert.equal(course.assignments[0].grade, null)
  assert.equal(state.calls - calls, 16)
  await db.prepare("DELETE FROM users WHERE id='owner'").run()
  assert.equal((await db.prepare('SELECT * FROM moodle_connections').all()).results.length, 0)
})
test('Moodle token decryption failures do not send credentials to the provider', async (t) => {
  const { api, state, db } = await fixture(t)
  await api(connect)
  const calls = state.calls
  await scheduledMoodleSync(db, now + hour, host, 'cd'.repeat(32))
  assert.equal(state.calls, calls)
  assert.equal((await api()).connection.failed, true)
})
