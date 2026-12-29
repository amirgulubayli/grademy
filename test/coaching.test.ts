import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localStudy, op } from './study-driver'
import { practiceFocus } from '../src/domain/coaching'
import { APPROACHES, type Work, type Recommendation, type LanguageFocus } from '../src/domain/types'
import { setupFor } from '../src/web/setup'

test('private lesson plans start with the requested skill and cannot inherit another course or award evidence', async (t) => {
  const { learner } = localStudy(t)
  const { connect, web } = await learner()
  const write = await connect('Writer')
  await write('save_course', {
    operationId: op(),
    name: 'Unrelated record',
    goal: 'Only on this course',
    topics: ['Material choices'],
    approach: 'practical',
  })
  const ask = await connect('Read only', false)
  const before = await web()
  const checks = {
    language: ['Ask for directions in Hindi', /learner speaks first/i],
    quantitative: ['Estimate a journey time', /prediction, quantity/],
    argument: ['Compare two primary sources', /defensible claim/],
    practical: ['Test an error in a loop', /demonstration/],
    concept: ['Explain a scientific idea', /prediction before explaining/],
  } as const
  const starts = new Set<string>()
  for (const approach of APPROACHES) {
    const [objective, expected] = checks[approach]
    const plan = await ask('get_lesson_plan', { approach, objective, minutes: 4 })
    assert.match(String(plan.first), expected)
    assert.equal(plan.canSave, false)
    assert.equal(plan.provisional, true)
    assert.equal(plan.minutes, 4)
    assert.doesNotMatch(JSON.stringify(plan), /Unrelated record|Only on this course|Material choices/)
    starts.add(String(plan.first))
  }
  assert.equal(starts.size, APPROACHES.length)
  const feedback = await ask('get_lesson_plan', { feedbackOnly: true, languageFocus: 'interaction' })
  assert.match(JSON.stringify(feedback.review), /one question/i)
  assert.equal(feedback.canSave, false)
  assert.equal(feedback.first, undefined)
  assert.doesNotMatch(JSON.stringify(feedback), /Material choices/)
  for (const [languageFocus, check] of [
    ['comprehension', /accurate paraphrase/i],
    ['fluency', /let the learner finish/i],
    ['form', /target pattern/i],
  ] as const) {
    const plan = await ask('get_lesson_plan', {
      objective: 'Understand a request',
      approach: 'language',
      languageFocus,
    })
    const response = await ask('get_lesson_plan', { feedbackOnly: true, languageFocus })
    assert.match(String(plan.whenPartlyRight), check)
    assert.match(JSON.stringify(response.review), check)
    assert.doesNotMatch(String(plan.whenPartlyRight), /pause the conversation/)
  }
  await ask('get_lesson_plan', { approach: 'argument', languageFocus: 'form' }, true)
  await ask('get_lesson_plan', { approach: 'practical', feedbackOnly: true }, true)
  const after = await web()
  assert.equal(after.sync?.revision, before.sync?.revision)
  assert.deepEqual(after.work, [])
})

