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
    keyOrigin: 'built-in',
    source: hidden,
    prompt: hidden + ' example ' + days,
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
  assert.equal(before.suggestions[0].commitmentId, hidden)
  assert.equal(top(input).subjectId, 'econ')
  assert.equal(top(input).commitmentId, undefined)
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
  input.work[0].paperDeadline = null
  assert.equal(top(input).subjectId, 'econ')
  input.work[0].paperDeadline = now + day
  assert.equal(top(input).subjectId, 'econ')
  input.subjectId = undefined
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
    assert.equal(plan(input).reviews.length, 1)
    assert.equal(top(input).kind, 'review')
    assert.equal(top(input).stage, 'practise')
    assert.deepEqual(plan({ ...input, adaptive: false }).reviews, [])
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

test('the next useful decision changes from diagnosis through independent recall and application', () => {
  const input = fixture()
  const stage = () => plan(input).objectives[0].stage
  assert.equal(stage(), 'diagnose')
  input.work.push(check(6, { prompt: 'Find the moment at 3 m.' }))
  assert.equal(stage(), 'explain')
  input.work.push(check(5, { prompt: 'Find the moment at 4 m.', help: 'assisted', correct: true }))
  assert.equal(stage(), 'explain')
  assert.equal(plan(fixture(input.work[1])).objectives[0].stage, 'practise')
  input.work.push(check(4, { prompt: 'Find the moment at 5 m.', correct: true }))
  assert.equal(stage(), 'independent')
  input.work.push(check(2, { prompt: 'Find the moment at 6 m.', correct: true, purpose: 'recall' }))
  assert.equal(stage(), 'remembered')
  assert.equal(top(input).purpose, 'transfer')
  assert.match(top(input).prompt, /Change the setting/i)
  input.work.push(check(1, { prompt: 'Find the moment at 7 m.', correct: true, purpose: 'transfer' }))
  assert.equal(stage(), 'remembered', 'Changing just the numbers cannot demonstrate transfer.')
  input.work.push(check(0, { prompt: 'What load balances the crane?', correct: true, purpose: 'transfer' }))
  assert.equal(stage(), 'applied')
  assert.equal(top(input).mode, 'teach-back')
  input.work.push(check(-1, { prompt: 'Balance the seesaw.', correct: false }))
  assert.equal(plan({ ...input, now: now + day }).objectives[0].stage, 'explain')
})

test('the exact same question cannot postpone a review, count as a new context or erase a miss', () => {
  const item = 'What force is needed?'
  const a = check(6, { prompt: item, correct: true })
  const b = check(3, { prompt: '   WHAT  force is needed? ', correct: true, purpose: 'recall' })
  const c = check(0, { prompt: item, correct: true, purpose: 'transfer' })
  const result = plan(fixture(c, b, a))
  assert.equal(result.objectives[0].stage, 'independent')
  const [original] = plan(fixture(a)).reviews
  assert.equal(result.reviews[0].date, original.date)
  assert.equal(original.readyAt, a.updatedAt + day)
  assert.deepEqual(result.reviews, [{ ...original, readyAt: c.updatedAt + day }])
  assert.equal(top(fixture({ ...a, correct: false }, b, c)).kind, 'repair')
  for (const keyOrigin of [undefined, 'legacy', 'assistant', 'learner', 'imported', 'none'] as const) {
    const planWithKey = plan(fixture({ ...a, keyOrigin }))
    assert.equal(planWithKey.reviews.length, keyOrigin === 'legacy' || keyOrigin === 'imported' ? 0 : 1)
    assert.equal(planWithKey.objectives[0].stage, 'practise')
  }
})

