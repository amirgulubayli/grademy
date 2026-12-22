import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../src/domain/planner'
import { setupPrompt, subjectPrompt } from '../src/domain/prompts'
import type { PlanInput, Subject, Work } from '../src/domain/types'

const now = Date.parse('2026-03-29T23:30:00Z') // Already Monday in London
const day = 86400000
const hidden = 'private-canary'
function subject(id = 'science'): Subject {
  return {
    id,
    name: id === 'science' ? 'Physics' : 'Economics',
    goal: hidden,
    source: hidden,
    topics: id === 'science' ? ['Moments'] : ['Supply'],
    colour: 1,
    deadline: '',
    archived: false,
    createdAt: now,
    updatedAt: now,
    version: 1,
  }
}
function fixture(...work: Work[]): PlanInput {
  return {
    now,
    subjects: [subject()],
    commitments: [],
    work,
    profile: {
      name: hidden,
      id: hidden,
      role: 'student',
      timezone: 'Europe/London',
      version: 1,
      preferences: {
        minutes: 12,
        avoidModes: [],
        instructions: hidden,
        analytics: false,
        host: hidden,
        inferModes: true,
      },
    },
  }
}
function check(days: number, patch: Partial<Work> = {}): Work {
  return {
    id: hidden + days,
    subjectId: 'science',
    topic: 'Moments',
    title: hidden,
    kind: 'check',
    mode: 'practice',
    host: hidden,
    createdAt: now - days * day,
    updatedAt: now - days * day,
    minutes: 5,
    timeKind: 'reported',
    help: 'independent',
    status: 'completed',
    correct: false,
    marker: 'key',
    source: hidden,
    prompt: hidden,
    answer: hidden,
    choices: [hidden],
    next: hidden,
    feedback: hidden,
    version: 1,
    ...patch,
  }
}
const top = (input: PlanInput) => plan(input).suggestions[0]

test('one course has usable alternatives within budget and planning is pure', () => {
  const input = fixture()
  input.minutes = 4
  const copy = structuredClone(input)
  const result = plan(input)
  assert.ok(result.suggestions.length >= 2)
  for (const s of result.suggestions) {
    assert.ok(s.minutes <= 4 && s.reason)
    assert.match(s.prompt, /Go, let’s get started.*Moments.*Physics/)
  }
  assert.deepEqual(input, copy)
  assert.deepEqual(plan(input), result)
  assert.deepEqual(plan({ ...input, minutes: 0 }).suggestions, [])
  assert.deepEqual(plan({ ...input, subjects: [] }).suggestions, [])
})

test('local deadline moves the priority once, balanced alternatives and focus survive edits', () => {
  const input = fixture(check(4, { correct: true }))
  input.subjects[0].topics.push('Torque')
  input.subjects.push(subject('econ'))
  input.commitments.push({
    id: hidden,
    title: hidden,
    subjectId: 'econ',
    date: '2026-03-30',
    minutes: 40,
    done: false,
    version: 1,
  })
  assert.equal(top(input).subjectId, 'econ')
  assert.equal(plan(input).suggestions[1].subjectId, 'science')
  assert.equal(top({ ...input, subjectId: 'science' }).kind, 'review')
  input.subjects[1].deadline = '2026-03-30'
  const before = plan(input)
  input.commitments[0].done = true
  assert.deepEqual(plan(input), before)
  input.subjects[1].deadline = '2026-03-29'
  assert.equal(top(input).kind, 'review')
  input.subjects[1].archived = true
  assert.deepEqual(plan({ ...input, subjectId: 'econ' }).suggestions, [])
})

test('open work fits the session and a live paper takes priority', () => {
  const input = fixture(check(1, { status: 'open', minutes: 8 }))
  assert.equal(top(input).kind, 'resume')
  assert.equal(top({ ...input, minutes: 5 }).kind, 'new')
  input.subjects.push(subject('econ'))
  input.subjectId = 'econ'
  input.work[0].kind = 'paper'
  assert.equal(top(input).kind, 'resume')
  assert.match(top(input).prompt, /clock/)
})

