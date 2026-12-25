import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
import { plan } from '../src/domain/planner'
import type { PlanInput, Work, Recommendation } from '../src/domain/types'

test('a draft never overrides the selected task and an explicit resume survives a host change', async (t) => {
  const { learner } = localStudy(t)
  const { connect, web } = await learner()
  const a = await connect('Draft'),
    b = await connect('Return')
  const stats = await a('save_course', { name: 'Statistics', topics: ['Averages'], operationId: op() })
  const econ = await a('save_course', { name: 'Economics', topics: ['Evaluation'], operationId: op() })
  const scope = { subjectId: econ.id, topic: 'Evaluation' }
  const item = await a('issue_activity', {
    ...scope,
    operationId: op(),
    title: 'Paragraph two',
    mode: 'practice',
    task: 'critique',
    prompt: 'Which limitation matters?',
    criteria: ['Explain the limitation'],
  })
  const save = { operationId: op(), id: item.id, version: 1, draft: 'The sample covers one city.' }
  const receipt = await a('save_checkpoint', save)
  assert.deepEqual(await a('save_checkpoint', save), receipt)
  await a('save_checkpoint', { ...save, draft: 'Another answer' }, true)
  const due = await a('save_commitment', {
    subjectId: stats.id,
    topic: 'Averages',
    title: 'Finish the comparison',
    date: '2027-01-11',
    minutes: 10,
    operationId: op(),
  })
  const data = await web()
  const next = data.plan.suggestions[0]
  assert.equal(next.commitmentId, due.id)
  type Read = {
    next: Recommendation
    opening: { action: string; id?: string }
    pending: Work | null
    alternatives: Recommendation[]
  }
  const general = await b<Read>('get_study_context', { start: 'go' })
  assert.equal(general.next.commitmentId, due.id)
  assert.equal(general.opening.action, 'begin')
  assert.equal(general.pending, null)
  assert.ok(general.alternatives.some((r) => r.workId === item.id))
  const explicit = await b<Read>('get_study_context', { start: 'go', ...scope })
  assert.equal(explicit.opening.action, 'resume')
  assert.equal(explicit.opening.id, item.id)
  assert.equal(explicit.pending?.answer, save.draft)
  const requested = await b<Read>('get_study_context', { start: 'go', resumeId: item.id })
  assert.equal(requested.opening.id, item.id)
  const stranger = await (await learner('Other learner')).connect('Other')
  await stranger('get_study_context', { resumeId: item.id }, true)
  const reread = await b<{ suggestions: Recommendation[] }>('get_next_action')
  assert.deepEqual(general.next, reread.suggestions[0])
  assert.equal(next.decisionId, general.next.decisionId)
  assert.ok(next.decisionId)
  assert.equal(data.sync?.revision, (await web()).sync?.revision)
})

const now = Date.parse('2027-01-11T12:00:00Z')
const profile: PlanInput['profile'] = {
  id: 'fiction',
  name: 'Case',
  role: 'student',
  timezone: 'Europe/London',
  version: 1,
  preferences: {
    minutes: 12,
    avoidModes: [],
    instructions: '',
    analytics: false,
    host: 'Trial',
    inferModes: true,
  },
}
const topics = ['Fair comparisons', 'Interpreting a comparison']
const course: PlanInput['subjects'][number] = {
  id: 'r',
  name: 'Research methods',
  goal: '',
  deadline: '',
  source: '',
  topics,
  colour: 0,
  archived: false,
  version: 1,
  createdAt: now,
  updatedAt: now,
  outline: topics.map((label, i) => ({
    label,
    id: i ? 'b' : 'a',
    module: 'Evidence',
    weight: i ? 75 : 25,
    aliases: [],
    requires: i ? ['a'] : [],
  })),
}
const prior: Work = {
  id: 'one',
  subjectId: course.id,
  topic: topics[0],
  title: 'Compare groups',
  kind: 'check',
  mode: 'practice',
  host: 'Trial',
  createdAt: now - 4000,
  updatedAt: now - 3000,
  minutes: 2,
  timeKind: 'reported',
  help: 'independent',
  status: 'completed',
  correct: true,
  marker: 'key',
  keyOrigin: 'built-in',
  source: '',
  prompt: 'Where is the confound?',
  answer: 'Different starting conditions',
  feedback: '',
  version: 1,
}
const miss: Work = {
  ...prior,
  id: 'two',
  correct: false,
  prompt: 'Which variable should be held constant?',
  answer: 'The names',
  createdAt: now - 2000,
  updatedAt: now - 1000,
}
const matrix: [string, Work[], boolean][] = [
  ['correct guess', [{ ...prior, details: { confidence: 'guess' } }], true],
  ['never attempted', [], true],
  ['hint', [{ ...prior, help: 'assisted' }], true],
  ['unmarked', [{ ...prior, correct: null, marker: 'pending', status: 'review' }], true],
  ['provisional', [{ ...prior, keyOrigin: 'assistant', correct: null, keyMatch: true }], true],
  ['checked', [prior], false],
  ['miss', [miss], true],
  ['reopened', [prior, miss], true],
  ['computed arithmetic only', [{ ...prior, keyOrigin: 'computed' }], true],
  ['different course', [{ ...prior, subjectId: 'different' }], true],
  ['correction', [{ ...prior, correction: 'Needs review' }], true],
  [
    'later repetition of exposed answer',
    [
      { ...prior, help: 'assisted' },
      { ...miss, prompt: prior.prompt, correct: true },
    ],
    true,
  ],
]
for (const [label, work, cue] of matrix)
  test('same prerequisite in general and focused plans · ' + label, () => {
    for (const focused of [false, true])
      for (const deadline of ['', '2027-01-12']) {
        const p = plan({
          now,
          profile,
          work,
          subjects: [{ ...course, deadline }],
          commitments: [],
          ...(focused ? { subjectId: 'r', topic: topics[1] } : {}),
        })
        const r = p.suggestions.find((i) => i.topic === topics[1])
        assert.ok(r?.teaching)
        assert.equal(r.teaching.first.includes(topics[0]), cue, JSON.stringify({ label, focused, deadline }))
        assert.equal(r.prerequisite?.id, cue ? 'a' : undefined)
        if (deadline) assert.match(r.reason, /tomorrow/)
      }
  })

