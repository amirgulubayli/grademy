import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
import { routinePermission, sessionConsent } from '../src/server/session-consent'
import type { OAuth } from '../src/server/oauth'

const route = 'connections/session-consent'
type Links = { keys: { id: string; label: string; routineUntil?: number }[] }
type Read = { routineLogging: { sessionId: string; expiresAt: number } | null }

test('lesson logging is per grant and ends on stop, pause, expiry and revocation', async (t) => {
  const { learner, advance, now, db, origin } = localStudy(t)
  const { api, web, connect } = await learner()
  const first = await connect('One')
  const other = await connect('Two')
  await connect('Read', false)
  const links = async () => (await api<Links>('connections')).keys
  const keys = await links()
  const id = keys.find((k) => k.label === 'One')!.id
  const start = { type: 'key', id, action: 'start' }
  const read = async () => (await first<Read>('get_study_context')).routineLogging
  assert.equal(await read(), null)
  await api(route, { ...start, id: keys.find((k) => k.label === 'Read')!.id }, 403)
  await (await learner('Another student')).api(route, start, 403)
  await api(route, { ...start, expiresAt: now() + 86400000 }, 400)
  const subjectId = (await first('save_course', { operationId: op(), name: 'Physics', topics: ['Forces'] }))
    .id
  const end = now() + 3600000
  assert.deepEqual(await api(route, start), { expiresAt: end })
  assert.equal((await links()).find((k) => k.id === id)?.routineUntil, end)
  const session = await read()
  assert.ok(session)
  assert.equal(session.expiresAt, end)
  assert.equal((await other<Read>('get_study_context')).routineLogging, null)
  const log = {
    subjectId,
    topic: 'Forces',
    mode: 'visual',
    prompt: 'Compared balanced forces.',
    next: 'Draw a free body diagram.',
    operationId: op(),
    sessionId: session.sessionId,
  }
  await other('log_lesson', log, true)
  await first('log_lesson', { ...log, answer: 'Do not store this' }, true)
  await first('log_lesson', { ...log, minutes: 30 }, true)
  assert.equal((await web()).work.length, 0)
  const receipt = await first('log_lesson', log)
  assert.deepEqual(await first('log_lesson', log), receipt)
  const work = (await web()).work
  assert.equal(work.length, 1)
  assert.equal(work[0].kind, 'lesson')
  assert.equal(work[0].mode, 'visual')
  assert.ok(!work[0].answer && !work[0].minutes)
  await api(route, { ...start, action: 'stop' })
  assert.equal(await read(), null)
  await api(route, start)
  assert.notEqual((await read())?.sessionId, session.sessionId)
  await first('log_lesson', { ...log, operationId: op() }, true)
  const pause = async (pauseSaves: boolean) => {
    const { id, ...profile } = (await web()).profile
    await api('profile', { ...profile, preferences: { ...profile.preferences, pauseSaves } })
  }
  await pause(true)
  assert.equal(await read(), null)
  await api(route, start, 409)
  await pause(false)
  assert.equal(await read(), null)
  await api(route, start)
  const latest = await read()
  assert.ok(latest)
  advance(latest.expiresAt - now())
  await first('log_lesson', { ...log, sessionId: latest.sessionId, operationId: op() }, true)
  assert.equal(await read(), null)
  await api(route, start)
  await api('connections/revoke', { type: 'key', id })
  await api(route, start, 403)
  assert.equal(
    await routinePermission({ db, origin, now: now(), user: (await web()).profile }, 'key:' + id, true),
    null,
  )
  assert.equal((await web()).work.length, 1)
})

test('OAuth logging uses the verified grant identity rather than the client name or a supplied status ID', async (t) => {
  const { db, learner, origin, now } = localStudy(t)
  const { web } = await learner()
  const ctx = { db, origin, now: now(), user: (await web()).profile }
  const auth = {
    list: async () => [
      { id: 'first', statusId: 'one', scope: ['study:write'] },
      { id: 'second', statusId: 'two', scope: ['study:read'] },
      { id: 'legacy', scope: ['study:write'] },
    ],
  } as unknown as OAuth
  const start = (id: string) =>
    sessionConsent(
      new Request(origin, {
        method: 'POST',
        body: JSON.stringify({ type: 'oauth', id, action: 'start' }),
      }),
      ctx,
      auth,
    )
  for (const id of ['second', 'legacy', 'one']) await assert.rejects(start(id), /current connection/)
  await start('first')
  assert.ok(await routinePermission(ctx, 'oauth:one', true))
  assert.equal(await routinePermission(ctx, 'oauth:one', false), null)
  assert.equal(await routinePermission(ctx, 'oauth:two', true), null)
  assert.equal(await routinePermission(ctx, undefined, true), null)
})
