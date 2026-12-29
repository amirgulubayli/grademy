import test from 'node:test'
import assert from 'node:assert/strict'
import { localStudy, op } from './study-driver'
import type { Recommendation } from '../src/domain/types'
import { connectionProof, type ConnectionsData } from '../src/web/ConnectionStatus'

test('A new tutor next day can revisit a Spanish attempt without claiming another chat’s save', async (t) => {
  const { learner, advance } = localStudy(t)
  const student = await learner()
  const tutor = await student.connect('First chat')
  const { id: subjectId } = await tutor<{ id: string }>('save_course', {
    operationId: op(),
    name: 'Spanish',
    topics: ['Ordering drinks'],
    approach: 'language',
    goal: 'Order at a café in Madrid.',
  })
  const scope = { subjectId, topic: 'Ordering drinks' }
  const { id } = await tutor<{ id: string }>('issue_activity', {
    ...scope,
    operationId: op(),
    mode: 'practice',
    languageFocus: 'interaction',
    title: 'Two drinks',
    prompt: 'Order two coffees.',
  })
  await tutor('request_hint', { id, operationId: op(), version: 1, draft: 'Dos café' })
  await tutor('submit_attempt', {
    id,
    operationId: op(),
    version: 2,
    answer: 'Dos cafés, por favor.',
    help: 'independent',
  })
  const saved = await student.web()
  assert.equal(saved.work[0].help, 'assisted')
  advance(86400000)
  await student.api('auth/rotate', {}, 403)
  const backup = await student.api<{ work: unknown[] }>('export')
  assert.equal(backup.work.length, 1)
  await student.signInAgain()
  const reader = await student.connect('Next day', false)
  const context = await reader<{ canSave: boolean; next: Recommendation }>('get_study_context', scope)
  assert.equal(context.canSave, false)
  assert.equal(context.next.workId, id)
  assert.equal(context.next.topic, scope.topic)
  assert.ok(context.next.reason)
  assert.equal((await student.web()).sync?.revision, saved.sync?.revision)
  const links = await student.api<ConnectionsData>('connections')
  const original = links.keys.find((k) => k.label === 'First chat')!
  const other = links.keys.find((k) => k.label === 'Next day')!
  assert.ok(original.savedAt)
  assert.ok(other.readAt)
  assert.ok(!other.savedAt)
  assert.equal(connectionProof(links, 'Next day', false, false)?.activity, 'Connected')
  await student.api('connections/revoke', { type: 'key', id: other.id })
  await assert.rejects(reader('get_study_context', scope), /401|unauthori|invalid token/i)
  assert.equal((await student.web()).work[0].help, 'assisted')
})
