import test from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../src/server/local-db'
import { paperEvidence, papersRoute, preparePaper } from '../src/server/papers'
import { paperSchema, type Paper, type Summary } from '../src/domain/papers'
import type { Context } from '../src/server/http'

const options = { operationId: 'test-operation', subjectId: 's', minutes: 5, notesAllowed: false }
const q = {
  kind: 'number',
  topic: 'Area',
  marks: 1,
  prompt: 'Area of a square of side 4?',
  key: '16',
  explanation: 'Four squared',
}
const spec = { ...options, title: 'Area', source: 'Original', questions: [q] }
async function fixture() {
  const db = openLocalDatabase(':memory:')
  await db.exec(
    "INSERT INTO users(id) VALUES ('a'),('b'); INSERT INTO subjects(id,owner,name) VALUES ('s','a','Geometry');",
  )
  const ctx: Context = { db, user: { id: 'a' } as Context['user'], now: 1000, origin: 'https://school.test' }
  const other = { ...ctx, user: { id: 'b' } as Context['user'] }
  async function route<T = Paper>(path: string, data?: unknown, context = ctx) {
    const req = new Request(
      ctx.origin + '/api/papers' + path,
      data === undefined ? {} : { method: 'POST', body: JSON.stringify(data) },
    )
    const response = await papersRoute(req, context)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return (await response.json()) as T
  }
  return { ctx, other, route }
}

test('rejects duplicates, ambiguous choices, invalid keys, extra properties and out-of-range marks', () => {
  for (const question of [
    { ...q, marks: 0 },
    { ...q, key: '1e3' },
    { ...q, html: '<b>' },
    { ...q, kind: 'choice', choices: ['16', '16'] },
    { ...q, kind: 'choice', choices: ['11', '12'] },
  ])
    assert.equal(paperSchema.safeParse({ ...spec, questions: [question] }).success, false)
  assert.equal(paperSchema.safeParse({ ...spec, questions: [q, q] }).success, false)
})

test('owned frozen preview is idempotent, rejects cross-account access and cascades', async () => {
  const { ctx, other, route } = await fixture()
  const paper = await preparePaper(ctx, spec)
  assert.deepEqual(await preparePaper(ctx, spec), paper)
  await assert.rejects(preparePaper(ctx, { ...spec, title: 'Changed' }), { status: 409 })
  await assert.rejects(
    preparePaper(ctx, { ...spec, operationId: 'false-claim', title: 'Official past paper 2025' }),
    { status: 400 },
  )
  await assert.rejects(preparePaper(other, spec), { status: 404 })
  const path = '/' + paper.id
  assert.deepEqual(await route('', undefined, other), [])
  await assert.rejects(route(path, undefined, other), { status: 404 })
  await assert.rejects(route(path + '/start', {}, other), { status: 404 })
  await assert.rejects(route(path + '/submit', {}), { status: 409 })
  const preview = await route(path)
  assert.equal(preview.started, null)
  assert.deepEqual(preview.questions, [])
  assert.doesNotMatch(JSON.stringify(preview), /Four squared|Area of a square|operationId/)
  await ctx.db.prepare('DELETE FROM subjects WHERE id=?').bind('s').run()
  assert.deepEqual(await route(''), [])
})

test('resume keeps the deadline and flags, rejects stale writes and seals only accepted answers on expiry', async () => {
  const { ctx, other, route } = await fixture()
  const path = '/' + (await route<Summary>('', { ...options, starter: 'moments' })).id
  const live = await route(path + '/start', {})
  assert.equal(live.deadline, 301000)
  assert.doesNotMatch(JSON.stringify(live), /explanation|solution|"key"|0.2 m to the right/)
  const draft = {
    answers: ['14', 'It doubles', 'My explanation'],
    flags: [false, true, false],
    current: 1,
    version: live.version,
  }
  const saved = await route(path + '/draft', draft)
  ctx.now += 30000
  const resume = await route(path + '/start', { untimed: true })
  assert.equal(resume.deadline, live.deadline)
  assert.deepEqual(resume.answers, draft.answers)
  assert.deepEqual(resume.flags, draft.flags)
  assert.equal(resume.current, 1)
  await assert.rejects(route(path + '/draft', draft), { status: 409 })
  await assert.rejects(route(path + '/submit', draft), { status: 409 })
  assert.doesNotMatch(
    JSON.stringify(await paperEvidence(ctx)),
    /My explanation|It doubles|0.2 m to the right/,
  )
  ctx.now = 301000
  const late = await route(path + '/draft', { ...draft, answers: ['1', '', ''], version: saved.version })
  assert.equal(late.sealed, ctx.now)
  assert.deepEqual(late.answers, draft.answers)
  assert.deepEqual(
    late.questions.map((q) => q.result?.correct),
    [true, false, null],
  )
  assert.deepEqual(await route(path + '/submit', draft), late)
  const evidence = await paperEvidence(ctx)
  assert.deepEqual(
    evidence.map((w) => w.marker),
    ['key', 'key', 'pending'],
  )
  assert.equal(
    evidence.reduce((n, w) => n + w.minutes, 0),
    5,
  )
  assert.deepEqual(await paperEvidence(other), [])
  assert.doesNotMatch(JSON.stringify(evidence), /0.2 m to the right/)
})

