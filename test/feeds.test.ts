import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scheduledCalendars, calendarTutorContext, feedsRoute } from '../src/server/feeds'
import { openLocalDatabase } from '../src/server/local-db'
import { getProfile } from '../src/server/identity'
import { readAcademic } from '../src/server/academic'
import type { Context } from '../src/server/http'

const config = { key: 'af'.repeat(32), hosts: 'moodle.example.test,university.example.test' }
const url = 'https://moodle.example.test/calendar/export_execute.php?authtoken=private-secret'
const subscribe = { action: 'subscribe', source: 'Moodle', url, auto: true }
const calendar = (sequence = 0, cancel = false) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'BEGIN:VEVENT',
    'UID:private-event',
    'DESCRIPTION:private notes',
    'SEQUENCE:' + sequence,
    ...(cancel
      ? ['STATUS:CANCELLED']
      : ['DTSTART:20270114T100000Z', 'DTEND:20270114T1' + (1 + sequence) + '0000Z']),
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
async function setup(db = openLocalDatabase(':memory:')) {
  const id = crypto.randomUUID()
  await db.prepare('INSERT INTO users(id) VALUES(?)').bind(id).run()
  const user = await getProfile(db, id)
  assert(user)
  const ctx: Context = { db, user, origin: 'https://study.test', now: Date.parse('2027-01-11T08:00Z') }
  async function call(body?: unknown, settings = config) {
    const request = new Request(
      ctx.origin + '/api/academic/feeds',
      body ? { method: 'POST', body: JSON.stringify(body) } : {},
    )
    const response = await feedsRoute(ctx, request, settings)
    return JSON.parse(await response.text())
  }
  return { ctx, call }
}

test('encrypted feed reviews are owner-bound, require confirmation and apply the exact reviewed snapshot', async (t) => {
  const { ctx, call } = await setup()
  const other = await setup(ctx.db)
  let content = calendar()
  const mock = t.mock.method(globalThis, 'fetch', async (target: URL, opts: RequestInit) => {
    assert.equal(target.href, url)
    assert.equal(opts.redirect, 'manual')
    assert.equal(opts.credentials, 'omit')
    assert(opts.signal)
    return new Response(content)
  })
  const first = await call(subscribe)
  const { id } = first
  const refresh = { action: 'refresh', id }
  const apply = (r: typeof first) => ({
    action: 'apply',
    id,
    version: r.preview.version,
    previewId: r.preview.previewId,
    operationId: crypto.randomUUID(),
    confirm: true,
    ticket: r.ticket,
  })
  assert.equal((await readAcademic(ctx)).rules.length, 0)
  assert.equal((await call()).feeds[0].auto, 1)
  assert.deepEqual((await other.call()).feeds, [])
  await assert.rejects(other.call(refresh), /not found/)
  await assert.rejects(other.call(apply(first)), /not found/)
  assert.doesNotMatch(
    JSON.stringify([first, await call(), await ctx.db.prepare('SELECT * FROM calendar_feeds').all()]),
    /private-secret|private-event|private notes/,
  )
  await assert.rejects(call({ ...apply(first), confirm: false }))
  await assert.rejects(call({ ...apply(first), ticket: 'invalid' }), /no longer/)
  content = calendar(1)
  ctx.now += 1000
  const save = apply(first)
  await call(save)
  await call(save)
  assert.equal(mock.mock.calls.length, 1)
  const original = (await readAcademic(ctx)).rules[0]
  assert.equal(original.end, '11:00')
  const changed = await call(refresh)
  assert.equal(changed.preview.rules[0].end, '12:00')
  assert.equal(changed.preview.rules[0].id, original.id)
  assert.equal((await readAcademic(ctx)).rules[0].end, '11:00')
  ctx.now += 600001
  await assert.rejects(call(apply(changed)), /no longer/)
  await call(apply(await call(refresh)))
  assert.equal((await readAcademic(ctx)).rules.length, 1)
  assert.equal((await call(refresh)).preview.canApply, false)
  content = calendar(2, true)
  const cancelled = await call(refresh)
  assert.equal(cancelled.preview.rules.length, 0)
  await call(apply(cancelled))
  assert.equal((await readAcademic(ctx)).rules.length, 0)
  await call({ action: 'disconnect', id }, { key: '', hosts: '' })
  await assert.rejects(call(refresh), /not found/)
})

test('feeds restrict outbound hosts, bound responses and redact upstream errors', async (t) => {
  const { call } = await setup()
  let status = 302
  const mock = t.mock.method(globalThis, 'fetch', async () => {
    if (!status) throw new Error(url)
    return new Response('x'.repeat(110001), { status, headers: { Location: 'https://127.0.0.1/' } })
  })
  for (const link of [
    'http://moodle.example.test',
    'https://localhost/',
    'https://127.0.0.1/',
    'https://[::1]/',
    'https://a.moodle.example.test',
    'https://moodle.example.test:8443/',
    'https://user@moodle.example.test/',
    'https://moodle.example.test.evil.test/',
  ]) {
    await assert.rejects(call({ ...subscribe, url: link }), /approved/)
  }
  await assert.rejects(call(subscribe, { ...config, key: '' }), /disabled/)
  assert.equal(mock.mock.calls.length, 0)
  await assert.rejects(call(subscribe), /unavailable/)
  assert.equal(mock.mock.calls.length, 1)
  status = 200
  await assert.rejects(call(subscribe), /110 KB/)
  status = 0
  await assert.rejects(
    call(subscribe),
    (e) => String(e).includes('failed') && !String(e).includes('private-secret'),
  )
  assert.deepEqual((await call()).feeds, [])
})

