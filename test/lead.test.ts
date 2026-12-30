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
