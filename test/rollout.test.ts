import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { localStudy, op } from './study-driver'
import { studyOptions } from '../src/server/study-options'
import { handover } from '../src/domain/sessions'
import { pushConfig } from '../src/server/push'
import type { Recommendation } from '../src/domain/types'

test('G16 · feature rollback leaves prior work, private handover and an explicit lesson available', async (t) => {
  const opts = studyOptions({})
  assert.equal(pushConfig({}), undefined)
  const { learner, db } = localStudy(t, undefined, opts)
  const { web, api, connect } = await learner()
  const first = await connect('Practice')
  const topic = 'Judging evidence'
  const course = await first<{ id: string; version: number }>('save_course', {
    name: 'Linguistics',
    topics: [topic],
    operationId: op(),
  })
  const subjectId = course.id
  const change = { rules: [{ kind: 'free', date: '2027-01-12', start: '16:00', end: '16:30' }] }
  const preview = await first('preview_academic_plan', { version: 0, change })
  await first('apply_academic_plan', {
    version: 0,
    change,
    confirm: true,
    previewId: preview.previewId,
    operationId: op(),
  })
  await first('save_placement', {
    subjectId,
    subjectVersion: course.version,
    version: 0,
    action: 'start',
    confirm: true,
    operationId: op(),
    session: { route: 'teach', minutes: 20, topic, goal: 'Distinguish evidence from inference' },
  })
  const short = await first<{ next: Recommendation; placement: { move: { minutes: number } } }>(
    'get_study_context',
    { subjectId, minutes: 5, start: 'go' },
  )
  assert.equal(short.placement.move.minutes, 5)
  assert.ok(short.next.minutes <= 5)
  const draft = await first('issue_activity', {
    subjectId,
    topic,
    operationId: op(),
    mode: 'practice',
    task: 'critique',
    title: 'One inference',
    prompt: 'What does this passage establish? See https://example.test/draft or gmy_fiction.',
    criteria: ['Separate observation and interpretation'],
  })
  await first('save_checkpoint', {
    id: draft.id,
    version: 1,
    draft: 'There are two sources.',
    operationId: op(),
  })
  const before = await web()
  assert.ok(before.placements?.length)
  assert.ok(before.academic?.rules.length)
  const off = studyOptions({
    GRADEMY_DECISIONS: 'off',
    GRADEMY_PLACEMENT: 'off',
    GRADEMY_ACADEMIC: 'off',
    GRADEMY_CLASSROOM: 'off',
  })
  Object.assign(opts, off)
  const after = await web()
  assert.equal(after.placements, undefined)
  assert.equal(after.academic, undefined)
  assert.equal(after.features?.classroom, false)
  assert.deepEqual(after.plan.suggestions, [])
  assert.deepEqual(after.work, before.work)
  await api('placement', undefined, 409)
  await api('academic', undefined, 409)
  const copy = handover(after.work[0], 'Linguistics')
  assert.match(copy, /2027-01-11 UTC/)
  assert.match(copy, /There are two sources/)
  assert.doesNotMatch(copy, /example\.test|gmy_fiction/)
  const second = await connect('Fallback')
  const recovered = await second<{ pending: { answer: string } }>('get_study_context', {
    resumeId: draft.id,
    start: 'go',
  })
  assert.equal(recovered.pending.answer, 'There are two sources.')
  const direct = await second<{ opening: { action: string } }>('get_study_context', {
    start: 'direct',
    subjectId,
  })
  assert.equal(direct.opening.action, 'teach')
  assert.equal((await web()).sync?.revision, before.sync?.revision)
  Object.assign(opts, studyOptions({}))
  const restored = await web()
  assert.deepEqual(restored.academic, before.academic)
  assert.deepEqual(restored.placements, before.placements)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM work').first('n'), 1)
})
test('G16 · the published emergency stop invalidates pending device work without deleting learner content', async (t) => {
  const { learner, db, now } = localStudy(t)
  const { api, web, account } = await learner()
  const { id: subjectId } = await api('study/save_course', {
    operationId: op(),
    name: 'Art',
    topics: ['Colour'],
  })
  await api('study/record_study', {
    operationId: op(),
    kind: 'lesson',
    subjectId,
    topic: 'Colour',
    title: 'Contrast',
    prompt: 'Use hue and value separately.',
    mode: 'practice',
  })
  const study = await web()
  const rule = await api<{ rule: unknown }>('checkins')
  await db
    .prepare(
      "INSERT INTO checkin_settings(owner,revision,schedule_version,timezone,rule) VALUES(?,1,1,'Europe/London',?)",
    )
    .bind(account, JSON.stringify(rule.rule))
    .run()
  for (const [i, state] of ['pending', 'leased', 'sending'].entries()) {
    await db
      .prepare(
        `INSERT INTO checkin_dispatch(id,owner,installation,schedule_version,occurrence,local_day,due_at,ready_at,expires_at,state,generation)
      VALUES(?,?,?,1,?,?,?,?,?,?,0)`,
      )
      .bind(op(), account, op(), op(), '2027-01-1' + (i + 1), now(), now(), now() + 60000, state)
      .run()
  }
  const contents = readFileSync(new URL('../docs/checkins.md', import.meta.url), 'utf8')
  const statements = contents
    .split(/\r?\n/)
    .filter((line) => /^(?:UPDATE checkin_|DELETE FROM checkin_)/.test(line))
  assert.equal(statements.length, 4)
  await db.batch(statements.map((sql) => db.prepare(sql)))
  const jobs = await db
    .prepare('SELECT state,ready_at FROM checkin_dispatch WHERE owner=? ORDER BY local_day')
    .bind(account)
    .all()
  assert.deepEqual(
    jobs.results.map((row) => row.state),
    ['suppressed', 'suppressed', 'ambiguous'],
  )
  assert.ok(jobs.results.every((j) => j.ready_at === null))
  assert.deepEqual((await web()).work, study.work)
})