test('Moodle point events become homework only after a course, estimate and explicit approval', async (t) => {
  const { ctx, call } = await setup()
  const { applyAcademic, previewAcademic } = await import('../src/server/academic')
  const subjectId = crypto.randomUUID()
  await ctx.db
    .prepare('INSERT INTO subjects(id,name,topics,owner) VALUES(?,?,?,?)')
    .bind(subjectId, 'Statistics', '["Averages"]', ctx.user.id)
    .run()
  const point = (uid: string, title: string, extra: string[] = []) => [
    'BEGIN:VEVENT',
    'UID:' + uid,
    'DTSTART;TZID=Europe/London:20270114T153000',
    'SUMMARY:' + title,
    'DESCRIPTION:private notes',
    ...extra,
    'END:VEVENT',
  ]
  const ics = [
    'BEGIN:VCALENDAR',
    ...point('a', 'Working with averages'),
    ...point('b', url, ['DURATION:PT0S']),
    ...point('c', 'Cancelled', ['STATUS:CANCELLED']),
    ...point('d', 'Recurring', ['RRULE:FREQ=DAILY;COUNT=2']),
    'END:VCALENDAR',
  ].join('\r\n')
  t.mock.method(globalThis, 'fetch', async () => new Response(ics))
  const review = await call(subscribe)
  assert.equal(review.deadlines.length, 2)
  assert.equal(review.deadlines[1].title, 'Moodle deadline')
  assert.deepEqual(review.deadlines[0], {
    title: 'Working with averages',
    dueDate: '2027-01-14',
    dueTime: '15:30',
    timezone: 'Europe/London',
  })
  assert.doesNotMatch(JSON.stringify(review), /private notes|private-secret/)
  assert.equal(review.preview.canApply, false)
  assert.deepEqual(review.preview.rules, [])
  const { deadlines } = await call({ action: 'refresh', id: review.id })
  assert.deepEqual(deadlines, review.deadlines)
  const change = {
    assessment: { ...deadlines[0], type: 'homework', subjectId, minutes: 25, source: 'Moodle calendar' },
  }
  const p = await previewAcademic(ctx, { version: 0, change }, 'dashboard')
  assert.equal(p.canApply, true)
  assert.equal((await readAcademic(ctx)).assessments.length, 0)
  await applyAcademic(
    ctx,
    { change, version: 0, previewId: p.previewId, confirm: true, operationId: crypto.randomUUID() },
    'dashboard',
  )
  assert.equal((await readAcademic(ctx)).rules.length, 0)
  const commitment = await ctx.db
    .prepare('SELECT title,minutes,date FROM commitments WHERE owner=? AND subject_id=?')
    .bind(ctx.user.id, subjectId)
    .first()
  assert.deepEqual({ ...commitment }, { title: 'Working with averages', minutes: 25, date: '2027-01-14' })
  const duplicate = await previewAcademic(ctx, { version: 1, change }, 'dashboard')
  assert.equal(duplicate.canApply, false)
  const university = await call({
    ...subscribe,
    source: 'University',
    url: 'https://university.example.test/calendar.ics',
  })
  assert.deepEqual(university.deadlines, [])
})

test('background calendar needs explicit opt-in, expires stale advice and removes snapshots on disconnect', async (t) => {
  const { ctx, call } = await setup()
  const other = await setup(ctx.db)
  let ok = true
  let title = 'First worksheet'
  const mock = t.mock.method(globalThis, 'fetch', async () =>
    ok
      ? new Response(
          [
            'BEGIN:VCALENDAR',
            'BEGIN:VEVENT',
            'UID:assignment',
            'DTSTART:20270114T153000Z',
            'SUMMARY:' + title,
            'END:VEVENT',
            'END:VCALENDAR',
          ].join('\r\n'),
        )
      : new Response('', { status: 503 }),
  )
  const { id } = await call(subscribe)
  const tick = () => scheduledCalendars(ctx.db, ctx.now, config)
  await tick()
  assert.equal(mock.mock.callCount(), 1)
  await call({ action: 'background', enabled: true, id })
  await Promise.all([tick(), tick()])
  assert.equal(mock.mock.callCount(), 2)
  assert.equal((await calendarTutorContext(ctx))[0].title, title)
  assert.deepEqual(await calendarTutorContext(other.ctx), [])
  ctx.now += 3600001
  title = 'New worksheet'
  await tick()
  assert.equal((await calendarTutorContext(ctx))[0].title, title)
  ctx.now += 3600001
  ok = false
  await tick()
  assert.deepEqual(await calendarTutorContext(ctx), [])
  assert.ok((await call()).feeds[0].failed)
  await call({ action: 'disconnect', id })
  assert.equal(await ctx.db.prepare('SELECT COUNT(*) AS n FROM moodle_calendar').first('n'), 0)
})
