import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { type CheckInSettings, defaultRule, minute, type ReminderRule } from '../src/domain/checkins'
import type { Workspace } from '../src/domain/types'
import { bytesToString, clearExpired, random } from '../src/server/identity'
import { openLocalDatabase } from '../src/server/local-db'
import { handle } from '../src/server/app'
import { runCheckIns } from '../src/server/checkin-dispatch'
import { pushConfig, supportedBroker, type PushConfig } from '../src/server/push'
import { publicAssetRequest } from '../src/server/edge'

const origin = 'https://school.test'
const op = () => crypto.randomUUID()
const daily: ReminderRule = { ...defaultRule, mode: 'daily', time: '12:01' }
const day = 24 * 60 * minute
async function fixture(t: TestContext, rule = daily) {
  let at = Date.parse('2027-01-11T12:00:00Z')
  t.mock.method(Date, 'now', () => at)
  const db = openLocalDatabase(':memory:')
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])
  const pub = bytesToString(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey)))
  const priv = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d!
  const recipient = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/' + op(),
    expirationTime: null,
    keys: {
      p256dh: bytesToString(new Uint8Array(await crypto.subtle.exportKey('raw', recipient.publicKey))),
      auth: random(16),
    },
  }
  const env = {
    GRADEMY_PUSH_ENABLED: 'on',
    VAPID_PUBLIC_KEY: pub,
    VAPID_PRIVATE_KEY: priv,
    VAPID_SUBJECT: 'mailto:operator@example.test',
  }
  assert.equal(pushConfig({ ...env, GRADEMY_PUSH_ENABLED: 'off' }), undefined)
  const checked = pushConfig(env)
  assert.ok(checked)
  const packets: RequestInit[] = []
  let status = 201
  const push: PushConfig = {
    ...checked,
    request: async (url, body) => {
      assert.equal(url, subscription.endpoint)
      packets.push(body)
      if (status === 0) throw new Error('Timeout after a possible handoff')
      return new Response(null, { status })
    },
  }
  let cookie = ''
  async function api<T = Record<string, unknown>>(path: string, body?: unknown, code = 200) {
    const request = new Request(origin + '/api/' + path, {
      headers: { cookie, origin, 'X-Grademy': '1', 'Content-Type': 'application/json' },
      method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const res = await handle(request, {
      db,
      origin,
      push,
      ip: 'fixture',
      staticFile: async () => new Response(''),
    })
    const value = (await res.json()) as T
    if (res.headers.has('set-cookie')) cookie = res.headers.get('set-cookie')!.split(';')[0]
    assert.equal(res.status, code, path + ' ' + String((value as { error?: string }).error ?? ''))
    return value
  }
  const web = () => api<Workspace>('workspace')
  const settings = () => api<CheckInSettings>('checkins')
  const account = await api('auth/create', {
    name: 'Example learner',
    timezone: 'Europe/London',
    adult: true,
  })
  const user = (await web()).profile
  const subjectId = String(
    (
      await api('study/save_course', {
        name: 'Fictional chemistry',
        topics: ['Concentration'],
        operationId: op(),
      })
    ).id,
  )
  const action = async (action: string, fields: Record<string, unknown> = {}, code = 200) =>
    api('checkins', { operationId: op(), revision: (await settings()).revision, action, ...fields }, code)
  const preview = await api('checkins', { action: 'preview', rule })
  await action('save', { rule, seal: preview.seal })
  const enable = () => action('enable', { consent: true, label: 'Tablet', subscription })
  await enable()
  const tick = (extra: Parameters<typeof runCheckIns>[2] = {}) => runCheckIns(db, push, { now: at, ...extra })
  const jobs = () =>
    db
      .prepare('SELECT id,state,owner,due_at,ready_at,generation FROM checkin_dispatch ORDER BY due_at')
      .all<{
        id: string
        state: string
        owner: string
        due_at: number
        ready_at: number
        generation: number
      }>()
      .then((r) => r.results)
  return {
    api,
    web,
    settings,
    account,
    db,
    push,
    packets,
    user,
    subjectId,
    subscription,
    enable,
    action,
    tick,
    jobs,
    now: () => at,
    advance: (ms: number) => {
      at += ms
    },
    setStatus: (s: number) => {
      status = s
    },
  }
}

async function linkedHomework(t: TestContext, start: string) {
  const f = await fixture(t)
  const { db, user, subjectId, api, now } = f
  const teacher = op(),
    room = op(),
    membership = op(),
    assignmentId = op()
  await db.batch([
    db.prepare("INSERT INTO users(id,name) VALUES(?,'Teacher')").bind(teacher),
    db.prepare("INSERT INTO classrooms(id,owner,name) VALUES(?,?,'Laboratory')").bind(room, teacher),
    db
      .prepare(
        "INSERT INTO shares(id,owner,guest,room,scope,claim_until,expires,approved,snapshot) VALUES(?,?,?,?,'class',?,?,1,'')",
      )
      .bind(membership, teacher, user.id, room, now() + 1000, now() + day),
    db
      .prepare(
        "INSERT INTO assignments(id,room,topic,question,due) VALUES(?,?,'Concentration','Private class task','2027-01-15')",
      )
      .bind(assignmentId, room),
  ])
  const plan = {
    version: 0,
    change: {
      rules: [{ kind: 'free', date: '2027-01-11', start, end: start === '12:01' ? '12:21' : '12:50' }],
      assessment: {
        assignmentId,
        type: 'homework',
        title: 'Worksheet',
        subjectId,
        dueDate: '2027-01-15',
        minutes: 20,
        topics: ['Concentration'],
      },
    },
  }
  const preview = await api('academic/preview', plan)
  assert.equal(preview.canApply, true, JSON.stringify(preview.issues))
  await api('academic/apply', { ...plan, confirm: true, operationId: op(), previewId: preview.previewId })
  const submit = async () => {
    await api('sharing', { action: 'submit', membership, id: assignmentId, revision: 1, answer: 'My work' })
  }
  return { ...f, submit, membership, assignmentId }
}

test('G13.6 · submitting a linked class assignment after the lease suppresses its alert', async (t) => {
  const { web, advance, tick, packets, submit } = await linkedHomework(t, '12:01')
  advance(minute)
  const before = await web()
  assert.equal(before.checkins?.prompt?.kind, 'block')
  const result = await tick({ beforeHandoff: submit })
  const after = await web()
  assert.equal(after.academic!.assessments[0].submission, 'submitted')
  assert.equal(before.sync?.revision, after.sync?.revision)
  assert.notEqual(before.sync?.classroomRevision, after.sync?.classroomRevision)
  assert.equal(result.errors, 0)
  assert.equal(result.suppressed, 1)
  assert.equal(packets.length, 0)
})

test('G12.3 · a stale daily reply cannot dismiss a changed class plan on a second device', async (t) => {
  const { web, advance, action, submit, membership, assignmentId } = await linkedHomework(t, '12:30')
  advance(minute)
  const before = (await web()).checkins!.prompt!
  assert.equal(before.kind, 'daily')
  await submit()
  const after = (await web()).checkins!.prompt!
  assert.equal(after.kind, 'daily')
  assert.equal(after.revision, before.revision)
  assert.notEqual(after.id, before.id)
  assert.ok(!JSON.stringify(after).includes(membership))
  assert.ok(!JSON.stringify(after).includes(assignmentId))
  await action('respond', { id: before.id, answer: 'today' }, 409)
  assert.deepEqual((await web()).checkins!.prompt, after)
  await action('respond', { id: after.id, answer: 'today' })
  assert.equal((await web()).checkins!.prompt, null)
})

test('G13.3 · unavailable timetables and the start of a protected class suppress dispatch', async (t) => {
  const { api, advance, packets, tick, subjectId, jobs } = await fixture(t)
  const plan = {
    version: 0,
    change: {
      rules: [
        { kind: 'holiday', date: '2027-01-11', start: '00:00', end: '24:00' },
        { kind: 'class', subjectId, date: '2027-01-12', start: '12:02', end: '13:00' },
      ],
    },
  }
  const preview = await api('academic/preview', plan)
  assert.equal(preview.canApply, true, JSON.stringify(preview.issues))
  await api('academic/apply', { ...plan, confirm: true, operationId: op(), previewId: preview.previewId })
  advance(minute)
  const rollback = await tick({ study: { academic: false } })
  assert.equal(rollback.errors, 0)
  assert.equal(rollback.suppressed, 1)
  advance(day)
  const delayed = await tick({ now: undefined, beforeHandoff: async () => advance(minute) })
  assert.equal(delayed.errors, 0)
  assert.equal(delayed.suppressed, 1)
  assert.equal((await jobs()).filter((j) => j.state === 'suppressed').length, 2)
  assert.equal(packets.length, 0)
})

test('a push broker redirect is a failed delivery and is never followed or retried', async (t) => {
  const { advance, tick, packets, setStatus } = await fixture(t)
  setStatus(307)
  advance(minute)
  assert.equal((await tick()).failed, 1)
  assert.equal(packets[0].redirect, 'manual')
  advance(minute)
  assert.equal((await tick()).checked, 0)
  assert.equal(packets.length, 1)
})

test('browser push registration is explicit, encrypted to its browser broker and never double-dispatched', async (t) => {
  const { api, settings, action, packets, advance, tick, jobs, subscription, web } = await fixture(t)
  const browser = await settings()
  assert.ok(browser.device?.here)
  assert.equal(browser.device.label, 'Tablet')
  assert.ok(browser.publicKey)
  const transfer = JSON.stringify(await api('export'))
  assert.ok(!transfer.includes(subscription.endpoint))
  assert.ok(!transfer.includes(subscription.keys.auth))
  assert.ok(!JSON.stringify(browser).includes(subscription.keys.p256dh))
  const before = await web()
  advance(minute)
  const concurrent = await Promise.all([tick(), tick()])
  assert.equal(
    concurrent.reduce((n, r) => n + r.accepted, 0),
    1,
  )
  assert.equal((await jobs())[0].state, 'accepted')
  assert.equal(packets.length, 1)
  const packet = packets[0]
  assert.equal(packet.redirect, 'manual')
  assert.equal(packet.credentials, 'omit')
  const headers = new Headers(packet.headers)
  assert.equal(headers.get('content-encoding'), 'aes128gcm')
  assert.ok(headers.has('authorization'))
  assert.ok(packet.body instanceof Uint8Array)
  assert.equal(packet.body.byteLength, 4096)
  assert.ok(!new TextDecoder().decode(packet.body).includes('Fictional chemistry'))
  const current = (await web()).checkins!.prompt!
  assert.equal(current.kind, 'daily')
  await action('respond', { id: current.id, answer: 'later' })
  advance(30 * minute)
  assert.equal((await tick()).accepted, 1)
  const due = (await web()).checkins!.prompt!
  assert.equal(due.id, current.id)
  await action('respond', { id: due.id, answer: 'later' }, 409)
  await action('respond', { id: due.id, answer: 'today' })
  assert.equal((await tick()).accepted, 0)
  assert.equal(packets.length, 2)
  assert.equal((await web()).sync?.revision, before.sync?.revision)
})
test('a provider timeout is ambiguous, an expired device is removed and no queued burst follows', async (t) => {
  const { advance, packets, tick, jobs, setStatus, settings } = await fixture(t)
  advance(minute)
  setStatus(0)
  assert.equal((await tick()).ambiguous, 1)
  assert.equal((await jobs())[0].state, 'ambiguous')
  advance(3 * minute)
  assert.equal((await tick()).checked, 0)
  assert.equal(packets.length, 1)
  advance(day - 3 * minute)
  setStatus(410)
  assert.equal((await tick()).gone, 1)
  assert.equal((await settings()).device, undefined)
  advance(7 * day)
  await tick()
  assert.equal(packets.length, 2)
})
test('one explicit test click is retry-safe, removing a device mid-lease prevents delivery and logout clears consent', async (t) => {
  const { api, web, advance, settings, action, jobs, tick, packets, enable, account } = await fixture(t)
  const testInput = { operationId: op(), revision: (await settings()).revision, action: 'test' }
  assert.equal((await api('checkins', testInput)).state, 'accepted')
  assert.equal((await api('checkins', testInput)).state, 'accepted')
  assert.equal(packets.length, 1)
  advance(minute)
  const result = await tick({
    beforeHandoff: async () => {
      await action('disable')
    },
  })
  assert.equal(result.accepted, 0)
  assert.equal(packets.length, 1)
  assert.equal((await settings()).device, undefined)
  await enable()
  const snap = await web()
  await api('auth/logout', {})
  await api('auth/key', { key: account.key })
  assert.equal((await settings()).device, undefined)
  assert.equal((await web()).profile.id, snap.profile.id)
  advance(day)
  await tick()
  assert.equal(packets.length, 1)
  await api('auth/key', { key: account.key })
  await api('auth/delete', { confirm: 'DELETE' })
  assert.deepEqual(await jobs(), [])
})
test('a sleeping host skips stale due times, rescues an abandoned lease and pauses after three unanswered reminders', async (t) => {
  const { api, advance, settings, tick, db, jobs, now, packets, action } = await fixture(t)
  advance(20 * minute)
  assert.equal((await tick()).suppressed, 1)
  assert.equal(packets.length, 0)
  const job = (await jobs()).find((r) => r.state === 'pending')!
  await db
    .prepare("UPDATE checkin_dispatch SET state='leased',lease='lost',ready_at=? WHERE id=?")
    .bind(job.due_at + minute, job.id)
    .run()
  advance(job.due_at - now())
  assert.equal((await tick()).checked, 0)
  advance(minute)
  assert.equal((await tick()).accepted, 1)
  for (let i = 0; i < 2; i++) {
    advance(day)
    assert.equal((await tick()).accepted, 1)
  }
  // Merely opening another task cannot renew delivery consent.
  advance(10 * minute)
  await api('study/save_course', { name: 'A separate course', operationId: crypto.randomUUID() })
  advance(-10 * minute)
  advance(day)
  await tick()
  assert.equal((await settings()).pauseUntil, 'unanswered')
  assert.equal(packets.length, 3)
  await api('workspace')
  advance(day)
  await tick()
  assert.equal(packets.length, 3)
  await action('resume')
  assert.equal((await settings()).pauseUntil, null)
  advance(day)
  assert.equal((await tick()).accepted, 1)
})
test('G13.5 · a weekly question on a daily schedule cannot postpone the three-alert stop', async (t) => {
  const { advance, settings, tick, packets, web } = await fixture(t, { ...daily, weeklyDay: 1 })
  advance(minute)
  assert.equal((await web()).checkins?.prompt?.kind, 'weekly')
  for (let n = 0; n < 3; n++) {
    assert.equal((await tick()).accepted, 1)
    advance(day)
  }
  assert.equal((await tick()).accepted, 0)
  assert.equal((await settings()).pauseUntil, 'unanswered')
  assert.equal(packets.length, 3)
  advance(8 * day)
  await tick()
  assert.equal((await web()).checkins?.paused, true)
  assert.equal(packets.length, 3)
})

test('guard travel, expired sessions and mid-flight answers without moving the learner’s study work', async (t) => {
  const { api, advance, web, tick, action, packets, settings } = await fixture(t)
  advance(minute)
  const snap = await web()
  const prompt = snap.checkins!.prompt!
  const result = await tick({
    beforeHandoff: async () => {
      await action('respond', { id: prompt.id, answer: 'today' })
    },
  })
  assert.equal(result.accepted, 0)
  const { id, ...profile } = snap.profile
  await api('profile', { ...profile, timezone: 'America/New_York' })
  assert.equal((await web()).checkins?.reconfirmTimezone, true)
  const updated = await settings()
  assert.deepEqual(updated.next, [])
  assert.equal(updated.zoneChanged, true)
  advance(day)
  await tick()
  assert.equal(packets.length, 0)
  advance(31 * day)
  await tick()
  assert.equal(packets.length, 0)
})

test('browser registration links and return URL contain no account information', () => {
  for (const name of ['manifest.webmanifest', 'study-push.js']) {
    const request = publicAssetRequest(
      new Request(origin + '/' + name + '?discard=1', {
        headers: { cookie: 'private', authorization: 'private' },
      }),
    )
    assert.equal(request?.url, origin + '/' + name)
    assert.deepEqual(Array.from(request!.headers), [])
  }
  assert.ok(supportedBroker('https://updates.push.services.mozilla.com/wpush/v2/token'))
  assert.ok(supportedBroker('https://web.push.apple.com/token'))
  assert.ok(supportedBroker('https://fcm.googleapis.com/wp/token'))
  assert.equal(supportedBroker('https://study.example/reminder'), false)
  assert.equal(supportedBroker('http://fcm.googleapis.com/wp/token'), false)
})
test('a running paper suppresses ordinary and test notifications even after an earlier preview', async (t) => {
  const { api, subjectId, web, action, advance, tick, packets } = await fixture(t)
  const paper = await api('papers', {
    subjectId,
    operationId: op(),
    starter: 'rates',
    minutes: 10,
    notesAllowed: false,
  })
  await api('papers/' + paper.id + '/start', {})
  advance(minute)
  assert.ok(!(await web()).checkins?.prompt)
  assert.equal((await tick()).suppressed, 1)
  assert.equal((await action('test')).state, 'suppressed')
  advance(15 * minute)
  await tick()
  assert.equal(packets.length, 0)
})
test('routine cleanup works with outbound delivery disabled and preserves subjects and settings', async (t) => {
  const { db, advance, now, web, tick, action } = await fixture(t)
  advance(minute)
  await tick()
  const prompt = (await web()).checkins!.prompt!
  await action('respond', { id: prompt.id, answer: 'today' })
  const count = (table: string) => db.prepare('SELECT count(*) AS n FROM ' + table).first('n')
  assert.equal(await count('checkin_responses'), 1)
  advance(9 * day)
  await clearExpired(db, now())
  assert.equal(await count('checkin_responses'), 0)
  assert.ok(Number(await count('checkin_dispatch')) > 0)
  advance(51 * day)
  await clearExpired(db, now())
  assert.equal(await count('checkin_dispatch'), 0)
  assert.equal(await count('checkin_devices'), 0)
  assert.equal(await count('checkin_settings'), 1)
  assert.equal(await count('subjects'), 1)
})
test('the due-time query uses the index and touches a bounded set during a simulated peak', async (t) => {
  const { db, user, advance, now, tick, packets } = await fixture(t)
  await db
    .prepare(
      "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<2500) INSERT INTO checkin_dispatch(id,owner,installation,schedule_version,local_day,occurrence,generation,due_at,expires_at,ready_at) SELECT 'fixture'||x,?,'disabled',1,'2027-01-12','later'||x,0,?+x,?+x,?+x FROM n",
    )
    .bind(user.id, now() + day, now() + day + minute, now() + day)
    .run()
  const plan = await db
    .prepare(
      "EXPLAIN QUERY PLAN SELECT id FROM checkin_dispatch WHERE ready_at<=? AND state IN ('pending','leased') ORDER BY ready_at LIMIT ?",
    )
    .bind(now(), 8)
    .all()
  assert.match(JSON.stringify(plan.results), /checkin_dispatch_due/)
  const original = (await db
    .prepare('SELECT id FROM checkin_dispatch ORDER BY ready_at LIMIT 1')
    .first<string>('id'))!
  advance(minute)
  const result = await tick({ limit: 4 })
  assert.equal(result.checked, 1)
  assert.equal(result.accepted, 1)
  assert.equal(packets.length, 1)
  const attempted = await db
    .prepare('SELECT state FROM checkin_dispatch WHERE id=?')
    .bind(original)
    .first('state')
  assert.equal(attempted, 'accepted')
})
