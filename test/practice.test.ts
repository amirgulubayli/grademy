import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Subject } from '../src/domain/types'
import { makePractice, practiceTopics } from '../src/server/practice'
import { familyKey, itemKey } from '../src/domain/evidence'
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

test('fresh application checks change the scenario and keep keys consistent with the givens', () => {
  for (const [course, topic] of [
    ['Maths', 'Linear equations'],
    ['Maths', 'Area'],
    ['Maths', 'Percentages'],
    ['Maths', 'Differentiation'],
    ['Physics', 'Moments'],
    ['Biology', 'Respiration'],
    ['History', 'Sources'],
  ]) {
    const s = subject(course)
    for (let i = 0; i < 30; i++) {
      const item = makePractice(s, topic, i, true)
      assert.ok(item, topic)
      assert.notEqual(item.prompt, makePractice(s, topic, i)?.prompt)
      activity.parse({ ...item, operationId: 'transfer-test', subjectId: s.id })
      if (item.choices) {
        assert.equal(item.choices.filter((x) => x === item.solution).length, 1)
        continue
      }
      const [first, second, third] = item.prompt.match(/\d+/g)!.map(Number)
      const expected =
        topic === 'Linear equations'
          ? (third - first) / second
          : topic === 'Differentiation'
            ? 2 * first * third + second
            : topic === 'Percentages'
              ? (100 * (second - first)) / first
              : first * second
      assert.equal(Number(item.solution), expected, topic)
    }
  }
  assert.equal(makePractice(subject('Maths'), 'Something else', 1, true), null)
})

test('every listed topic offers three distinct core questions and a structurally different application', () => {
  assert.equal(practiceTopics.length, 32)
  assert.equal(new Set(practiceTopics.map(([name]) => name)).size, 11)
  for (const [name, topic] of practiceTopics) {
    const course = subject(name)
    const examples = Array.from({ length: 24 }, (_, i) => makePractice(course, topic, i)!)
    assert.ok(new Set(examples.map(itemKey)).size >= 3, topic)
    const stems = new Set(examples.map(familyKey))
    for (let seed = 0; seed < 24; seed++) {
      const application = makePractice(course, topic, seed, true)
      assert.ok(application, topic)
      assert.equal(application.topic, topic)
      assert.ok(!stems.has(familyKey(application)), topic)
      assert.ok(application.hint && application.explanation)
      activity.parse({ ...application, operationId: 'applied-test', subjectId: course.id })
      if (application.choices) {
        assert.equal(application.choices.filter((option) => option === application.solution).length, 1, topic)
        assert.equal(new Set(application.choices).size, application.choices.length)
      } else assert.ok(Number.isFinite(Number(application.solution)))
    }
  }
})

test('recalculate application answers from the wording, including dimensional and money problems', () => {
  const checks: Record<string, (numbers: number[]) => number> = {
    'Unit rates': ([pumps, total, minutes, time]) => (total * time) / (minutes * pumps),
    Quadratics: ([area, gap]) => (Math.sqrt(gap * gap + 4 * area) - gap) / 2,
    Forces: ([mass, a, resistance]) => mass * a + resistance,
    Electricity: ([a, b, volts]) => volts / (a + b),
    Waves: ([count, seconds, speed]) => (seconds * speed) / count,
    Moles: ([ratio, quantity, mass]) => ratio * quantity * mass,
    'Atomic structure': ([p, n]) => p + n + 2,
    Elasticity: ([ratio, price]) => ratio * price,
    Inflation: ([start, rate]) => Math.round(start * (1 + rate / 100)),
    Binary: (values) => parseInt(String(values[5]).slice(1), 2),
    Algorithms: ([, start]) => start + 1,
    Programming: ([start, end, step]) => Math.ceil((end - start) / step),
    Profit: ([fixed, cost, sale, count]) => count * sale - (fixed + count * cost),
  }
  const checked = new Set<string>()
  for (const [name, topic] of practiceTopics) {
    if (!checks[topic]) continue
    for (let seed = 0; seed < 30; seed++) {
      const q = makePractice(subject(name), topic, seed, true)!
      const values = q.prompt.match(/\d+(?:\.\d+)?/g)!.map(Number)
      assert.equal(Number(q.solution), checks[topic](values), topic + ' · ' + q.prompt)
    }
    checked.add(topic)
  }
  assert.equal(checked.size, Object.keys(checks).length)
})