test('a retry cannot double a miss, a hint cannot clear it, a later independent pass can', () => {
  const first = check(4)
  const input = fixture(first, first, check(1, { correct: true, help: 'assisted' }))
  assert.equal(top(input).kind, 'repair')
  assert.doesNotMatch(top(input).prompt, /prerequisite/)
  input.work.push(check(3))
  assert.match(top(input).prompt, /prerequisite/)
  input.work.push(check(0, { correct: true }))
  assert.equal(plan(input).reviews[0].date, '2026-03-31')
  assert.equal(top({ ...input, now: now + day }).kind, 'review')
  input.work.push(check(-2))
  assert.equal(top({ ...input, now: now + 2 * day }).kind, 'repair')
})

test('same-day passes do not stretch spacing and a passive read changes nothing', () => {
  const input = fixture(check(1, { correct: true }), check(0, { correct: true }))
  assert.equal(plan(input).reviews[0].date, '2026-04-02')
  input.work.push(check(0, { id: 'extra', correct: true }))
  assert.equal(plan(input).reviews[0].date, '2026-04-02')
  const before = plan(input)
  input.work.push(check(0, { kind: 'resource', id: 'read' }))
  assert.deepEqual(plan(input), before)
})

test('provisional results, help and unclear conditions never award independent credit', () => {
  for (const patch of [
    { marker: 'model' },
    { marker: 'pending' },
    { marker: 'self' },
    { help: 'unknown' },
    { help: 'assisted' },
  ] as const) {
    const input = fixture(check(3, { ...patch, correct: true }))
    assert.deepEqual(plan(input).reviews, [])
    assert.equal(top(input).kind, 'practice')
  }
  assert.equal(top(fixture(check(1, { kind: 'paper', help: 'unknown' }))).kind, 'repair')
  assert.match(
    plan(fixture(check(2, { help: 'assisted' }), check(1, { help: 'assisted' }))).insights[0].detail,
    /hint/,
  )
})

test('only later independent outcomes support a tentative topic comparison and overrides win', () => {
  const input = fixture()
  for (let i = 0; i < 6; i++) {
    input.work.push(
      check(i * 3 + 2, { kind: 'lesson', mode: i < 3 ? 'visual' : 'explain', correct: null }),
      check(i * 3 + 1, { correct: i < 3 }),
    )
  }
  assert.equal(top(input).mode, 'visual')
  assert.match(plan(input).insights[0].detail, /3\/3.*0\/3.*difficulty/)
  const prefs = input.profile.preferences
  prefs.preferredMode = 'recall'
  assert.equal(top(input).mode, 'recall')
  prefs.avoidModes = ['recall', 'visual']
  assert.ok(!prefs.avoidModes.includes(top(input).mode))
  prefs.preferredMode = undefined
  prefs.avoidModes = []
  prefs.inferModes = false
  assert.equal(plan(input).insights.length, 0)
  prefs.inferModes = true
  input.work[1].help = 'assisted'
  assert.equal(plan(input).insights.length, 0)
})

test('copyable briefs omit identifiers and previous work and keep manual continuity', () => {
  const input = fixture(check(1))
  const setup = setupPrompt(input.profile, input.subjects)
  const brief = subjectPrompt(input.profile, input.subjects[0])
  for (const prompt of [setup, brief, ...plan(input).suggestions.map((s) => s.prompt)]) {
    assert.doesNotMatch(prompt, /private-canary|science/)
    assert.match(prompt, /plain-text handover/)
    assert.match(prompt, /provisional/)
  }
  assert.match(setup, /native tools/)
  assert.match(brief, /official sources/)
  assert.match(setupPrompt(input.profile, []), /what I want to learn/)
})
