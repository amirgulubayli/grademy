import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
import { change } from '../src/server/actions'
import { effortForecast, timeRows } from '../src/domain/effort'
import { aggregate } from '../src/domain/stats'
import { studySummary } from '../src/domain/routine'
import type { Assessment } from '../src/domain/academic'

test('two clients share one server timer, exclude breaks and never turn minutes into evidence or completion', async (t) => {
  const { advance, learner } = localStudy(t)
  const { connect, api, web } = await learner()
  const a = await connect('First'),
    b = await connect('Second')
  const subjectId = (await a('save_course', { operationId: op(), name: 'Biology' })).id
  const task = await a('save_commitment', {
    subjectId,
    title: 'Essay',
    date: '2027-01-12',
    minutes: 25,
    operationId: op(),
  })
  const start = { version: 0, action: 'start', operationId: op(), subjectId, commitmentId: task.id }
  const receipt = await a('save_effort', start)
  assert.deepEqual(await b('save_effort', start), receipt)
  const entryId = receipt.id
  await b('save_effort', { ...start, operationId: op() }, true)
  advance(7 * 60000)
  await api('effort', { version: 1, action: 'pause', entryId, operationId: op() })
  advance(6 * 60000)
  assert.equal((await web()).effort!.entries.length, 0)
  const r = await b('get_effort')
  assert.equal(r.version, 2)
  await b('save_effort', { version: 2, action: 'resume', operationId: op(), entryId })
  advance(13 * 60000)
  const end = { version: 3, action: 'finish', operationId: op(), entryId }
  const result = await b('save_effort', end)
  assert.equal(result.minutes, 20)
  assert.deepEqual(await a('save_effort', end), result)
  const w = await web()
  assert.equal(w.effort?.entries.length, 1)
  assert.equal(aggregate(timeRows(w)).time, 20)
  assert.equal(studySummary(w).minutes.timed, 20)
  assert.equal(studySummary(w).checks.total, 0)
  assert.equal(w.commitments[0].minutes, 25)
  assert.equal(w.commitments[0].done, false)
  assert.deepEqual(w.work, [])
  const overlap = { action: 'report', subjectId, minutes: 5, operationId: op(), version: 4 }
  await b('save_effort', overlap, true)
  assert.equal((await web()).effort!.version, 4)
  const pauseStart = w.effort!.entries[0].segments[0][1]
  await a('save_effort', { ...overlap, endedAt: pauseStart + 5 * 60000, operationId: op() })
  assert.equal(aggregate(timeRows(await web())).time, 25)
})
test('manual study time supports correction and removal, rejects stale, cross-owner and read-only writes', async (t) => {
  const { learner, now } = localStudy(t)
  const { connect, api, web } = await learner()
  const a = await connect('Writer'),
    b = await connect('Read', false),
    other = await (await learner('Other')).connect('Other')
  const subjectId = (await a('save_course', { name: 'Biology', operationId: op() })).id
  const body = { subjectId, action: 'report', version: 0, minutes: 20, operationId: op() }
  await other('save_effort', body, true)
  await b('save_effort', body, true)
  await a('save_effort', { ...body, endedAt: now() + 60000 }, true)
  const { id: entryId } = await a('save_effort', body)
  const change = { entryId, version: 1, action: 'correct', minutes: 10, operationId: op() }
  await api('effort', change)
  await api('effort', { ...change, minutes: 70 }, 409)
  await api('effort', { ...change, operationId: op() }, 409)
  assert.equal(studySummary(await web()).minutes.reported, 10)
  await api('effort', { entryId, version: 2, action: 'remove', operationId: op() })
  assert.equal(studySummary(await web()).minutes.reported, 0)
})
test('an estimated duration stays outside measured time and never counts as reported effort', async (t) => {
  const { learner } = localStudy(t)
  const { web, connect } = await learner()
  const a = await connect('Tutor')
  const { id: subjectId } = await a('save_course', { name: 'Biology', topics: ['Cells'], operationId: op() })
  await a('record_study', {
    kind: 'lesson',
    subjectId,
    topic: 'Cells',
    title: 'Cytoplasm',
    prompt: 'Where does translation take place?',
    mode: 'practice',
    minutes: 7,
    timeKind: 'estimated',
    operationId: op(),
  })
  const w = await web()
  assert.equal(w.work[0].minutes, 7)
  assert.equal(aggregate(timeRows(w)).time, 0)
  assert.equal(studySummary(w).minutes.reported, 0)
})
test('effort and work guard both write orders and accept adjacent intervals across courses', async (t) => {
  const { learner, advance } = localStudy(t)
  const { web, connect } = await learner()
  const a = await connect('Clock'),
    b = await connect('Answer')
  const { id: subjectId } = await a('save_course', { name: 'Physics', topics: ['Forces'], operationId: op() })
  const other = await a('save_course', { name: 'Programming', topics: ['Types'], operationId: op() })
  const note = (minutes: number, fail = false) =>
    b(
      'record_study',
      {
        operationId: op(),
        subjectId: other.id,
        topic: 'Types',
        kind: 'lesson',
        mode: 'practice',
        title: 'Patterns',
        prompt: 'Compare two types',
        timeKind: 'reported',
        minutes,
      },
      fail,
    )
  await note(10)
  const timer = await a('save_effort', { subjectId, version: 0, operationId: op(), action: 'start' })
  advance(20 * 60000)
  await note(5, true)
  await a('save_effort', { entryId: timer.id, version: 1, operationId: op(), action: 'finish' })
  advance(60000)
  await note(20, true)
  const q = await b('issue_activity', {
    subjectId,
    topic: 'Forces',
    title: 'Forces',
    task: 'critique',
    mode: 'practice',
    prompt: 'Compare the forces.',
    criteria: ['Force direction'],
    operationId: op(),
  })
  const answer = { id: q.id, version: 1, answer: 'Down and left', help: 'independent', timeKind: 'reported' }
  await b('submit_attempt', { ...answer, operationId: op(), minutes: 10 }, true)
  await b('submit_attempt', { ...answer, operationId: op(), minutes: 0 })
  await note(1)
  await a('save_effort', { subjectId, version: 2, operationId: op(), action: 'report', minutes: 1 }, true)
  const data = await web()
  assert.equal(aggregate(timeRows(data)).time, 31)
  assert.equal(data.effort!.entries.length, 1)
})
test('G10.3 · reports on different courses can touch but never count the same period twice', async (t) => {
  const { learner, advance, now } = localStudy(t)
  const { api, web, connect } = await learner()
  const a = await connect('Lesson'),
    b = await connect('Answer')
  const { id: first } = await a('save_course', { name: 'Writing', topics: ['Claim'], operationId: op() })
  const { id: second } = await b('save_course', { name: 'Maths', topics: ['Area'], operationId: op() })
  const q = await b('issue_activity', {
    subjectId: second,
    topic: 'Area',
    title: 'Find the area',
    mode: 'practice',
    prompt: 'What is the area of a 3 by 4 rectangle?',
    operationId: op(),
  })
  const report = {
    kind: 'lesson',
    subjectId: first,
    topic: 'Claim',
    title: 'Compare claims',
    prompt: 'How do these claims differ?',
    mode: 'practice',
    timeKind: 'reported',
    minutes: 20,
    operationId: op(),
  }
  const saved = await a<{ id: string; savedAt: number }>('record_study', report)
  const answer = {
    id: q.id,
    answer: '12 square units',
    version: 1,
    help: 'independent',
    minutes: 20,
    timeKind: 'reported',
    operationId: op(),
  }
  await b('submit_attempt', answer, true)
  await api('study/record_study', { ...report, operationId: op() }, 409)
  assert.deepEqual(await b('record_study', report), saved)
  assert.equal((await web()).work.find((w) => w.id === q.id)?.status, 'open')
  advance(saved.savedAt + 20 * 60000 - now())
  await api('study/submit_attempt', answer)
  const data = await web()
  assert.equal(aggregate(timeRows(data)).time, 40)
  assert.equal(
    data.work.find((w) => w.id === q.id)!.updatedAt - data.work.find((w) => w.id === saved.id)!.updatedAt,
    20 * 60000,
  )
})

