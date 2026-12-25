import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
import { outlinePaper, authorPrompt, type PersonalPlan } from '../src/domain/personal-paper'
import type { Paper, Summary } from '../src/domain/papers'
import type { Work, Recommendation, Subject } from '../src/domain/types'
import { timeRows } from '../src/domain/effort'
import { aggregate } from '../src/domain/stats'

async function setup(t: TestContext) {
  const { learner, advance, db, now, route, origin } = localStudy(t)
  const { api, connect, web, account } = await learner()
  const a = await connect('Notebook'),
    b = await connect('Text tutor')
  const topics = ['Averages', 'Spread']
  const { id: subjectId } = await a<{ id: string }>('save_course', {
    name: 'Data interpretation',
    topics,
    operationId: op(),
  })
  const assessment = {
    subjectId,
    title: 'Statistics test',
    type: 'exam',
    topics,
    allowed: 'Closed book',
    mockMinutes: 30,
    weights: [
      { topic: 'Averages', weight: 75 },
      { topic: 'Spread', weight: 25 },
    ],
    dueDate: '2027-01-15',
    dueTime: '09:00',
    minutes: 120,
  }
  const change = {
    rules: [
      {
        kind: 'free',
        date: '2027-01-11',
        start: '16:00',
        end: '16:30',
        repeat: 'daily',
        until: '2027-01-14',
      },
    ],
    assessment,
  }
  const preview = await a('preview_academic_plan', { version: 0, change })
  assert.equal(preview.canApply, true, JSON.stringify(preview.issues))
  await a('apply_academic_plan', {
    version: 0,
    change,
    previewId: preview.previewId,
    operationId: op(),
    confirm: true,
  })
  const data = await web()
  const assessmentId = data.academic!.assessments[0].id
  return { a, b, api, web, subjectId, assessmentId, advance, db, account, learner, now, route, origin }
}
const request = (p: PersonalPlan) => ({
  operationId: op(),
  subjectId: p.subjectId,
  personal: p.personal,
  minutes: p.minutes,
  notesAllowed: p.notesAllowed,
  paperKind: p.paperKind,
  source: p.source,
  sourceId: p.sourceId,
  title: p.title,
  questions: p.items.map(({ topic, marks, criterion }, i) =>
    i === 0
      ? {
          topic,
          marks,
          criterion,
          kind: 'number',
          key: '9',
          prompt: 'Find the mean of 6 and 12.',
          explanation: 'Nine is the midpoint.',
        }
      : {
          topic,
          marks,
          criterion,
          kind: 'written',
          prompt: [
            '',
            'When is a median useful?',
            'What can make the mean misleading?',
            'Compare the ranges of 6,8 and 2,7.',
          ][i],
          explanation: 'Explain your choice using a specific comparison.',
        },
  ),
})
test('G09 · the confirmed block is shared across Progress, chat and a focused read. Booking records no actual time', async (t) => {
  const { a, b, web, subjectId, assessmentId, advance, now } = await setup(t)
  advance(Date.parse('2027-01-11T16:00:00Z') - now())
  const data = await web(),
    next = data.plan.suggestions[0]
  const block = data.academic!.blocks.find((b) => b.startAt === now())!
  assert.ok(block, JSON.stringify(data.academic?.blocks))
  assert.equal(next.assessmentId, assessmentId)
  assert.equal(next.blockId, block.id)
  assert.equal(next.expiresAt, block.endAt)
  const context = await a<{
    next: Recommendation
    today: { id: string }[]
    opening: { instruction: string }
  }>('get_study_context', { start: 'go' })
  assert.equal(next.decisionId, context.next.decisionId)
  assert.equal(context.opening.instruction, next.teaching?.first)
  const lesson = await a('get_lesson_plan', { minutes: Math.max(1, data.profile.preferences.minutes) })
  assert.equal(lesson.decisionId, context.next.decisionId)
  assert.equal(lesson.first, next.teaching?.first)
  assert.equal(lesson.minutes, next.minutes)
  assert.match(next.prompt, /get_timetable/)
  assert.doesNotMatch(next.prompt, /issue_activity/)
  assert.ok(context.today.some((b) => b.id === block.id))
  const focused = (await b<{ suggestions: Recommendation[] }>('get_next_action', { subjectId, minutes: 5 }))
    .suggestions[0]
  assert.equal(focused.blockId, block.id)
  assert.equal(focused.minutes, 5)
  assert.equal(aggregate(timeRows(data)).time, 0)
  assert.equal((await web()).sync!.revision, data.sync!.revision)
  advance(30 * 60000)
  const end = (await web()).plan.suggestions[0]
  assert.notEqual(end.blockId, block.id)
  assert.notEqual(end.decisionId, next.decisionId)
  await a('save_effort', {
    version: 0,
    subjectId,
    assessmentId,
    blockId: block.id,
    minutes: 20,
    action: 'report',
    operationId: op(),
  })
  const after = await web()
  assert.equal(aggregate(timeRows(after)).time, 20)
  assert.equal(after.academic!.assessments[0].remaining, 120)
})
test('G01.3 · old answers and other attempts stay closed in a second tab until this timer seals', async (t) => {
  const { api, subjectId, a } = await setup(t)
  const make = async () =>
    'papers/' +
    (
      await api<Summary>('papers', {
        operationId: op(),
        subjectId,
        minutes: 5,
        notesAllowed: false,
        starter: 'rates',
      })
    ).id
  const old = await make(),
    next = await make(),
    current = await make()
  const first = await api<Paper>(old + '/start', {})
  await api(old + '/submit', {
    answers: first.answers,
    flags: first.flags,
    current: 0,
    version: first.version,
  })
  const active = await api<Paper>(current + '/start', {})
  for (const path of [old, next, 'papers', 'export', 'effort', 'placement', 'sharing'])
    await api(path, undefined, 409)
  await api(next + '/start', {}, 409)
  await api(
    'papers',
    { operationId: op(), subjectId, minutes: 5, notesAllowed: false, starter: 'rates' },
    409,
  )
  await a('get_effort', {}, true)
  await api(current + '/submit', {
    answers: active.answers,
    flags: active.flags,
    current: 0,
    version: active.version,
  })
  assert.ok((await api<Paper>(old)).questions[0].result)
  assert.ok(await api('export'))
  assert.ok((await api<Paper>(next + '/start', {})).deadline)
})