test('crossing midnight, leaving the tab open and a delayed answer to an old question cannot prove retention', () => {
  const first = check(1, {
    correct: true,
    createdAt: Date.parse('2026-03-28T23:59:00Z'),
    updatedAt: Date.parse('2026-03-28T23:59:00Z'),
  })
  const later = check(0, {
    correct: true,
    createdAt: first.updatedAt + 120000,
    updatedAt: first.updatedAt + 120000,
  })
  assert.equal(plan(fixture(first, later)).objectives[0].stage, 'independent')
  const long = { ...later, updatedAt: now + day }
  assert.equal(plan({ ...fixture(first, long), now: now + day }).objectives[0].stage, 'independent')
  const spaced = { ...later, createdAt: first.updatedAt + day, updatedAt: first.updatedAt + day }
  assert.equal(plan({ ...fixture(first, spaced), now: now + day }).objectives[0].stage, 'remembered')
})

test('a calendar reminder cannot prompt delayed recall before the actual elapsed gap', () => {
  const completed = Date.parse('2026-04-08T22:55:00Z')
  const first = check(0, { correct: true, createdAt: completed, updatedAt: completed })
  const a = { ...fixture(first), now: completed + 10 * 60_000 }
  assert.equal(plan(a).reviews[0].date, '2026-04-09')
  assert.equal(top(a).mode, 'teach-back')
  assert.doesNotMatch(top(a).prompt, /Check delayed recall/)
  assert.equal(top({ ...a, now: completed + day - 1 }).kind, 'practice')
  assert.equal(top({ ...a, now: completed + day }).kind, 'review')
  const hintTime = completed + day - 60000
  a.work.push(check(1, { help: 'assisted', correct: true, createdAt: hintTime, updatedAt: hintTime }))
  assert.equal(top({ ...a, now: completed + day }).kind, 'practice')
  assert.equal(top({ ...a, now: hintTime + day }).kind, 'review')
})

test('topic labels are case and whitespace stable, and a task consumes only its own remaining budget', () => {
  const input = fixture(check(2, { topic: '  CELL    Respiration ', correct: true }))
  input.subjects[0] = { ...subject(), name: 'Biology', topics: ['Photosynthesis', 'Cell respiration'] }
  input.commitments = [
    {
      id: 'due-task',
      subjectId: 'science',
      title: 'Cell respiration worksheet',
      date: '2026-03-30',
      minutes: 5,
      done: false,
      version: 1,
    },
  ]
  for (const [available, left, expected] of [
    [10, 85, 10],
    [60, 85, 60],
    [60, 5, 5],
  ]) {
    input.minutes = available
    input.commitments[0].minutes = left
    const item = top(input)
    assert.equal(item.topic, 'Cell respiration')
    assert.equal(item.minutes, expected)
    assert.match(item.prompt, /Cell respiration worksheet/)
    assert.equal(item.workId, input.work[0].id)
    assert.equal(plan(input).objectives.length, 2)
    assert.doesNotMatch(item.prompt, /private-canary/)
  }
  const task = input.commitments[0]
  task.date = '2026-03-29'
  assert.equal(top(input).overdue, true)
  assert.match(top(input).prompt, /reschedule/i)
  task.title = 'Photosynthesis and cell respiration'
  assert.equal(top(input).needsTaskTopic, true)
  assert.equal(top(input).workId, undefined)
  assert.match(top(input).prompt, /Ask which part/)
  task.topic = 'Photosynthesis'
  assert.equal(top(input).topic, 'Photosynthesis')
  task.topic = 'Removed topic'
  assert.equal(top(input).needsTaskTopic, true)
  task.done = true
  assert.equal(top(input).commitmentId, undefined)
})

