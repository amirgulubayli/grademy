import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
type Read = {
  revision: number
  opening: { action: string }
  recovery: {
    action: string
    moduleCount: number
    week: { configured: boolean }
    subjectsWithDate: number
    permission: string
    overdue: unknown[]
  }
  subjects: { id: string }[]
}
test('a recovery request starts with an empty record, then uses the approved programme and live workload from a second client', async (t) => {
  const { learner } = localStudy(t)
  const a = await learner(),
    first = await a.connect('First'),
    second = await a.connect('Second'),
    viewer = await a.connect('Viewer', false)
  const read = () => second<Read>('get_study_context', { planning: true })
  const empty = await read()
  assert.equal(empty.opening.action, 'review-modules')
  assert.equal(empty.recovery.moduleCount, 0)
  const proposal = {
    profile: {
      institution: 'Fictional College',
      degree: 'Applied mathematics',
      year: 'Two',
      examWindow: 'April',
    },
    modules: Array.from({ length: 9 }, (_, i) => ({
      name: 'Methods ' + (i + 1),
      prerequisites: i ? ['Methods ' + i] : [],
      objectives: [{ label: 'Problem solving' }],
    })),
  }
  const { preview } = await first('preview_onboarding', { proposal })
  assert.equal((await read()).recovery.moduleCount, 0)
  await first('apply_onboarding', { proposal, preview, operationId: op(), confirm: true })
  const saved = await read()
  assert.equal(saved.recovery.moduleCount, 9)
  assert.equal(saved.recovery.subjectsWithDate, 0)
  assert.equal(saved.recovery.week.configured, false)
  assert.equal(saved.opening.action, 'confirm-availability')
  assert.match((await viewer<Read>('get_study_context', { planning: true })).recovery.permission, /Read only/)
  await first('save_commitment', {
    operationId: op(),
    subjectId: saved.subjects[0].id,
    title: 'Worksheet',
    date: '2025-01-01',
    minutes: 30,
  })
  const updated = await read()
  assert.ok(updated.revision > saved.revision)
  assert.equal(updated.opening.action, 'check-homework')
  assert.equal(updated.recovery.overdue.length, 1)
  assert.equal(
    (await second<Read>('get_study_context', { subjectId: saved.subjects[0].id, planning: true })).recovery,
    undefined,
  )
})
