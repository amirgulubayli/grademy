import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import type { SkillProgress } from '../src/domain/competency'
import type { teach } from '../src/domain/socratic'
import { localStudy, op } from './study-driver'

const topic = 'Fourier series'
const skill = 'Identify parity'
const skills = [skill, 'Find the period', 'Calculate coefficients']
type Receipt = { version: number; next: ReturnType<typeof teach> }
type SkillMap = Receipt & { skills: SkillProgress[] }

async function setup(t: TestContext) {
  const { learner, advance } = localStudy(t)
  const student = await learner()
  const call = await student.connect('Tutor')
  const { id: subjectId } = await call<{ id: string }>('save_course', {
    name: 'Mathematical Methods',
    topics: [topic],
    operationId: op(),
  })
  const focus = { subjectId, topic }
  const first = {
    ...focus,
    skills,
    skill,
    operationId: op(),
    confirm: true,
    version: 0,
    question: 'What happens to cos x when x changes sign?',
    check: 'diagnostic',
    outcome: 'correct',
    help: 'independent',
  }
  return { student, learner, advance, call, focus, first }
}

test('preview is private and read-only, and a write requires permission and confirmation', async (t) => {
  const { student, call, focus, first } = await setup(t)
  const read = await student.connect('Observer', false)
  const preview = await read<SkillMap>('get_skill_map', { ...focus, skills })
  assert.equal(preview.version, 0)
  assert.equal(preview.next.move, 'diagnose')
  assert.equal(preview.next.format, 'choice')
  assert.deepEqual(
    preview.skills.map((s) => s.name),
    skills,
  )
  await read('record_skill_check', first, true)
  await call('record_skill_check', { ...first, confirm: false }, true)
  await call('record_skill_check', { ...first, skills: undefined }, true)
  await call('record_skill_check', { ...first, skill: 'Unlisted skill' }, true)
  assert.equal((await student.web()).skillMaps?.length ?? 0, 0)
  assert.equal((await call<SkillMap>('get_skill_map', { ...focus, skills })).version, 0)
})

test('retries are idempotent and stale updates from a second assistant cannot overwrite practice', async (t) => {
  const { student, call, focus, first } = await setup(t)
  const second = await student.connect('Second tutor')
  const miss = { ...first, outcome: 'incorrect', mistake: 'conceptual' }
  const saved = await call<Receipt>('record_skill_check', miss)
  assert.equal(saved.version, 1)
  assert.equal(saved.next.move, 'probe')
  assert.equal((await call<Receipt>('record_skill_check', miss)).version, 1)
  await second('record_skill_check', { ...first, operationId: op() }, true)
  const view = await second<SkillMap>('get_skill_map', focus)
  assert.equal(view.version, 1)
  assert.equal(view.skills[0].attempts, 1)
  assert.equal(view.skills[0].needsRepair, true)
  assert.equal(view.next.mistakes[0].count, 1)
  const assisted = await second<Receipt>('record_skill_check', {
    ...first,
    skills: undefined,
    version: view.version,
    operationId: op(),
    check: 'practice',
    question: 'Which graph is symmetric?',
    help: 'assisted',
  })
  assert.equal(assisted.next.move, 'fade')
  const repaired = await call<Receipt>('record_skill_check', {
    ...first,
    skills: undefined,
    version: assisted.version,
    operationId: op(),
    check: 'practice',
    question: 'Classify the product of two odd functions.',
  })
  assert.equal(repaired.next.mistakes[0].open, false)
  assert.equal(repaired.next.skill, skills[1])
  assert.equal((await second<SkillMap>('get_skill_map', focus)).version, 3)
})

test('a learner can resume after sign-in while other accounts cannot access the map', async (t) => {
  const { student, learner, call, first, focus } = await setup(t)
  await call('record_skill_check', first)
  await student.signInAgain()
  const resumed = await student.connect('Returning tutor', false)
  const view = await resumed<SkillMap>('get_skill_map', focus)
  assert.equal(view.version, 1)
  assert.equal(view.skills[0].stage, 'independent')
  const workspace = await student.web()
  assert.equal(workspace.skillMaps?.length, 1)
  const summary = workspace.skillMaps[0]
  assert.equal(summary.subjectId, focus.subjectId)
  assert.equal(summary.topic, topic)
  assert.equal(summary.version, view.version)
  assert.deepEqual(summary.skills, view.skills)
  assert.equal(JSON.stringify(workspace.skillMaps).includes(first.question), false)
  assert.equal(workspace.work.length, 0)
  const stranger = await learner('Other learner')
  const other = await stranger.connect('Another tutor')
  await other('get_skill_map', focus, true)
  await other('record_skill_check', { ...first, operationId: op() }, true)
  assert.equal((await stranger.web()).skillMaps?.length ?? 0, 0)
  assert.equal((await resumed<SkillMap>('get_skill_map', focus)).version, 1)
})

test('the persisted map requires delayed recall, transfer and mixed evidence before completion', async (t) => {
  const { advance, call, first, focus } = await setup(t)
  const day = 86_400_000
  let result = await call<Receipt>('record_skill_check', { ...first, skills: [skill] })
  async function answer(check: string, question: string) {
    result = await call<Receipt>('record_skill_check', {
      ...first,
      skills: undefined,
      operationId: op(),
      version: result.version,
      check,
      question,
    })
    return result.next.move
  }
  assert.equal(result.next.move, 'defend')
  assert.equal((await call<SkillMap>('get_skill_map', { ...focus, intent: 'explain' })).next.move, 'explain')
  advance(day)
  assert.equal((await call<SkillMap>('get_skill_map', focus)).next.move, 'recall')
  assert.equal(await answer('recall', 'State the test for an even function.'), 'transfer')
  assert.equal(await answer('transfer', 'Which terms vanish for an odd signal?'), 'teach-back')
  assert.equal(await answer('explain', 'Explain why opposite contributions cancel.'), 'mixed')
  assert.equal(await answer('mixed', 'Find a symmetry that simplifies this integral.'), 'complete')
  const final = await call<SkillMap>('get_skill_map', focus)
  assert.equal(final.skills[0].stage, 'secure')
  assert.equal(final.version, 5)
  advance(7 * day)
  assert.equal((await call<SkillMap>('get_skill_map', focus)).next.move, 'recall')
})