test('immediate exercises remain in a lesson, each later check informs at most one tentative comparison', () => {
  for (const help of ['independent', 'assisted'] as const) {
    const input = fixture()
    for (let i = 0; i < 6; i++) {
      const d = i * 4 + 3
      input.work.push(
        check(d, { kind: 'lesson', mode: i < 3 ? 'visual' : 'explain', correct: null }),
        check(d - 0.01, { help, correct: i >= 3 }),
        check(d - 2, { correct: i < 3 }),
        check(d - 2.5, { correct: i >= 3 }),
      )
    }
    const trend = () => plan(input).insights.find((x) => x.title.startsWith('Try visual'))
    assert.match(trend()!.detail, /3\/3.*0\/3.*difficulty/)
    input.work[2].help = 'assisted'
    assert.equal(trend(), undefined)
    input.work[2].help = 'independent'
    input.work[2].prompt = input.work[1].prompt
    assert.equal(trend(), undefined)
    input.work[2].prompt = 'A different scenario'
    input.work.push(check(2, { kind: 'lesson', mode: 'recall', correct: null }))
    assert.equal(trend(), undefined)
  }
})

test('an intentional topic choice survives louder deadlines and unfinished work elsewhere', () => {
  const input = fixture(check(0, { status: 'open', correct: null }))
  input.subjects[0].topics.push('Forces', 'Cells', 'Waves', 'Electricity', 'Internal energy')
  input.commitments = [
    {
      id: 'other-task',
      title: 'Cells worksheet',
      subjectId: 'science',
      date: '2026-03-30',
      minutes: 5,
      done: false,
      version: 1,
    },
  ]
  const focused = plan({ ...input, subjectId: 'science', topic: '  internal   ENERGY ' })
  assert.deepEqual(
    focused.objectives.map((o) => o.topic),
    ['Internal energy'],
  )
  assert.ok(focused.suggestions.length)
  for (const s of focused.suggestions) {
    assert.equal(s.topic, 'Internal energy')
    assert.equal(s.workId, undefined)
    assert.doesNotMatch(s.prompt, /Cells|Moments|private-canary/)
  }
  assert.equal(plan({ ...input, topic: 'Not in this course' }).suggestions.length, 0)
})

test('a recent explanation or a hint prevents an immediate answer being labelled delayed recall', () => {
  for (const extra of [
    check(0.01, { kind: 'lesson', correct: null }),
    check(0.01, { correct: true, help: 'assisted' }),
  ]) {
    const result = plan(fixture(check(3, { correct: true }), extra, check(0, { correct: true })))
    assert.equal(result.objectives[0].stage, 'independent')
  }
  const startedEarlier = check(0, {
    prompt: 'A different setting',
    createdAt: now - 3 * day,
    purpose: 'transfer',
    correct: true,
  })
  const current = plan(fixture(check(4, { correct: true }), check(2, { correct: true }), startedEarlier))
  assert.equal(current.objectives[0].stage, 'remembered')
})

test('a request changes what the tutor does next without writing a mark, minutes or a review date', () => {
  const correct = check(0, { correct: true })
  const before = plan(fixture(correct))
  const methods = {
    start: 'worked-example',
    pace: 'small-steps',
    why: 'concrete-link',
    choose: 'contrast',
    remember: 'retrieval',
    clearer: 'probe',
    stretch: 'transfer',
  } as const
  for (const signal of Object.keys(methods) as Array<keyof typeof methods>) {
    const item = { ...correct, reflection: { signal, via: 'learner' as const, at: now } }
    const input = fixture(item)
    const result = plan(input)
    const first = result.suggestions[0]
    assert.equal(first.teaching?.method, methods[signal])
    assert.ok(first.prompt.includes(first.teaching.first))
    assert.ok(first.teaching.ifReady && first.teaching.ifStuck && first.teaching.later)
    assert.doesNotMatch(first.prompt, /private-canary|reflection|learner_signal/)
    assert.deepEqual(result.objectives, before.objectives)
    assert.deepEqual(result.reviews, before.reviews)
    assert.equal(result.suggestions.length, 1)
    assert.equal(input.work[0].minutes, 5)
  }
})

