import assert from 'node:assert/strict'
import test from 'node:test'
import { teach } from '../src/domain/socratic'
import type { SkillEvidence } from '../src/domain/competency'

const day = 86_400_000
const skills = ['Parity', 'Period', 'Coefficients', 'Series']
function answer(at: number, overrides: Partial<SkillEvidence> = {}): SkillEvidence {
  return {
    at,
    skill: 'Parity',
    question: 'Identify symmetry ' + at,
    check: 'diagnostic',
    outcome: 'correct',
    help: 'independent',
    ...overrides,
  }
}

test('maps an empty goal, respects direct requests and phases the initial diagnostic', () => {
  assert.equal(teach([], [], 0).move, 'map')
  assert.equal(teach([], [], 0, 'explain').move, 'explain')
  const history: SkillEvidence[] = []
  for (const [i, format] of ['choice', 'classification', 'written'].entries()) {
    const next = teach(skills, history, i)
    assert.equal(next.move, 'diagnose')
    assert.equal(next.skill, skills[i])
    assert.equal(next.format, format)
    assert.deepEqual(next.diagnostic, { target: 3, sampled: i })
    history.push(answer(i, { skill: skills[i] }))
  }
  assert.equal(teach(skills, history, 4).check, 'diagnostic')
  assert.match(teach(skills, history, 4).instruction, /connected/)
  assert.equal(teach(skills, history, 4, 'easier').move, 'easier')
  assert.equal(teach(skills, history, 4, 'harder').move, 'challenge')
  assert.equal(teach(skills, history, 4, 'review').skill, 'Parity')
})

test('probe one misconception before going on, switch to modelling on a second miss', () => {
  const miss = answer(1, { outcome: 'incorrect', mistake: 'conceptual' })
  const next = teach(skills, [miss], 2)
  assert.equal(next.skill, 'Parity')
  assert.equal(next.format, 'classification')
  assert.match(next.instruction, /counterexample/)
  const retry = teach(skills, [miss, { ...miss, at: 2 }], 2)
  assert.equal(retry.move, 'worked-example')
  assert.equal(retry.mistakes[0].count, 2)
  assert.equal(teach(skills, [{ ...miss, mistake: 'procedural' }], 2).format, 'order')
  assert.equal(teach(skills, [answer(1, { outcome: 'unsure' })], 2).move, 'worked-example')
  assert.equal(
    teach(skills, [answer(1, { outcome: 'partial', mistake: 'guess why' })], 2).mistakes[0].kind,
    'uncertain',
  )
})

test('hints fade and repeated answers cannot close an observed gap', () => {
  const miss = answer(1, { outcome: 'incorrect', mistake: 'slip' })
  const hint = answer(2, { help: 'assisted' })
  const repeated = answer(3, { question: ' IDENTIFY   symmetry 1 ' })
  assert.equal(teach(skills, [miss, hint], 3).move, 'fade')
  const retry = teach(skills, [repeated, hint, miss], 3)
  assert.equal(retry.mistakes[0].open, true)
  assert.equal(retry.skill, 'Parity')
  assert.equal(retry.move, 'probe')
  const recovered = teach(skills, [miss, hint, repeated, answer(4)], 4)
  assert.equal(recovered.mistakes[0].open, false)
  assert.equal(recovered.skill, 'Period')
})

test('defend an independent answer, then wait for delayed recall and interleave due ideas', () => {
  const history = [answer(0), answer(1, { check: 'explain' })]
  assert.equal(teach(['Parity'], history.slice(0, 1), 1).move, 'defend')
  assert.equal(teach(['Parity'], history, day).move, 'consolidate')
  const review = teach(skills, [...history, answer(day, { skill: 'Period' })], day + 1)
  assert.equal(review.move, 'recall')
  assert.equal(review.skill, 'Parity')
  assert.equal(review.alternateSkill, 'Period')
})

test('a fresh transfer, teach-back and mixed assessment lead to completion, then review', () => {
  const history = [answer(0), answer(day, { check: 'recall' })]
  const next = () => teach(['Parity'], history, history.at(-1)!.at)
  assert.equal(next().move, 'transfer')
  history.push(answer(day + 1, { check: 'transfer' }))
  assert.equal(next().move, 'transfer', 'changing numbers alone is rehearsal')
  history.push(answer(day + 2, { check: 'transfer', question: 'Which Fourier terms vanish?' }))
  assert.equal(next().move, 'teach-back')
  history.push(answer(day + 3, { check: 'explain' }))
  assert.equal(next().move, 'mixed')
  history.push(answer(day + 4, { check: 'mixed' }))
  assert.equal(next().move, 'complete')
  assert.equal(teach(['Parity'], history, 8 * day + 4).move, 'recall')
})

test('ignore unrelated, empty and future evidence and normalise skill labels', () => {
  const history = [
    answer(0, { skill: ' pARity ' }),
    answer(1, { skill: 'Grammar', outcome: 'incorrect' }),
    answer(2, { question: ' ', outcome: 'unsure' }),
    answer(3, { outcome: 'partial' }),
  ]
  assert.deepEqual(teach(skills, history, 2), teach(skills, [answer(0)], 2))
})
