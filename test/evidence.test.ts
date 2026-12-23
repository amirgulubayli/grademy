import test from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../src/server/local-db'
import { change } from '../src/server/actions'
import { getProfile } from '../src/server/identity'
import { matchesKey } from '../src/server/marking'
import { findWork, getSubject, getWork, listStudy, workspace } from '../src/server/records'
import { portabilityRoute } from '../src/server/portability'
import { practiceTopics } from '../src/server/practice'
import { aggregate } from '../src/domain/stats'
import { eligible } from '../src/domain/evidence'
import type { Context } from '../src/server/http'
import type { Work } from '../src/domain/types'

const op = () => crypto.randomUUID()
const ai = { host: 'A test assistant', client: 'mcp' } as const
const now = Date.parse('2026-04-10T14:30:00Z')
async function student() {
  const db = openLocalDatabase(':memory:')
  await db.exec("INSERT INTO users(id) VALUES ('alice'),('other')")
  const context = async (user: string): Promise<Context> => ({
    db,
    now,
    origin: 'https://study.test',
    user: (await getProfile(db, user))!,
  })
  const a = await context('alice'),
    b = await context('other')
  const { id: subjectId } = await change(a, 'save_course', {
    operationId: op(),
    name: 'Maths',
    goal: 'Justify the method',
    source: 'Unit 3, spring edition',
    topics: ['Area', 'Linear equations'],
    deadline: '2026-06-02',
    colour: 4,
  })
  const issue = (solution = '16') =>
    change(
      a,
      'issue_activity',
      {
        operationId: op(),
        subjectId,
        topic: 'Area',
        title: 'Explain the method',
        mode: 'practice',
        prompt: 'Find the area of a square with side 4.',
        solution,
        source: 'grademy original practice',
        hint: 'Count the rows.',
        explanation: 'Multiply the two side lengths.',
      },
      ai,
    )
  const original = () => change(a, 'start_practice', { operationId: op(), subjectId, topic: 'Area' }, ai)
  return { a, b, subjectId, issue, original }
}
function answerToSquare(w: Work) {
  const side = Number(/sides of (\d+) cm/.exec(w.prompt)?.[1])
  assert.ok(side > 4, 'Avoid the coincidence between perimeter and area for a 4 cm square.')
  return String(side * side)
}

test('partial edits preserve course, linked task, completion and budget, explicit clears and stale writes stay distinct', async () => {
  const { a, b, subjectId } = await student()
  const before = await getSubject(a, subjectId)
  const rename = { operationId: op(), id: subjectId, version: 1, name: 'Geometry' }
  const changed = await change(a, 'save_course', rename, ai)
  assert.deepEqual(await change(a, 'save_course', rename, ai), changed)
  assert.deepEqual(await getSubject(a, subjectId), { ...before, name: 'Geometry', version: 2 })
  await assert.rejects(change(a, 'save_course', { ...rename, operationId: op(), name: 'Stale' }, ai), {
    status: 409,
  })
  await assert.rejects(change(b, 'save_course', rename, ai), { status: 404 })
  await assert.rejects(change(a, 'save_course', { operationId: op(), goal: 'Missing name' }, ai), {
    status: 400,
  })
  await assert.rejects(
    change(
      a,
      'save_course',
      { operationId: op(), id: subjectId, version: 2, topics: ['Area', ' AREA '] },
      ai,
    ),
  )
  const task = await change(
    a,
    'save_commitment',
    {
      subjectId,
      operationId: op(),
      title: 'Sheet 2',
      date: '2026-04-14',
      minutes: 85,
      done: true,
      topic: '  linear    Equations ',
    },
    ai,
  )
  await change(
    a,
    'save_commitment',
    { subjectId, operationId: op(), id: task.id, version: 1, title: 'Sheet 3' },
    ai,
  )
  assert.deepEqual((await listStudy(a)).commitments, [
    {
      subjectId,
      id: task.id,
      title: 'Sheet 3',
      date: '2026-04-14',
      minutes: 85,
      done: true,
      version: 2,
      topic: 'Linear equations',
    },
  ])
  await assert.rejects(
    change(
      a,
      'save_commitment',
      { subjectId, operationId: op(), id: task.id, version: 2, topic: 'Nonexistent' },
      ai,
    ),
    { status: 400 },
  )
  await change(
    a,
    'save_commitment',
    { subjectId, operationId: op(), id: task.id, version: 2, topic: '', minutes: 0, done: false },
    ai,
  )
  await change(
    a,
    'save_course',
    { operationId: op(), id: subjectId, version: 2, deadline: '', topics: [] },
    ai,
  )
  const { subjects, commitments } = await listStudy(a)
  assert.deepEqual(subjects[0].topics, [])
  assert.equal(subjects[0].deadline, '')
  assert.equal(subjects[0].goal, before.goal)
  assert.deepEqual([commitments[0].minutes, commitments[0].done, commitments[0].topic], [0, false, ''])
})