test('feedback belongs to the last event in one course topic and gives way to fresh work, including in a second chat', () => {
  const lesson = check(2, {
    kind: 'lesson',
    teachingMethod: 'worked-example',
    marker: 'pending',
    keyOrigin: 'none',
    correct: null,
    reflection: { signal: 'choose', via: 'assistant', at: now - day },
  })
  const input = fixture(lesson, check(1, { kind: 'note' }))
  input.subjects.push({ ...subject('econ'), topics: ['Moments'] })
  input.subjects[0].topics.push('Mass')
  const method = (subjectId = 'science', topic = 'Moments') =>
    top({ ...input, subjectId, topic }).teaching?.method
  assert.equal(method(), 'contrast')
  assert.equal(method('science', 'Mass'), 'probe')
  assert.equal(method('econ'), 'probe')
  input.profile.preferences.inferModes = false
  assert.equal(method(), 'contrast', 'explicit requests survive disabling comparisons')
  assert.equal(
    top({ ...input, subjectId: 'science', topic: 'Moments', now: now + 31 * day }).teaching?.method,
    'retrieval',
  )
  input.work.push(check(0, { correct: true }))
  assert.equal(method(), 'self-explanation')
  input.work.push({ ...lesson, version: 2, reflection: { signal: 'start', via: 'learner', at: now } })
  assert.equal(method(), 'self-explanation', 'editing older work does not make it the latest lesson')
})

test('two different misses justify a smaller prerequisite, repeating one question does not', () => {
  const one = check(3)
  const same = check(2, { prompt: one.prompt.toUpperCase() + '   ' })
  assert.equal(top(fixture(one, same)).teaching?.method, 'worked-example')
  assert.equal(top(fixture(one, same, check(1))).teaching?.method, 'prerequisite')
  assert.equal(top(fixture(check(25), same)).teaching?.method, 'worked-example')
  assert.equal(top(fixture(one, check(2, { correct: true }), check(1))).teaching?.method, 'worked-example')
  assert.equal(top(fixture(one, check(2, { correct: true, help: 'assisted' }))).teaching?.method, 'probe')
  assert.equal(top(fixture(one, check(2, { marker: 'model', keyOrigin: 'none' }))).teaching?.method, 'probe')
})

test('a later miss can change the example. Only repeated delayed evidence supports a teaching method comparison', () => {
  const input = fixture()
  for (let i = 0; i < 6; i++) {
    const offset = (5 - i) * 4 + 3
    input.work.push(
      check(offset, {
        kind: 'lesson',
        mode: 'explain',
        teachingMethod: i < 3 ? 'small-steps' : 'worked-example',
        correct: null,
      }),
      check(offset - 2, { correct: i < 3 }),
    )
  }
  // Interleave a fresh successful check to separate the last two misses.
  input.work.push(check(4, { correct: true }))
  const first = () => top(input).teaching!
  assert.equal(first().method, 'small-steps')
  assert.match(first().observation!, /3\/3.*0\/3.*difficulty/)
  input.work[1].help = 'assisted'
  assert.equal(first().observation, undefined)
  assert.equal(first().method, 'contrast')
  input.work[1].help = 'independent'
  input.work[2].teachingMethod = undefined
  assert.equal(first().observation, undefined, 'never substitute format labels for lesson methods')
  input.work[2].teachingMethod = 'small-steps'
  input.profile.preferences.inferModes = false
  assert.equal(first().observation, undefined)
  assert.equal(first().method, 'worked-example')
  input.profile.preferences.inferModes = true
  input.profile.preferences.preferredMode = 'visual'
  assert.equal(first().observation, undefined)
  assert.equal(top(input).mode, 'visual')
  input.profile.preferences.preferredMode = undefined
  input.profile.preferences.avoidModes = ['explain']
  assert.equal(first().observation, undefined)
  assert.equal(first().method, 'contrast')
  input.profile.preferences.avoidModes = []
  input.now += 100 * day
  assert.equal(first().observation, undefined)
})

