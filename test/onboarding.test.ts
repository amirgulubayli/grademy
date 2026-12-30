import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'

const foundation = { name: 'Foundations', objectives: [{ label: 'Signs' }] }
const applied = {
  name: 'Modelling',
  prerequisites: ['Foundations'],
  objectives: [{ label: 'Rates' }, { label: 'Growth', prerequisites: ['Rates'] }],
  sources: [
    {
      title: 'Module handbook',
      origin: 'publication',
      issuer: 'Example College',
      edition: '2027',
      location: 'p. 10',
      topics: ['Growth'],
    },
  ],
}
const proposal = {
  profile: { institution: 'Example College', degree: 'Applied Science', year: 'First', examWindow: 'April' },
  modules: [applied, foundation],
}
type Result = {
  modules: { subjectId: string; name: string; profile: typeof proposal.profile }[]
  next: { tool: string; topic: string; subjectId: string }
}
test('an approved intake travels between clients and leads from a dependent module to one prerequisite check', async (t) => {
  const { learner } = localStudy(t)
  const a = await learner(),
    first = await a.connect('First'),
    second = await a.connect('Second'),
    reader = await a.connect('Reader', false)
  const { preview } = await first('preview_onboarding', { proposal })
  assert.equal((await a.web()).subjects.length, 0)
  const input = { operationId: op(), preview, proposal, confirm: true }
  await reader('apply_onboarding', input, true)
  await first('apply_onboarding', { ...input, confirm: false }, true)
  await first('apply_onboarding', { ...input, proposal: { ...proposal, profile: { year: 'Third' } } }, true)
  const other = await learner('Other')
  await (
    await other.connect('Other')
  )('apply_onboarding', input, true)
  assert.equal((await a.web()).subjects.length, 0)
  const receipt = await first('apply_onboarding', input)
  assert.deepEqual(await second('apply_onboarding', input), receipt)
  const { subjects, work } = await a.web()
  assert.equal(subjects.length, 2)
  assert.equal(work.length, 0)
  const m = subjects.find((s) => s.name === applied.name)!
  assert.equal(m.deadline, '')
  assert.deepEqual(m.outline![1].requires, [m.outline![0].id])
  assert.deepEqual(m.materials![0].links, [m.outline![1].id])
  const { modules, next } = await second<Result>('get_onboarding', { subjectId: m.id })
  assert.deepEqual(modules.find((s) => s.subjectId === m.id)?.profile, proposal.profile)
  assert.equal(next.tool, 'get_placement')
  assert.equal(next.topic, 'Signs')
  assert.equal(next.subjectId, subjects.find((s) => s.name === foundation.name)?.id)
  await second(next.tool, { subjectId: next.subjectId, topic: next.topic })
  const item = await second<{ id: string }>('issue_activity', {
    operationId: op(),
    subjectId: next.subjectId,
    topic: next.topic,
    title: 'Signs',
    mode: 'practice',
    prompt: 'What is the sign of the product of two negative values?',
  })
  const resume = await first<Result>('get_onboarding')
  assert.deepEqual(resume.next, { tool: 'get_study_context', subjectId: next.subjectId, resumeId: item.id })
  await first('get_study_context', { subjectId: next.subjectId, resumeId: item.id })
  const repeat = await first('preview_onboarding', { proposal })
  assert.deepEqual(repeat.create, [])
  await first('apply_onboarding', { ...input, operationId: op(), preview: repeat.preview }, true)
})
test('rejects invalid graphs, duplicate names and stale previews without partial writes', async (t) => {
  const a = await localStudy(t).learner(),
    call = await a.connect('First')
  for (const modules of [
    [applied],
    [foundation, { ...foundation, name: '  FOUNDATIONS ' }],
    [applied, { ...foundation, prerequisites: ['Modelling'] }],
    [{ ...foundation, objectives: [{ label: 'Signs', prerequisites: ['Signs'] }] }],
  ]) {
    await call('preview_onboarding', { proposal: { modules } }, true)
  }
  const { preview } = await call('preview_onboarding', { proposal })
  await call('save_course', { operationId: op(), name: 'Other', topics: ['Observation'] })
  await call('apply_onboarding', { operationId: op(), confirm: true, preview, proposal }, true)
  assert.deepEqual(
    (await a.web()).subjects.map((s) => s.name),
    ['Other'],
  )
})