test('G11 · balanced mock, recovered draft, timed lock, attributed feedback and fresh targeted repair on a second client', async (t) => {
  const { a, b, api, web, subjectId, assessmentId, advance, route, origin } = await setup(t)
  const opts = {
    purpose: 'mock',
    subjectId,
    assessmentId,
    count: 4,
    marks: 20,
    formats: ['number', 'written', 'written', 'written'],
    pastPaperRequested: true,
  }
  const plan = await a<PersonalPlan>('get_paper_plan', opts)
  assert.equal(plan.paperKind, 'original')
  assert.match(plan.warnings.join(' '), /syllabus/)
  assert.deepEqual(
    plan.items.map((i) => [i.topic, i.marks]),
    [
      ['Averages', 5],
      ['Averages', 5],
      ['Averages', 5],
      ['Spread', 5],
    ],
  )
  assert.equal(plan.minutes, 30)
  assert.equal(plan.notesAllowed, false)
  assert.deepEqual(plan, await api('paper-plan', opts))
  const spec = request(plan)
  for (const bad of [
    { minutes: 15 },
    { notesAllowed: true },
    { source: 'Official paper' },
    { questions: spec.questions.map((q, i) => (i === 0 ? { ...q, prompt: q.prompt + ' Answer: 9' } : q)) },
    { questions: spec.questions.map((q, i) => (i === 1 ? { ...q, marks: 3 } : q)) },
    {
      questions: spec.questions.map((q, i) =>
        i === 1 ? { ...q, prompt: '  Find the mean of 6 and 12?' } : q,
      ),
    },
    { questions: spec.questions.map((q, i) => (i === 1 ? { ...q, criterion: 'Unrelated concept' } : q)) },
  ])
    await a('prepare_paper', { ...spec, ...bad }, true)
  const { summary } = await a<{ summary: Summary }>('prepare_paper', spec)
  assert.equal(summary.purpose, 'mock')
  assert.doesNotMatch(JSON.stringify(summary), /midpoint|mean of/)
  assert.equal((await b<{ summary: Summary }>('prepare_paper', spec)).summary.id, summary.id)
  const path = 'papers/' + summary.id
  const { markdown } = await api('connections/brief?subjectId=' + subjectId)
  const pass = await api('connections/pass', { subjectId, preview: markdown })
  const timer = await a('save_effort', { subjectId, action: 'start', operationId: op(), version: 0 })
  await api(path + '/start', { untimed: false }, 409)
  await b('save_effort', { action: 'pause', entryId: timer.id, operationId: op(), version: 1 })
  await api(path + '/start', { untimed: true }, 400)
  const start = await api<Paper>(path + '/start', {})
  await api('connections/brief?subjectId=' + subjectId, undefined, 409)
  await api('connections/pass', { subjectId, preview: markdown }, 409)
  const during = await web()
  assert.deepEqual(during.plan.suggestions, [])
  assert.deepEqual(
    during.work.map((w) => w.id),
    [summary.id],
  )
  assert.doesNotMatch(JSON.stringify(during), /mean of|midpoint|Averages|Spread|Nine/)
  const handover = await route(origin + '/api/study-pass', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: pass.id, phrase: pass.phrase }),
  })
  assert.equal(handover.status, 409)
  assert.doesNotMatch(await handover.text(), /Averages|midpoint|Spread|Nine/)
  assert.doesNotMatch(JSON.stringify(start), /midpoint|explanation|solution/)
  assert.equal(start.deadline! - start.started!, 1800000)
  await a('save_effort', { action: 'resume', entryId: timer.id, operationId: op(), version: 2 }, true)
  await a('get_paper_plan', opts, true)
  await b('get_course', { subjectId }, true)
  await b('start_practice', { operationId: op(), subjectId, topic: 'Spread' }, true)
  await api('practice-option', { subjectId, topic: 'Spread', operationId: op() }, 409)
  const timed = await b('get_study_context')
  assert.doesNotMatch(JSON.stringify(timed), /mean of|midpoint|Averages|Spread|Nine/)
  const draft = {
    version: start.version,
    answers: ['9', 'Use it for a high outlier.', 'One extreme value.', 'Ranges of two and five.'],
    flags: start.flags,
    current: 1,
  }
  const saved = await api<Paper>(path + '/draft', draft)
  advance(8 * 60000)
  const reload = await api<Paper>(path)
  assert.deepEqual(reload.answers, draft.answers)
  assert.equal(reload.deadline, start.deadline)
  const done = await api<Paper>(path + '/submit', { ...draft, version: saved.version })
  assert.ok(done.sealed)
  assert.match(done.questions[0].result!.explanation, /midpoint/)
  const work = (await web()).work
  assert.equal(work[0].correct, null)
  assert.equal(work[0].keyMatch, true)
  assert.equal(work[1].marker, 'pending')
  const input = {
    operationId: op(),
    id: work[1].id,
    version: done.version,
    criterion: plan.items[1].criterion,
    result: 'revise',
    evidence: 'A direction is given without explaining why the outlier matters.',
    next: 'Contrast two samples.',
  }
  await b('review_paper_question', { ...input, criterion: 'Different step' }, true)
  const reviewed = await b('review_paper_question', input)
  assert.equal(reviewed.verified, false)
  assert.deepEqual(reviewed, await b('review_paper_question', input))
  const refreshed = await api<Paper>(path)
  assert.equal(refreshed.questions[1].review!.author, 'model')
  assert.ok(!refreshed.questions[2].review)
  const repair = await a<PersonalPlan>('get_paper_plan', { subjectId, purpose: 'repair' })
  assert.equal(repair.minutes, 5)
  assert.ok(repair.items.every((q) => q.linkedWork === work[1].id && q.criterion === input.criterion))
  assert.doesNotMatch(repair.prompt, /outlier matters|[0-9a-f-]{36}/)
  const save = { operationId: op(), personal: repair.personal, subjectId }
  const set = await api<Summary>('paper-practice', save)
  assert.deepEqual(await api('paper-practice', save), set)
  const second = 'papers/' + set.id
  const action = await api<Paper>(second + '/start', { untimed: true })
  assert.ok(action.questions.every((q) => !q.linkedWork && !q.result))
  await api(second + '/submit', {
    version: action.version,
    current: 1,
    answers: ['A new response', 'Another response'],
    flags: [false, false],
  })
  const fresh = (await web()).work.filter((w) => w.paperId === set.id)
  assert.ok(fresh.every((w) => w.relatedId === work[1].id && w.status === 'review' && w.correct === null))
  assert.notEqual(fresh[0].prompt, fresh[1].prompt)
})
test('G11 · only current owned sources apply, stale previews fail and all previous prompts remain excluded', async (t) => {
  const { a, api, web, subjectId, assessmentId, learner } = await setup(t)
  const options = { subjectId, assessmentId, purpose: 'mock', count: 4, marks: 20 }
  const plan = await a<PersonalPlan>('get_paper_plan', options)
  const other = await (await learner('Another student')).connect('Different')
  await other('get_paper_plan', options, true)
  await a(
    'get_paper_plan',
    {
      ...options,
      furnished: { sourceId: op(), document: 'question-paper', permitted: true, markingMaterial: 'provided' },
    },
    true,
  )
  await a('get_paper_plan', { ...options, minutes: 15 }, true)
  const stale = request(plan)
  const { version } = (await web()).subjects[0]
  await a('save_course', { id: subjectId, version, goal: 'A new course target', operationId: op() })
  await a('prepare_paper', stale, true)
  const fresh = request(await a<PersonalPlan>('get_paper_plan', options))
  await a('prepare_paper', fresh)
  await api('papers', { ...fresh, operationId: op() }, 400)
  await api('papers', { ...fresh, operationId: op(), personal: undefined, paperKind: 'provided' }, 400)
  assert.equal((await api<Summary[]>('papers')).length, 1)
})
test('G11 · a learner-identified paper has a distinct edition, permission and marking-material status', () => {
  const sourceId = op()
  const course: Subject = {
    id: op(),
    name: 'Teaching',
    topics: ['Feedback'],
    materials: [
      {
        id: sourceId,
        title: 'Practice pack',
        edition: '2027',
        location: 'p.4',
        origin: 'material',
        revision: 1,
        issuer: 'Tutor',
        url: '',
        excerpt: '',
        observedAt: '',
        links: [],
      },
    ],
    source: '',
    goal: '',
    colour: 0,
    archived: false,
    deadline: '',
    createdAt: 0,
    updatedAt: 0,
    version: 1,
  }
  const assessment = {
    id: op(),
    subjectId: course.id,
    version: 1,
    topics: course.topics,
    criteria: [],
    weights: [],
    title: 'Spring course',
    allowed: 'Open book',
    mockMinutes: 20,
  } as unknown as NonNullable<Parameters<typeof outlinePaper>[3]>
  const options = {
    purpose: 'mock' as const,
    furnished: {
      sourceId,
      document: 'question-paper' as const,
      permitted: true as const,
      markingMaterial: 'unavailable' as const,
    },
  }
  const supplied = outlinePaper(course, [], options, assessment)
  assert.equal(supplied.paperKind, 'provided')
  const extract = outlinePaper(
    course,
    [],
    { ...options, furnished: { ...options.furnished, extent: 'extract' } },
    assessment,
  )
  assert.equal(extract.paperKind, 'extract')
  assert.match(extract.source, /Supplied extract/)
  assert.match(authorPrompt(extract), /only the permitted extract/)
  assert.doesNotMatch(authorPrompt(extract), /different case for each question/)
  assert.match(supplied.source, /2027/)
  assert.equal(supplied.notesAllowed, true)
  assert.throws(() => outlinePaper(course, [], options, { ...assessment, topics: [] }), /which topics/)
  assert.throws(
    () => outlinePaper(course, [], options, { ...assessment, weights: [{ topic: 'Feedback', weight: 80 }] }),
    /100%/,
  )
  assert.equal(
    outlinePaper(course, [], options, { ...assessment, allowed: 'No notes allowed' }).notesAllowed,
    false,
  )
  const w = {
    id: op(),
    subjectId: course.id,
    topic: 'Feedback',
    correct: false,
    status: 'completed',
    details: { sourceId },
    marker: 'key',
  } as Work
  course.materials!.push({ ...course.materials![0], id: op(), replaces: sourceId, edition: '2028' })
  assert.throws(() => outlinePaper(course, [], options, assessment), /edition/)
  assert.throws(() => outlinePaper(course, [w], { purpose: 'repair' }), /mistake/)
})