test('drafts, unlinked homework and an open paper never get a new lesson over the top', () => {
  const input = fixture(
    check(2, { reflection: { signal: 'stretch', via: 'learner', at: now } }),
    check(0, { status: 'open' }),
  )
  assert.equal(top(input).kind, 'resume')
  assert.equal(top(input).teaching, undefined)
  input.work[1].kind = 'paper'
  input.work[1].paperDeadline = now + day
  assert.equal(top(input).teaching, undefined)
  assert.doesNotMatch(top(input).prompt, /choose a method|predict|learner/)
  input.work.pop()
  input.commitments.push({
    id: 'task',
    title: 'Essay',
    subjectId: 'science',
    date: '2026-03-30',
    done: false,
    minutes: 10,
    version: 1,
  })
  assert.ok(top(input).needsTaskTopic)
  assert.equal(top(input).teaching, undefined)
  input.commitments[0].topic = 'Moments'
  assert.equal(top(input).teaching?.method, 'transfer')
  assert.match(top(input).prompt, /Essay/)
})

test('a single delayed observation can be reported without declaring a learning style or making a comparison', () => {
  const lesson = check(3, { kind: 'lesson', teachingMethod: 'contrast', correct: null })
  const attempt = check(1, { correct: true })
  const input = fixture(lesson, attempt)
  const observation = () => plan(input).insights.find((s) => s.title.includes('Compare two cases'))
  assert.match(observation()!.detail, /2 days later.*solved.*One check/)
  assert.equal(top(input).teaching?.observation, undefined)
  attempt.correct = false
  assert.match(observation()!.detail, /missed/)
  attempt.help = 'assisted'
  assert.equal(observation(), undefined)
  attempt.help = 'independent'
  input.profile.preferences.inferModes = false
  assert.equal(observation(), undefined)
})

test('a lesson without a trusted answer bank gets one delayed opportunity without awarding mastery', () => {
  const lesson = check(2, {
    kind: 'lesson',
    teachingMethod: 'contrast',
    correct: null,
    marker: 'pending',
    keyOrigin: 'none',
  })
  const rehearsal = check(2 - 1 / 48, { marker: 'model', keyOrigin: 'none', correct: true, help: 'assisted' })
  const input = fixture(lesson, rehearsal)
  const dueAt = rehearsal.updatedAt + day
  assert.notEqual(top({ ...input, now: dueAt - 1 }).kind, 'review')
  assert.equal(top({ ...input, now: dueAt }).teaching?.method, 'retrieval')
  assert.equal(top(input).workId, rehearsal.id)
  assert.equal(top(input).stage, 'practise')
  input.work.push(check(0, { relatedId: rehearsal.id, marker: 'model', keyOrigin: 'none', correct: true }))
  assert.equal(top(input).stage, 'practise')
  assert.deepEqual(plan(input).reviews, [])
  assert.equal(top(input).teaching?.observation, undefined)
  assert.deepEqual(plan(fixture({ ...lesson, teachingMethod: undefined })).reviews, [])
})

test('an exact worked example cannot earn independent recall or credit a method', () => {
  const lesson = check(3, {
    kind: 'lesson',
    teachingMethod: 'contrast',
    correct: null,
    prompt: 'Find 15% of £200.',
  })
  const repeated = check(1, { prompt: ' find   15% of £200. ', correct: true })
  const current = plan(fixture(lesson, repeated))
  assert.equal(current.objectives[0].stage, 'practise')
  assert.deepEqual(current.reviews, [])
  assert.deepEqual(current.insights, [])
  assert.match(current.suggestions[0].reason, /exact question/)
})

test('three out of five vs two out of five meets the twenty point comparison threshold', () => {
  const input = fixture()
  for (let i = 0; i < 10; i++) {
    const d = i * 3 + 2
    input.work.push(
      check(d, { kind: 'lesson', mode: i < 5 ? 'explain' : 'visual', correct: null }),
      check(d - 1, { correct: i < 3 || (i >= 5 && i < 7) }),
    )
  }
  assert.match(plan(input).insights[0].detail, /3\/5.*2\/5/)
  input.work[1].correct = false
  assert.deepEqual(plan(input).insights, [])
})