test('G02 · a booked diagnostic preserves its prerequisite, a full mock never coaches and a short visit leaves the mock intact', () => {
  const due = '2027-01-12'
  const assessment = {
    id: 'exam',
    subjectId: course.id,
    version: 1,
    title: 'Fieldwork exam',
    type: 'exam' as const,
    dueDate: due,
    timezone: profile.timezone,
    dueAt: now + 86400000,
    topics,
    criteria: [],
    allowed: 'Closed book',
    weights: [],
    source: '',
    minutes: 60,
    remaining: 60,
    mockMinutes: 30,
    status: 'open' as const,
    submission: 'none' as const,
  }
  const choose = (stage: 'diagnostic' | 'mock', minutes = 30) => {
    const p = plan({
      now,
      profile,
      minutes,
      work: [],
      subjects: [course],
      commitments: [],
      subjectId: course.id,
      topic: topics[1],
      academic: {
        version: 1,
        assessments: [assessment],
        conflicts: [],
        rules: [],
        blocks: [
          {
            id: 'slot',
            subjectId: course.id,
            assessmentId: assessment.id,
            title: assessment.title,
            topic: topics[1],
            date: '2027-01-11',
            startAt: now,
            endAt: now + 1800000,
            minutes: 30,
            stage,
            status: 'planned',
          },
        ],
      },
    })
    assert.equal(p.suggestions[0].blockId, 'slot')
    return p.suggestions[0]
  }
  const check = choose('diagnostic')
  assert.equal(check.prerequisite?.id, 'a')
  assert.ok(check.teaching?.first.includes(topics[0]))
  assert.ok(check.prompt.includes(topics[0]))
  const mock = choose('mock')
  assert.equal(mock.prerequisite, undefined)
  assert.match(mock.prompt, /get_paper_plan.*prepare_paper/)
  assert.doesNotMatch(mock.prompt, /issue_activity|Fair comparisons/)
  const small = choose('mock', 5)
  assert.equal(small.minutes, 5)
  assert.match(small.prompt, /untimed example/)
  assert.doesNotMatch(small.prompt, /prepare_paper/)
})

test('G02 · a correction outside the recent timeline invalidates the same prerequisite on both surfaces', async (t) => {
  const { learner, db, now } = localStudy(t)
  const { web, account, api, connect } = await learner()
  const tutor = await connect('Study')
  const { id: subjectId } = await tutor<{ id: string }>('save_course', {
    name: 'Research methods',
    topics,
    operationId: op(),
  })
  const first = op(),
    second = op(),
    workId = op()
  const outline = course.outline!.map((o, index) => ({
    ...o,
    id: index ? second : first,
    requires: index ? [first] : [],
    aliases: index ? [] : ['Old name'],
  }))
  await db
    .prepare('UPDATE subjects SET outline=? WHERE id=? AND owner=?')
    .bind(JSON.stringify(outline), subjectId, account)
    .run()
  const old = now() - 10000
  await db
    .prepare(
      `INSERT INTO work (id,owner,subject_id,topic,kind,title,created_at,updated_at,help,marker,key_origin,status,answer,correct,prompt)
  VALUES (?,?,?,'Old name','check','Check',?,?,'independent','key','built-in','completed','Private early answer',1,'Which value stayed constant?')`,
    )
    .bind(workId, account, subjectId, old, old)
    .run()
  await db
    .prepare(
      `INSERT INTO work (id,owner,subject_id,topic,kind,title,created_at,updated_at,status,prompt)
   SELECT 'later-'||key,?,?,?,'lesson','Recent lesson',?+key+1,?+key+1,'completed','Explain '||key FROM json_each(?)`,
    )
    .bind(account, subjectId, 'Old name', old, old, JSON.stringify(Array(810).fill(0)))
    .run()
  async function check(expected: boolean) {
    const w = await web()
    assert.ok(w.partialHistory)
    assert.ok(!w.work.some((row) => row.id === workId))
    assert.doesNotMatch(JSON.stringify(w), /Private early answer/)
    const general = w.plan.suggestions.find((r) => r.topic === topics[1])!
    const scoped = await tutor<{ next: Recommendation }>('get_study_context', { subjectId, topic: topics[1] })
    assert.equal(general.prerequisite?.id, expected ? first : undefined)
    assert.equal(scoped.next.prerequisite?.id, expected ? first : undefined)
  }
  await check(false)
  await api('study/correct_result', {
    operationId: op(),
    id: workId,
    version: 1,
    correct: null,
    reason: 'The answer was visible.',
  })
  await check(true)
})