test('a foundation can unlock other goals, but a deadline or direct topic wins. Reviewed changes survive a rename', async (t) => {
  const { learner } = localStudy(t)
  const { connect, web } = await learner()
  const first = await connect('Planning'),
    second = await connect('Study')
  const labels = ['Analyse results', 'Convert units', 'Calculate a rate', 'Write a report']
  const created = await first<{ id: string }>('save_course', {
    name: 'Field research',
    topics: labels,
    operationId: op(),
  })
  const subjectId = created.id
  const proposal = {
    subjectId,
    version: 1,
    objectives: [
      { label: labels[1], approach: 'quantitative', core: true },
      { label: labels[0], prerequisites: [labels[1]], approach: 'argument' },
      { label: labels[2], prerequisites: [labels[1]], approach: 'quantitative' },
      { label: labels[3], approach: 'argument' },
    ],
  }
  const preview = await first('preview_course_update', { proposal })
  assert.match(JSON.stringify(preview.differences), /Priority topic/)
  const read = async (topic?: string) =>
    (await second<{ next: Recommendation }>('get_study_context', { subjectId, topic, start: 'go' })).next
  assert.equal((await read()).practice, undefined)
  const apply = { proposal, operationId: op(), confirm: true, preview: preview.preview }
  await first(
    'apply_course_update',
    { ...apply, proposal: { ...proposal, objectives: proposal.objectives.slice(1) } },
    true,
  )
  await first('apply_course_update', apply)
  const start = await read()
  assert.equal(start.topic, labels[1])
  assert.match(start.reason, /building block for 2/)
  assert.equal(start.practice?.approach, 'quantitative')
  assert.equal((await read(labels[0])).prerequisite?.label, labels[1])
  const unblocked = await read(labels[3])
  assert.match(unblocked.teaching!.first, /defensible claim/)
  await first('save_commitment', {
    operationId: op(),
    subjectId,
    title: 'Submit report',
    date: '2027-01-11',
    minutes: 10,
    topic: labels[3],
  })
  assert.equal((await read()).topic, labels[3])
  assert.equal((await read(labels[1])).topic, labels[1])
  const objective = (await web()).subjects[0].outline!.find((o) => o.label === labels[1])!
  assert.equal(objective.weight, undefined)
  const rename = { subjectId, version: 2, objectives: [{ id: objective.id, label: 'Change units' }] }
  const reviewed = await second('preview_course_update', { proposal: rename })
  await second('apply_course_update', {
    proposal: rename,
    operationId: op(),
    confirm: true,
    preview: reviewed.preview,
  })
  const renamed = (await web()).subjects[0].outline!.find((o) => o.id === objective.id)!
  assert.ok(renamed.core)
  assert.equal(renamed.approach, 'quantitative')
  const clear = {
    subjectId,
    version: 3,
    objectives: [{ id: objective.id, label: renamed.label, approach: null, core: false }],
  }
  const change = await first('preview_course_update', { proposal: clear })
  await second('apply_course_update', {
    proposal: clear,
    operationId: op(),
    confirm: true,
    preview: change.preview,
  })
  assert.equal((await read(renamed.label)).practice, undefined)
  assert.equal((await web()).subjects[0].outline!.find((o) => o.id === objective.id)?.core, undefined)
})

test('language practice uses completed work, not exposure, and prioritises a new unassisted turn after help', () => {
  const step = (languageFocus: LanguageFocus, patch: Partial<Work> = {}): Work => ({
    id: op(),
    kind: 'check',
    subjectId: op(),
    topic: 'Conversation',
    mode: 'practice',
    title: 'Example',
    source: '',
    host: 'Study',
    createdAt: 1,
    updatedAt: 2,
    version: 1,
    minutes: 0,
    timeKind: 'estimated',
    details: { languageFocus },
    status: 'completed',
    answer: 'A sample',
    help: 'independent',
    marker: 'model',
    correct: true,
    prompt: 'Try once',
    feedback: '',
    ...patch,
  })
  const work = [step('interaction'), step('comprehension'), step('form')]
  const focus = (history: Work[]) => practiceFocus('language', history, 'practice')?.languageFocus
  assert.equal(focus([]), 'interaction')
  assert.equal(focus([step('interaction', { status: 'open' })]), 'interaction')
  assert.equal(focus([step('interaction', { status: 'review' })]), 'interaction')
  assert.equal(focus([step('interaction', { keyOrigin: 'imported' })]), 'interaction')
  assert.equal(focus(work.slice(0, 1)), 'comprehension')
  assert.equal(focus(work.slice(0, 2)), 'form')
  assert.equal(focus(work), 'fluency')
  assert.equal(focus([...work, step('fluency')]), 'interaction')
  assert.equal(focus([step('form', { help: 'assisted' })]), 'interaction')
  assert.equal(focus([step('interaction', { help: 'assisted' }), ...work.slice(1)]), 'interaction')
  assert.equal(practiceFocus('language', work, 'review')?.languageFocus, 'interaction')
  assert.equal(practiceFocus('language', work, 'repair')?.languageFocus, 'form')
  assert.equal(practiceFocus('concept', work, 'practice')?.languageFocus, undefined)
})

test('the public prompt lets the connected tutor plan and keeps plain chat and NotebookLM usable independently', () => {
  for (const host of ['Gemini', 'ChatGPT', 'Claude']) {
    const options = { origin: 'https://grademy.io', worker: true }
    const connected = setupFor(host, options)
    assert.match(connected.prompt, /get_study_context/)
    assert.match(connected.prompt, /Once I give a topic, start with one question/)
    assert.ok(connected.prompt.length < 800)
    const plain = setupFor(host, { ...options, promptOnly: true })
    assert.match(plain.prompt, /real exchange/)
    assert.match(plain.prompt, /80\/20/)
    assert.doesNotMatch(plain.prompt, /get_lesson_plan|MCP|save_course/)
  }
  const notebook = setupFor('NotebookLM', { origin: 'https://grademy.io', worker: true })
  assert.match(notebook.prompt, /grammar contrast/)
  assert.match(notebook.prompt, /Do not upload, save or share/)
})