test('exact numeric comparison recognises fractions and refuses ambiguous units or expressions', () => {
  for (const [a, b] of [
    ['1/2', '0.5'],
    ['+.50', '2/4'],
    ['−8 / 4 cm²', '-2cm²'],
    ['-0.000', '0'],
    ['99999999999999999999.100', '99999999999999999999.1'],
  ])
    assert.equal(matchesKey(a, b), true, a)
  for (const a of ['1/0', '2 * 0.25', '0.5 cm', '50%', '0.5e0', '5'.repeat(61), 'one half', ''])
    assert.equal(matchesKey(a, '0.5'), null, a)
  assert.equal(matchesKey('1 m', '100 cm'), null)
  assert.equal(matchesKey('3 m', '3 M'), null)
  assert.equal(matchesKey('0.50000000000000000001', '0.5'), false)
  assert.equal(matchesKey('1/2', '0.5', true), false)
})

test('a plausible but wrong supplied key earns no credit, even when its source claims to be built in', async () => {
  const { a, issue, subjectId } = await student()
  const question = {
    operationId: op(),
    subjectId,
    topic: 'Area',
    title: 'Basic check',
    mode: 'practice',
    prompt: 'What is 2 + 2?',
    solution: '5',
    source: 'grademy original practice',
  }
  await assert.rejects(change(a, 'issue_activity', { ...question, keyOrigin: 'built-in' }, ai))
  for (const client of [ai, undefined]) {
    const { id } = await change(a, 'issue_activity', { ...question, operationId: op() }, client)
    const receipt = await change(
      a,
      'submit_attempt',
      { operationId: op(), id, version: 1, answer: '5', help: 'independent' },
      ai,
    )
    assert.deepEqual(
      [receipt.correct, receipt.keyMatch, receipt.verified, receipt.keyOrigin],
      [null, true, false, client ? 'assistant' : 'learner'],
    )
    assert.match(receipt.feedback!, /provisional/i)
    const stored = await getWork(a, id)
    assert.equal(stored.correct, null)
    assert.equal(stored.keyMatch, true)
    assert.equal(eligible(stored), false)
  }
  const half = await issue('0.5')
  const pending = await change(a, 'submit_attempt', {
    operationId: op(),
    id: half.id,
    version: 1,
    answer: '0.5 m',
    help: 'independent',
  })
  assert.equal(pending.status, 'review')
  const result = await workspace(a)
  assert.equal(aggregate(result.work).independent, 0)
  assert.deepEqual(result.plan.reviews, [])
})

test('the first working survives revision, help, subsequent clients, export and an unverified import', async () => {
  const { a, b, issue } = await student()
  const { id } = await issue()
  const first = 'I added all four sides.'
  const draft = await change(
    a,
    'save_checkpoint',
    { operationId: op(), id, version: 1, draft: first, next: 'Show the difference with a longer side.' },
    ai,
  )
  a.now += 8000
  await change(a, 'save_checkpoint', {
    operationId: op(),
    id,
    version: draft.version,
    draft: '4 + 4 + 4 + 4',
  })
  const request = { operationId: op(), id, version: 3, draft: 'I might need rows instead.' }
  const hint = await change(a, 'request_hint', request)
  assert.deepEqual(await change(a, 'request_hint', request), hint)
  assert.equal(hint.hint, 'Count the rows.')
  assert.equal((await getWork(a, id)).answer, request.draft)
  await assert.rejects(change(a, 'request_hint', { ...request, operationId: op() }), { status: 409 })
  await change(
    a,
    'submit_attempt',
    { operationId: op(), id, version: hint.version, answer: '16', help: 'independent' },
    ai,
  )
  const work = await getWork(a, id)
  assert.deepEqual(
    [work.firstAnswer, work.firstHelp, work.firstAt, work.answer, work.help],
    [first, 'unknown', now, '16', 'assisted'],
  )
  assert.equal(work.next, 'Show the difference with a longer side.')
  assert.equal((await findWork(a, { query: 'all four', limit: 3 }))[0].id, id)
  assert.deepEqual(await findWork(b, { query: 'all four', limit: 3 }), [])
  await assert.rejects(getWork(b, id), { status: 404 })
  const backup = (await (await portabilityRoute(new Request(a.origin + '/api/export'), a)).json()) as {
    work: Work[]
  }
  assert.equal(backup.work[0].firstAnswer, first)
  assert.equal(backup.work[0].shownHint, 'Count the rows.')
  assert.doesNotMatch(JSON.stringify(backup), /answer_key/)
  await portabilityRoute(
    new Request(b.origin + '/api/import', {
      method: 'POST',
      body: JSON.stringify({ backup, confirm: true }),
    }),
    b,
  )
  const restored = (await listStudy(b)).work[0]
  assert.equal(restored.shownHint, 'Count the rows.')
  assert.equal(restored.firstAt, now)
  assert.deepEqual(
    [restored.firstAnswer, restored.answer, restored.keyOrigin, restored.kind, restored.correct],
    [first, '16', 'imported', 'note', null],
  )
})