test('G10.3 · concurrent lesson reports leave exactly one activity and one receipt', async (t) => {
  const { learner, now, origin, db } = localStudy(t)
  const { api, web } = await learner()
  const { id: subjectId } = await api('study/save_course', {
    name: 'Literature',
    topics: ['Voice'],
    operationId: op(),
  })
  const ctx = { db, origin, now: now(), user: (await web()).profile }
  const report = {
    kind: 'lesson',
    subjectId,
    topic: 'Voice',
    title: 'Point of view',
    prompt: 'Who speaks here?',
    mode: 'practice',
    timeKind: 'reported',
    minutes: 20,
  }
  const ids = [op(), op()]
  const results = await Promise.allSettled(
    ids.map((operationId) => change(ctx, 'record_study', { ...report, operationId })),
  )
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
  const rejected = results.find((x) => x.status === 'rejected')
  assert.ok(rejected?.status === 'rejected' && rejected.reason.status === 409)
  assert.equal(
    await db
      .prepare('SELECT COUNT(*) AS n FROM receipts WHERE owner=? AND operation_id IN (?,?)')
      .bind(ctx.user.id, ...ids)
      .first('n'),
    1,
  )
  const data = await web()
  assert.equal(data.work.length, 1)
  assert.equal(aggregate(timeRows(data)).time, 20)
})

