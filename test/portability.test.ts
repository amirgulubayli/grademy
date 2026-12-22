import test from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../src/server/local-db'
import { change } from '../src/server/actions'
import { getProfile } from '../src/server/identity'
import { listStudy } from '../src/server/records'
import { preparePaper, papersRoute } from '../src/server/papers'
import { portabilityRoute } from '../src/server/portability'
import type { Context } from '../src/server/http'
import type { Work } from '../src/domain/types'

async function fixture() {
  const db = openLocalDatabase(':memory:')
  await db.exec(
    "INSERT INTO users(id,name,recovery_hash) VALUES ('a','Private Name','secret'),('b','Another',NULL)",
  )
  const context = async (owner: string): Promise<Context> => ({
    db,
    origin: 'https://example.test',
    now: Date.now(),
    user: (await getProfile(db, owner))!,
  })
  const a = await context('a'),
    b = await context('b')
  const { id: subjectId } = await change(a, 'save_course', {
    operationId: 'create101',
    name: 'Maths',
    topics: ['Area'],
  })
  await change(a, 'save_commitment', {
    operationId: 'deadline1',
    subjectId,
    title: 'Revision',
    date: '2027-01-01',
  })
  await change(
    a,
    'issue_activity',
    {
      operationId: 'question1',
      subjectId,
      title: 'Square',
      topic: 'Area',
      mode: 'practice',
      prompt: 'Area?',
      solution: 'hidden-key',
      hint: 'hidden-hint',
      explanation: 'hidden-solution',
    },
    { client: 'mcp', host: 'private-label' },
  )
  await change(a, 'record_study', {
    operationId: 'activity1',
    subjectId,
    title: 'Triangle',
    topic: 'Area',
    mode: 'practice',
    prompt: 'Half?',
    kind: 'check',
    answer: 'yes',
    correct: true,
    help: 'independent',
    minutes: 15,
    next: 'Try a circle',
  })
  return { a, b, subjectId }
}
async function download(c: Context) {
  const response = await portabilityRoute(new Request(c.origin + '/api/export'), c)
  return (await response.json()) as Awaited<ReturnType<typeof listStudy>> & { papers: Work[] }
}
async function upload(c: Context, backup: unknown, confirm = false) {
  const response = await portabilityRoute(
    new Request(c.origin + '/api/import', { method: 'POST', body: JSON.stringify({ backup, confirm }) }),
    c,
  )
  return (await response.json()) as {
    notes: number
    subjects: number
    commitments: number
    skipped: number
    renamed: string[]
  }
}

test('private export, read-only preview, separate same-name subject and stable round trip', async () => {
  const { a, b } = await fixture()
  const original = await change(b, 'save_course', { operationId: 'create102', name: 'Maths', goal: 'Keep' })
  const data = await download(a)
  assert.doesNotMatch(JSON.stringify(data), /Private Name|secret|hidden-|private-label|answer_key/)
  assert.equal(data.work.length, 2)
  const preview = await upload(b, data)
  assert.equal(preview.notes, 2)
  assert.equal(preview.renamed.length, 1)
  assert.equal((await download(b)).subjects.length, 1)
  assert.equal((await download(b)).work.length, 0)
  const imported = await upload(b, data, true)
  assert.equal(imported.commitments, 1)
  const saved = await listStudy(b)
  assert.equal(saved.subjects.find((s) => s.id === original.id)?.goal, 'Keep')
  assert.notEqual(saved.commitments[0].subjectId, data.subjects[0].id)
  assert.equal(saved.work.find((w) => w.answer === 'yes')?.next, 'Try a circle')
  for (const w of saved.work) {
    assert.equal(w.subjectId, saved.commitments[0].subjectId)
    assert.equal(w.marker, 'pending')
    assert.equal(w.correct, null)
    assert.equal(w.kind, 'note')
    assert.equal(w.minutes, 0)
    assert.equal(w.help, 'unknown')
    assert.match(w.host, /unverified/)
  }
  data.subjects[0].goal = 'Overwrite'
  assert.equal((await upload(b, data, true)).skipped, 4)
  assert.deepEqual(await listStudy(b), saved)
  assert.equal((await upload(a, await download(b), true)).skipped, 4)
})

test('sealed answers only, never paper solutions or active drafts', async () => {
  const { a, b, subjectId } = await fixture()
  for (const seal of [true, false]) {
    const p = await preparePaper(a, {
      subjectId,
      title: seal ? 'Submitted' : 'Active',
      operationId: crypto.randomUUID(),
      minutes: 5,
      source: 'Original',
      notesAllowed: false,
      questions: [
        {
          kind: 'number',
          topic: 'Area',
          prompt: 'Area?',
          marks: 1,
          key: '12345',
          explanation: 'private-method',
        },
      ],
    })
    const send = async (action: string, data: unknown) =>
      papersRoute(
        new Request(a.origin + '/api/papers/' + p.id + '/' + action, {
          method: 'POST',
          body: JSON.stringify(data),
        }),
        a,
      )
    const { version } = (await (await send('start', {})).json()) as { version: number }
    await send(seal ? 'submit' : 'draft', {
      version,
      current: 0,
      flags: [false],
      answers: [seal ? ' 9 ' : 'active-answer'],
    })
  }
  const data = await download(a)
  assert.equal(data.papers.length, 1)
  assert.doesNotMatch(JSON.stringify(data), /active-answer|private-method|"12345"|Active/)
  assert.equal((await upload(b, data, true)).notes, 3)
  assert.equal((await listStudy(b)).work.find((w) => w.title.includes('Submitted'))?.answer, ' 9 ')
  assert.equal((await download(b)).papers.length, 0)
  assert.equal((await upload(a, await download(b), true)).notes, 0)
})

test('validation, missing references, limits and atomic rollback', async () => {
  const { a, b } = await fixture()
  const data = await download(a)
  for (const invalid of [
    { ...data, format: 'unknown' },
    { ...data, permissions: [] },
    { ...data, subjects: [] },
    { ...data, work: [{ ...data.work[0], solution: 'hidden' }] },
    { ...data, work: Array(501).fill({}) },
  ]) {
    await assert.rejects(upload(b, invalid, true))
  }
  await b.db.exec(
    "CREATE TRIGGER reject_note BEFORE INSERT ON work BEGIN SELECT RAISE(ABORT,'rollback'); END",
  )
  await assert.rejects(upload(b, data, true), /rollback/)
  assert.deepEqual(await listStudy(b), { subjects: [], commitments: [], work: [] })
})

test('bounded batches deduplicate repeated work in a large backup', async () => {
  const { a, b } = await fixture()
  const data = await download(a)
  data.work = Array.from({ length: 497 }, () => ({ ...data.work[0], id: crypto.randomUUID() }))
  data.work.push(data.work[0])
  const report = await upload(b, data, true)
  assert.equal(report.skipped, 1)
  assert.equal((await listStudy(b)).work.length, 497)
})