test('a hint can preserve unsaved working and a blank checkpoint never consumes the first effort', async () => {
  const { a, original } = await student()
  const { id } = await original()
  await change(a, 'save_checkpoint', { operationId: op(), id, version: 1, draft: '  ' })
  await change(a, 'request_hint', { operationId: op(), id, version: 2, draft: 'I was going to add.' })
  const prior = await getWork(a, id)
  assert.equal(prior.firstAnswer, 'I was going to add.')
  assert.equal(prior.firstHelp, 'unknown')
  await change(a, 'submit_attempt', {
    operationId: op(),
    id,
    version: 3,
    help: 'independent',
    answer: answerToSquare(prior),
  })
  const final = await getWork(a, id)
  assert.equal(final.correct, true)
  assert.equal(final.help, 'assisted')
  assert.equal(eligible(final), false)
  assert.equal((await workspace(a)).plan.reviews.length, 0)
})

test('a learner can withdraw a disputed built-in mark without changing time or creating another session', async () => {
  const { a, b, original } = await student()
  const { id } = await original()
  const answer = answerToSquare(await getWork(a, id))
  const receipt = await change(a, 'submit_attempt', {
    operationId: op(),
    id,
    version: 1,
    answer,
    help: 'independent',
    minutes: 7,
  })
  assert.deepEqual([receipt.keyOrigin, receipt.verified, receipt.correct], ['built-in', true, true])
  const before = await workspace(a)
  assert.equal(aggregate(before.work).independent, 1)
  assert.equal(before.plan.reviews.length, 1)
  a.now += 3600000
  const input = {
    operationId: op(),
    id,
    version: 2,
    reason: 'I copied the result from my notes.',
    correct: null,
  }
  await assert.rejects(change(a, 'correct_result', input, ai), { status: 403 })
  await assert.rejects(change(b, 'correct_result', input), { status: 404 })
  const correction = await change(a, 'correct_result', input)
  assert.deepEqual(await change(a, 'correct_result', input), correction)
  const after = await workspace(a)
  const work = after.work[0]
  assert.equal(after.work.length, 1)
  assert.deepEqual(
    [work.correction, work.feedback, work.answer, work.updatedAt, work.marker],
    [input.reason, receipt.feedback, answer, now, 'self'],
  )
  assert.equal(aggregate(after.work).independent, 0)
  assert.equal(aggregate(after.work).time, 7)
  assert.deepEqual(after.plan.reviews, [])
  await change(a, 'correct_result', { ...input, operationId: op(), correct: true, version: 3 })
  assert.equal(eligible(await getWork(a, id)), false)
})

test('a linked retry is fresh, stays within the same course and topic and cannot link to open or foreign work', async () => {
  const { a, b, original, subjectId } = await student()
  const { id } = await original()
  const retry = { subjectId, topic: 'area', purpose: 'transfer', relatedId: id, operationId: op() }
  await assert.rejects(change(a, 'start_practice', retry, ai), { status: 409 })
  await change(
    a,
    'submit_attempt',
    { id, operationId: op(), version: 1, answer: '0', help: 'independent' },
    ai,
  )
  const second = await change(a, 'save_course', { operationId: op(), name: 'Geometry' })
  await assert.rejects(change(a, 'start_practice', { ...retry, subjectId: second.id }, ai), { status: 409 })
  await assert.rejects(change(a, 'start_practice', { ...retry, topic: 'Linear equations' }, ai), {
    status: 409,
  })
  const otherCourse = await change(b, 'save_course', { operationId: op(), name: 'Maths' })
  await assert.rejects(change(b, 'start_practice', { ...retry, subjectId: otherCourse.id }, ai), {
    status: 404,
  })
  const result = await change(a, 'start_practice', retry, ai)
  const activity = await getWork(a, result.id)
  assert.deepEqual([activity.relatedId, activity.purpose, activity.keyOrigin], [id, 'transfer', 'built-in'])
  assert.match(activity.prompt, /tiles/)
  assert.notEqual(activity.prompt, (await getWork(a, id)).prompt)
})