test('G10.3 · reviewing an answer during a later timer preserves the original effort period', async (t) => {
  const { learner, advance } = localStudy(t)
  const { api, web } = await learner()
  const { id: subjectId } = await api('study/save_course', {
    name: 'Biology',
    topics: ['Cells'],
    operationId: op(),
  })
  const answer = await api('study/record_study', {
    kind: 'check',
    subjectId,
    topic: 'Cells',
    title: 'Cell comparison',
    prompt: 'How do the samples differ?',
    answer: 'Only the first has a cell wall.',
    mode: 'practice',
    timeKind: 'reported',
    minutes: 6,
    operationId: op(),
  })
  const before = (await web()).work[0]
  assert.equal(before.status, 'review')
  advance(10 * 60000)
  const clock = await api('effort', { action: 'start', subjectId, version: 0, operationId: op() })
  advance(3 * 60000)
  await api('study/propose_assessment', {
    id: answer.id,
    version: 1,
    correct: true,
    feedback: 'Visible on the outer edge.',
    operationId: op(),
  })
  const reviewed = (await web()).work[0]
  assert.equal(reviewed.updatedAt, before.updatedAt)
  assert.equal(reviewed.status, 'completed')
  advance(5 * 60000)
  await api('effort', { action: 'finish', entryId: clock.id, version: 1, operationId: op() })
  assert.equal(aggregate(timeRows(await web())).time, 14)
})

test('only a suitable sample of completed assignments adjusts proposed totals', () => {
  const items = [0, 1, 2, 3].map(
    (i) =>
      ({
        subjectId: 's',
        id: String(i),
        minutes: 20,
        remaining: i === 3 ? 10 : 0,
        type: 'essay',
        status: i === 3 ? 'open' : 'done',
      }) as Assessment,
  )
  const entries = [25, 35, 30, 20].map((minutes, i) => ({
    id: String(i),
    minutes,
    assessmentId: String(i),
    timeKind: 'reported' as const,
    savedAt: 1,
    version: 1,
    subjectId: 's',
    startedAt: 1,
    endedAt: 2,
    segments: [],
  }))
  const state = {
    academic: { version: 1, assessments: items, blocks: [], rules: [], conflicts: [] },
    effort: { version: 4, entries },
  }
  const f = effortForecast(state).at(-1)!
  assert.deepEqual([f.suggestedTotal, f.comparableTasks, f.remaining, f.actual], [30, 3, 10, 20])
  assert.equal(
    effortForecast({ ...state, effort: { version: 1, entries: entries.slice(1) } }).at(-1)!.suggestedTotal,
    null,
  )
})
