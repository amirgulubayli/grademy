import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Subject } from '../src/domain/types'
import { makePractice } from '../src/server/practice'
import { activity } from '../src/server/contracts'

function subject(name: string): Subject {
  return {
    name,
    id: 'fc785a6e-5798-4e08-98e5-6397c5a72bff',
    goal: '',
    source: '',
    topics: ['Moments'],
    colour: 0,
    deadline: '',
    archived: false,
    createdAt: 0,
    updatedAt: 0,
    version: 1,
  }
}

test('specific requests never drift to a neighbouring topic or a course default', () => {
  for (const [course, topic] of [
    ['Physics', 'Angular momentum'],
    ['Physics', 'Moments of inertia'],
    ['Maths', 'Implicit differentiation'],
    ['Biology', 'Cell division'],
    ['Chemistry', 'Metallic bonding'],
    ['Computer Science', 'Binary trees'],
    ['English', 'Metaphysical poetry'],
    ['History', 'French Revolution'],
    ['Economics', 'Income elasticity'],
    ['Unknown', ''],
    ['Physics', '代数'],
    ['Computer Science', 'Moments'],
  ])
    assert.equal(makePractice(subject(course), topic, 1), null, topic)
})

test('all courses generate valid, repeatable server activities with unambiguous keys', () => {
  for (const name of [
    'Maths',
    'Physics',
    'Biology',
    'Chemistry',
    'Economics',
    'Computer Science',
    'English',
    'History',
    'Geography',
    'Business',
    'Psychology',
  ]) {
    const course = subject(name)
    for (let seed = 0; seed < 48; seed++) {
      const item = makePractice(course, '', seed)
      assert.ok(item, name)
      assert.deepEqual(item, makePractice(course, name, seed))
      assert.deepEqual(item, makePractice(course, 'General', seed))
      activity.parse({ ...item, operationId: 'practice-test', subjectId: course.id, source: 'Original' })
      assert.ok(item.hint && item.explanation && item.hint !== item.explanation)
      assert.ok(!item.prompt.includes(item.explanation))
      if (item.choices) {
        assert.equal(new Set(item.choices).size, item.choices.length)
        assert.ok(item.choices.includes(item.solution))
      } else assert.ok(Number.isFinite(Number(item.solution)))
    }
  }
})

test('lever and curve carry only givens and agree with independent calculations', () => {
  for (let seed = 0; seed < 60; seed++) {
    const lever = makePractice(subject('GCSE Physics'), 'Angular moments', seed)
    const curve = makePractice(subject('A-Level Mathematics'), 'Differentiation', seed)
    assert.ok(lever?.visual?.kind === 'lever')
    assert.ok(curve?.visual?.kind === 'curve')
    assert.deepEqual(Object.keys(lever.visual).sort(), ['angle', 'distance', 'force', 'kind'])
    assert.deepEqual(Object.keys(curve.visual).sort(), ['a', 'b', 'c', 'kind', 'x'])
    const { distance, force, angle } = lever.visual
    assert.ok(Math.abs(Number(lever.solution) - force * distance * Math.sin((angle * Math.PI) / 180)) < 1e-9)
    const { a, b, c, x } = curve.visual
    const f = (v: number) => a * v * v + b * v + c
    assert.equal(Number(curve.solution), (f(x + 1) - f(x - 1)) / 2)
    for (const item of [curve, lever]) {
      assert.equal(item.mode, 'visual')
      assert.doesNotMatch(item.prompt, /answer is|solution/i)
    }
  }
})

test('explicit topics preserve learner labels and vary the actual question', () => {
  for (const [name, topic] of [
    ['Maths', 'Quadratics'],
    ['Physics', 'Moments'],
    ['Biology', 'Osmosis'],
    ['Chemistry', 'Moles'],
    ['Economics', 'Supply & demand'],
    ['CS', 'Binary'],
    ['English Literature', 'Simile'],
  ]) {
    const first = makePractice(subject(name), topic, 0)
    assert.equal(first?.topic, topic)
    assert.notEqual(first?.prompt, makePractice(subject(name), topic, 1)?.prompt)
  }
})
