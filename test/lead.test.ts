import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'

test('the tutor starts one task by default, preserves explicit choices and adapts to actual work', async (t) => {
  const { learner } = localStudy(t)
  const student = await learner()
  const call = await student.connect('Tutor')
  const { id: subjectId } = await call('save_course', {
    name: 'Language',
    topics: ['Requesting directions'],
    operationId: op(),
  })
  const focus = { subjectId, topic: 'Requesting directions' }
  type Read = { opening: { action: string; instruction: string; options?: unknown[] }; tutorLead: string }
  const r = await call<Read>('get_study_context', focus)
  assert.equal(r.opening.action, 'begin')
  assert.equal(r.opening.options, undefined)
  assert.match(r.tutorLead, /concrete question/)
  assert.equal(
    (await call<Read>('get_study_context', { ...focus, start: 'choose' })).opening.action,
    'choose',
  )
  const fromFile = await call<Read>('get_study_context', { ...focus, start: 'material' })
  assert.equal(fromFile.opening.action, 'begin')
  assert.match(fromFile.opening.instruction, /cite its location/)
  const lesson = await call<{ lessonLoop: Record<string, string>; first: string }>('get_lesson_plan', {
    objective: 'Ask for directions in Spanish',
    approach: 'language',
    minutes: 5,
  })
  assert.match(lesson.first, /learner speaks first/i)
  assert.match(lesson.lessonLoop.stuck, /prerequisite/)
  assert.match(lesson.lessonLoop.return, /receipt/)
  assert.match(lesson.lessonLoop.attempt, /independent check/)
})

test('MCP leads with synced Moodle tasks, isolates accounts and drops the snapshot immediately on disconnect', async (t) => {
  const { learner, db, now } = localStudy(t)
  const student = await learner(),
    other = await learner()
  const read = await student.connect('Tutor'),
    second = await other.connect('Different tutor')
  const snapshot = {
    changes: ['New assignment'],
    courses: [
      {
        name: 'Methods',
        sections: ['Series'],
        resources: [],
        assignments: [
          { name: 'Fourier practice', dueAt: now() + 86400000, status: 'draft', grade: null, feedback: null },
        ],
      },
    ],
  }
  await db
    .prepare(
      'INSERT INTO moodle_connections(owner,id,host,secret,snapshot,checked,next_check) VALUES(?,?,?,?,?,?,?)',
    )
    .bind(
      student.account,
      op(),
      'moodle.test',
      'secret-placeholder',
      JSON.stringify(snapshot),
      now(),
      now() + 3600000,
    )
    .run()
  const data = await read('get_study_context', {})
  assert.match(JSON.stringify(data.opening), /upcoming Moodle/)
  assert.match(String(data.tutorLead), /Moodle changes/)
  assert.match(JSON.stringify(data.moodle), /Fourier practice/)
  assert.doesNotMatch(JSON.stringify(data), /secret-placeholder/)
  assert.equal((await second('get_study_context', {})).moodle, undefined)
  await db.prepare('DELETE FROM moodle_connections WHERE owner=?').bind(student.account).run()
  assert.equal((await read('get_study_context', {})).moodle, undefined)
})

test('interactive questions are available without logging or course setup, including on read-only connections', async (t) => {
  const { learner } = localStudy(t)
  const student = await learner()
  const chat = await student.connect('Read only', false)
  const context = await chat('get_study_context', {})
  assert.match(String(context.lessonDirection), /present_question/)
  const lesson = await chat('get_lesson_plan', { objective: 'Fourier series', task: 'distinguish' })
  assert.match(String(lesson.lessonDirection), /present_question/)
  for (const q of [
    {
      topic: 'Methods 3',
      prompt: 'Classify each function.',
      items: ['x²', 'sin x'],
      choices: ['Even', 'Odd', 'Neither'],
    },
    { topic: 'Spanish', prompt: 'Choose a greeting.', choices: ['Hola', 'Adiós'] },
    { topic: 'History', prompt: 'What is the author assuming?' },
  ]) {
    const result = await chat('present_question', q)
    assert.deepEqual(result.question, q)
  }
  assert.equal((await student.web()).work.length, 0)
})
