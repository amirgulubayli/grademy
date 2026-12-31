import assert from 'node:assert/strict'
import test from 'node:test'
import { questionSchema, validQuestion } from '../src/domain/question'

const valid = (fields: Record<string, unknown>) => {
  const result = questionSchema.safeParse({ topic: 'French', prompt: 'Build a sentence.', ...fields })
  return result.success && validQuestion(result.data)
}
test('Private questions allow a single answer mode with optional graded cues', () => {
  const order = ['le livre', 'Je', 'lis']
  assert.ok(
    valid({
      order,
      skill: 'Word order',
      reasoning: 'Why here?',
      hints: ['Find the subject', 'Choose a verb'],
    }),
  )
  assert.ok(valid({ choices: ['Je', 'Tu'], hint: 'Which pronoun?' }))
  assert.ok(valid({}))
  assert.ok(!valid({ order, choices: ['Je', 'Tu'] }))
  assert.ok(!valid({ order, items: ['Je', 'Tu'] }))
  assert.ok(!valid({ order, solution: 'Je lis le livre' }))
  assert.ok(!valid({ order, subjectId: 'untrusted' }))
})
test('Sequence and hint controls reject impossible or ambiguous interactions', () => {
  for (const order of [['One'], ['A', ' A '], Array.from({ length: 9 }, (_, i) => String(i))])
    assert.ok(!valid({ order }))
  assert.ok(!valid({ hints: ['One'], hint: 'Another' }))
  assert.ok(!valid({ hints: ['One', 'One'] }))
  assert.ok(!valid({ hints: ['One', 'Two', 'Three', 'Four'] }))
  assert.ok(valid({ order: Array.from({ length: 8 }, (_, i) => String(i)), hints: ['One', 'Two', 'Three'] }))
})