test('concurrent submissions seal once, compare exact decimals and retain written review', async () => {
  const { ctx, route } = await fixture()
  const path =
    '/' +
    (
      await preparePaper(ctx, {
        ...spec,
        questions: [q, { ...q, prompt: 'Another area', key: '999999999999.0000000001' }],
      })
    ).id
  const live = await route(path + '/start', { untimed: true })
  assert.equal(live.deadline, null)
  ctx.now += 3600000
  const submit = {
    answers: ['+016.000', '999999999999.0000000002'],
    version: live.version,
    current: 0,
    flags: [true, false],
  }
  const [a, b] = await Promise.all([
    route(path + '/submit', submit),
    route(path + '/submit', { ...submit, answers: ['2', '4'] }),
  ])
  assert.deepEqual(a, b)
  assert.deepEqual(
    a.questions.map((q) => q.result?.correct),
    [true, false],
  )
  assert.equal(a.version, live.version + 1)
  assert.equal((await paperEvidence(ctx))[0].minutes, 0)
})

test('G01.3 · two simultaneous starts give one timer, with access restored after expiry', async () => {
  const { ctx, route } = await fixture()
  const papers = await Promise.all(
    ['moments', 'rates'].map((starter) => route<Summary>('', { ...options, operationId: starter, starter })),
  )
  const starts = await Promise.allSettled(papers.map((p) => route('/' + p.id + '/start', {})))
  const accepted = starts.findIndex((r) => r.status === 'fulfilled')
  assert.equal(starts.filter((r) => r.status === 'fulfilled').length, 1)
  const failed = starts[1 - accepted]
  assert.ok(failed.status === 'rejected' && failed.reason.status === 409)
  const other = '/' + papers[1 - accepted].id
  await assert.rejects(route(other), { status: 409 })
  await assert.rejects(route(other + '/start', { untimed: true }), { status: 409 })
  assert.equal((await route('/' + papers[accepted].id)).deadline, ctx.now + 300000)
  ctx.now += 300000
  assert.equal((await route(other + '/start', {})).started, ctx.now)
})

test('overlapping papers from older versions never double-count elapsed minutes', async () => {
  const { ctx, route } = await fixture()
  const papers = await Promise.all(
    ['moments', 'rates', 'sources'].map((starter) =>
      route<Summary>('', { ...options, operationId: starter, starter }),
    ),
  )
  for (const p of papers) {
    // Historical rows predate the single-active-timer rule.
    await ctx.db
      .prepare('UPDATE papers SET started=?,deadline=? WHERE id=?')
      .bind(ctx.now, ctx.now + 300000, p.id)
      .run()
    ctx.now += 60000
  }
  ctx.now += 300000
  assert.equal(
    (await paperEvidence(ctx)).reduce((n, w) => n + w.minutes, 0),
    7,
  )
})

test('malformed routes and invalid answers cannot mutate a paper', async () => {
  const { ctx, route } = await fixture()
  const { id } = await route<Summary>('', { ...options, starter: 'rates' })
  await assert.rejects(route('/' + id + '%27'), { status: 404 })
  const live = await route('/' + id + '/start', {})
  await assert.rejects(
    route('/' + id + '/draft', {
      answers: ['42', 'Outside the available choices', ''],
      current: 0,
      flags: [false, false, false],
      version: live.version,
    }),
    { status: 400 },
  )
  assert.deepEqual(await route('/' + id), live)
  await ctx.db.prepare('DELETE FROM users WHERE id=?').bind('a').run()
  assert.deepEqual(await route(''), [])
})

test('sealed numeric papers accept exact fractions and keep incompatible units and written work for review', async () => {
  const { ctx, route } = await fixture()
  const p = await preparePaper(ctx, {
    ...spec,
    questions: [
      { ...q, prompt: 'Write one half as a number.', key: '0.5' },
      { ...q, prompt: 'Give a number only.' },
      { ...q, prompt: 'Leave blank.' },
    ],
  })
  const path = '/' + p.id
  const live = await route(path + '/start', {})
  const saved = await route(path + '/submit', {
    version: live.version,
    answers: ['1/2', '16 kg', ''],
    current: 0,
    flags: [false, false, false],
  })
  assert.deepEqual(
    saved.questions.map((x) => x.result?.correct),
    [true, null, false],
  )
  const work = await paperEvidence(ctx)
  assert.deepEqual(
    work.map((x) => x.correct),
    [null, null, null],
  )
  assert.deepEqual(
    work.map((x) => x.keyMatch),
    [true, undefined, false],
  )
  assert.equal(work[1].status, 'review')
})
