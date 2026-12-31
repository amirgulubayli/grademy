import test from 'node:test'
import assert from 'node:assert/strict'
import { competency, type SkillEvidence } from '../src/domain/competency'

const day = 86_400_000
const skill = 'Choose a method'
function check(
  at: number,
  question: string,
  kind: SkillEvidence['check'] = 'practice',
  overrides: Partial<SkillEvidence> = {},
): SkillEvidence {
  return { at, skill, question, check: kind, outcome: 'correct', help: 'independent', ...overrides }
}
function apply(skill: string) {
  return [
    check(0, 'Predict the sign', 'diagnostic', { skill }),
    check(day, 'State the rule', 'recall', { skill }),
    check(day + 1, 'Spot the flaw in this proof', 'transfer', { skill }),
  ]
}
const state = (events: SkillEvidence[], now = 2 * day) => competency([skill], events, now)
const row = (events: SkillEvidence[], now?: number) => state(events, now).skills[0]

test('no skill or no observation is not evidence of failure or mastery', () => {
  assert.deepEqual(competency([], [], 0), {
    basis: 'tutor-reported',
    skills: [],
    focus: null,
    readyForAssessment: false,
    secure: false,
  })
  const map = competency(
    ['  Choose a method ', 'Choose   A Method', '', 'Explaining'],
    [
      check(3, 'future'),
      check(-1, 'out of range'),
      check(NaN, 'invalid'),
      check(0, '   '),
      check(0, 'valid prompt', 'practice', { skill: 'other' }),
    ],
    2,
  )
  assert.deepEqual(
    map.skills.map((r) => [r.name, r.stage, r.attempts]),
    [
      [skill, 'unassessed', 0],
      ['Explaining', 'unassessed', 0],
    ],
  )
  assert.equal(map.focus, skill)
  assert.equal(map.skills[0].nextCheck, 'diagnostic')
})

test('only fresh independent checks count, and every exposure restarts the retrieval delay', () => {
  const history = [
    check(0, 'Pick one', 'diagnostic', { help: 'assisted' }),
    check(1, 'PICK   ONE'),
    check(2, 'Unknown', 'practice', { help: 'unknown' }),
  ]
  assert.equal(row(history).stage, 'assisted')
  assert.equal(row(history).independentChecks, 0)
  history.push(check(3, 'Try a fresh example', 'practice', { skill: ' CHOOSE A METHOD ' }))
  assert.equal(state(history, 4).focus, null)
  assert.equal(state(history, day + 3).focus, skill)
  history.push(check(day + 3, 'Pick one', 'recall'), check(day + 4, 'Why does it work?', 'recall'))
  assert.equal(row(history).stage, 'independent')
  assert.equal(row(history).nextReview, 2 * day + 4)
  assert.equal(row(history).independentChecks, 2)
  history.push(check(2 * day + 4, 'Give the test from memory', 'recall'))
  assert.equal(row(history, 2 * day + 4).stage, 'remembered')
})

test('changing only a number cannot establish transfer, even after a recall check', () => {
  const history = [
    check(0, 'Compare 2 units'),
    check(day, 'Name the rule', 'recall'),
    check(day + 1, 'Compare 7 units', 'transfer'),
  ]
  assert.equal(row(history).stage, 'remembered')
  assert.equal(row(history).nextCheck, 'transfer')
  assert.equal(state(history).readyForAssessment, false)
  history.push(check(day + 2, 'Which diagram disproves this?', 'transfer'))
  assert.equal(row(history).stage, 'applied')
  assert.equal(row(history).nextCheck, 'mixed')
  assert.equal(state(history).readyForAssessment, true)
  assert.equal(state(history).secure, false)
})

test('a mixed assessment covers every applied skill; premature, repeated and assisted items cannot finish it', () => {
  const other = 'Explain your choice'
  const history = [...apply(skill), check(day + 2, 'Too early', 'mixed')]
  const all = () => competency([skill, other], history, 4 * day)
  assert.equal(all().readyForAssessment, false)
  history.push(...apply(other).map((e) => ({ ...e, at: e.at + day })))
  assert.equal(all().readyForAssessment, true)
  assert.equal(all().secure, false)
  history.push(
    check(2 * day + 3, 'Too early', 'mixed'),
    check(2 * day + 4, 'Mixed B', 'mixed', { skill: other }),
  )
  assert.equal(all().focus, skill)
  history.push(check(2 * day + 5, 'Assisted', 'mixed', { help: 'assisted' }))
  assert.equal(all().secure, false)
  history.push(check(2 * day + 6, 'Fresh challenge', 'mixed'))
  assert.equal(all().secure, true)
  assert.equal(all().focus, null)
  assert.deepEqual(all(), competency([skill, other], [...history].reverse(), 4 * day))
})

test('a lapse reopens the affected skill without erasing previous evidence; a fresh repair still needs reassessment', () => {
  const history = [...apply(skill), check(day + 2, 'Integrated challenge', 'mixed')]
  assert.equal(state(history).secure, true)
  assert.equal(state(history, 8 * day + 2).focus, skill)
  history.push(check(day + 3, 'Change the sign', 'recall', { outcome: 'incorrect', mistake: 'slip' }))
  assert.equal(row(history).stage, 'applied')
  assert.equal(row(history).lastMistake, 'slip')
  assert.equal(row(history).needsRepair, true)
  assert.equal(state(history).readyForAssessment, false)
  history.push(check(day + 4, 'Change the sign'), check(day + 5, 'A cue', 'practice', { help: 'assisted' }))
  assert.equal(row(history).needsRepair, true)
  history.push(check(day + 6, 'Unaided repair', 'mixed'))
  assert.equal(state(history).readyForAssessment, true)
  assert.equal(state(history).secure, false)
  history.push(check(day + 7, 'Another challenge', 'mixed'))
  assert.equal(state(history).secure, true)
  history.push(
    check(day + 8, 'Explain this', 'explain', { outcome: 'partial' }),
    check(day + 9, 'What is missing?', 'recall', { outcome: 'unsure' }),
  )
  assert.equal(row(history).stage, 'developing')
  assert.equal(row(history).nextCheck, 'practice')
})