test('a long history keeps earlier checked evidence and an unfinished draft in another subject', async () => {
  const { a, original } = await student()
  const { id } = await original()
  await change(a, 'submit_attempt', { operationId: op(), id, version: 1, answer: '0', help: 'independent' })
  const open = await original()
  await change(a, 'save_checkpoint', {
    operationId: op(),
    id: open.id,
    version: 1,
    draft: 'Count the whole rows.',
  })
  const { id: other } = await change(a, 'save_course', { operationId: op(), name: 'History' })
  await a.db
    .prepare(
      `WITH RECURSIVE tally(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM tally WHERE n<750)
  INSERT INTO work (id,owner,subject_id,topic,title,kind,created_at,updated_at,status,prompt)
  SELECT 'note'||n,'alice',?,'Sources','Reading','note',?+n,?+n,'completed','More notes' FROM tally`,
    )
    .bind(other, now, now)
    .run()
  a.now += 1000
  const data = await workspace(a)
  assert.equal(data.work.length, 752)
  assert.equal(data.work.find((w) => w.id === open.id)?.answer, 'Count the whole rows.')
  assert.equal(data.plan.suggestions[0].workId, open.id)
  assert.equal(data.plan.reviews[0].topic, 'Area')
  assert.equal(data.plan.objectives.find((o) => o.topic === 'Area')?.stage, 'explain')
})

test('every built-in topic can progress from a hint through fresh recall to a different application', async () => {
  const { a } = await student()
  const day = 86400000
  for (const [name, topic] of practiceTopics) {
    // Reuse a fictional course where present. Each topic has its own history.
    const active = (await listStudy(a)).subjects.find((s) => s.name === name)
    const course =
      active ??
      (await change(a, 'save_course', {
        operationId: op(),
        name,
        topics: practiceTopics.filter((x) => x[0] === name).map((x) => x[1]),
      }))
    const subjectId = course.id
    let previous: string | undefined
    const seen = new Set<string>()
    for (const [step, stage] of ['practise', 'independent', 'remembered', 'applied'].entries()) {
      a.now += step === 2 ? day + 60000 : 30000
      const planBefore = step ? (await workspace(a, { subjectId, topic })).plan.suggestions[0] : undefined
      if (step === 2) assert.equal(planBefore?.purpose, 'recall', topic)
      if (step === 3) assert.equal(planBefore?.purpose, 'transfer', topic)
      const { id } = await change(
        a,
        'start_practice',
        { operationId: op(), subjectId, topic, purpose: planBefore?.purpose, relatedId: previous },
        ai,
      )
      const fresh = await getWork(a, id)
      assert.equal(seen.has(fresh.prompt), false, topic)
      seen.add(fresh.prompt)
      if (!step)
        await change(a, 'request_hint', { id, version: 1, operationId: op(), draft: 'A first attempt' }, ai)
      // Only this in-memory fixture reads the key. Separate tests recompute
      // the numeric solutions from the visible questions.
      const key = await a.db
        .prepare('SELECT answer_key FROM work WHERE id=?')
        .bind(id)
        .first<string>('answer_key')
      a.now += 5000
      await change(
        a,
        'submit_attempt',
        { id, version: step ? 1 : 2, operationId: op(), answer: key, help: 'independent' },
        ai,
      )
      const progress = (await workspace(a, { subjectId, topic: topic.toUpperCase() })).plan
      assert.equal(progress.objectives.length, 1)
      assert.equal(progress.objectives[0].stage, stage, name + ' · ' + topic + ' · ' + step)
      assert.equal(progress.objectives[0].evidenceId, id)
      if (step === 0) assert.deepEqual(progress.reviews, [])
      previous = id
    }
  }
})

test('exhausting the available exercise set offers a new question in chat instead of repeating a stem', async () => {
  const { a } = await student()
  const { id: subjectId } = await change(a, 'save_course', {
    operationId: op(),
    name: 'History',
    topics: ['Sources'],
  })
  const seen = new Set<string>()
  for (let i = 0; i < 6; i++) {
    const { id } = await change(a, 'start_practice', { subjectId, operationId: op(), topic: 'Sources' })
    const { prompt } = await getWork(a, id)
    assert.ok(!seen.has(prompt))
    seen.add(prompt)
  }
  await assert.rejects(change(a, 'start_practice', { subjectId, operationId: op(), topic: 'Sources' }), {
    status: 422,
  })
  assert.equal((await listStudy(a)).work.length, 6)
})
