import { readFileSync } from 'node:fs'
import { z } from 'zod'

export const conditions = ['ordinary', 'instructions', 'connected']
export const families = ['numeric', 'written']
export const stages = ['lesson', 'recall', 'transfer']
export const budget = 300
const text = z.string().trim().min(8).max(800)
const id = z.string().regex(/^(numeric|written)-[abc]$/)
const question = z.strictObject({ source: text, question: text })
const exercise = question.extend({ id, family: z.enum(families) })
const later = z.strictObject({ id, recall: question, transfer: question })
const key = z.strictObject({ criterion: text, expected: z.number().optional() })
const rating = z.strictObject({ id, lesson: key, recall: key, transfer: key })
const recipe = z.strictObject({
  subject: z.string().trim().min(2).max(120),
  provenance: text,
  source: text,
  goal: text,
  prerequisite: text,
  prompt: text,
  alternative: text,
  reviewer: z.strictObject({
    marker: z.literal('provisional'),
    criterion: text,
    commonError: text,
    correction: text,
    contrast: text,
    example: text,
    nearMiss: text,
    transfer: text,
    transferCriterion: text,
  }),
})
const clean = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const assert = (ok, reason) => {
  if (!ok) throw new Error(reason)
}
export const sample = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'))

// Reviewer fields are intentionally omitted even when called with a complete
// authoring fixture. This function never judges open responses automatically.
export function validateRecipe(input) {
  const { reviewer, ...teaching } = recipe.parse(input)
  const disclosed = clean(Object.values(teaching).join(' '))
  for (const s of [reviewer.example, reviewer.correction, reviewer.transfer]) {
    assert(
      !disclosed.includes(clean(s)),
      'Keep worked answers and the transfer case out of the first prompt.',
    )
  }
  assert(clean(reviewer.example) !== clean(reviewer.nearMiss), 'Supply contrasting responses.')
  return { teaching, judgement: 'provisional', independentCredit: false }
}

export function validateMaterials(cards, withheld, keys) {
  const prompts = z.array(exercise).length(6).parse(cards)
  const laterCards = z.array(later).length(6).parse(withheld)
  const rubrics = z.array(rating).length(6).parse(keys)
  const used = new Set()
  for (const family of families)
    for (const letter of ['a', 'b', 'c']) {
      const id = family + '-' + letter
      const lesson = prompts.find((c) => c.id === id)
      const next = laterCards.find((c) => c.id === id)
      const review = rubrics.find((c) => c.id === id)
      assert(
        lesson?.family === family && next && review,
        'Each matched item needs a lesson, two fresh checks and reviewer keys.',
      )
      for (const stage of stages) {
        const { source, question } = stage === 'lesson' ? lesson : next[stage]
        const { expected, criterion } = review[stage]
        assert(!used.has(clean(source)), 'Use a fresh source for each item.')
        used.add(clean(source))
        assert(!clean(source + question).includes(clean(criterion)), 'A reviewer key appears in the prompt.')
        if (family === 'numeric') {
          const numbers = source.match(/\d+/g)?.map(Number) ?? []
          const [a, b, c, d] = numbers
          assert(
            numbers.length === 4 && b > 0 && d > 0 && a / b - c / d === expected,
            'Check the signed rate difference against the displayed quantities.',
          )
        } else assert(expected === undefined, 'Written reasoning needs a human review.')
      }
    }
  return { prompts, laterCards }
}

export function loadMaterials() {
  return validateMaterials(sample('cards.json'), sample('reviewer/later.json'), sample('reviewer/keys.json'))
}

export function cardFor(key, stage = 'lesson') {
  const valid = id.parse(key)
  z.enum(stages).parse(stage)
  const card =
    stage === 'lesson'
      ? z
          .array(exercise)
          .parse(sample('cards.json'))
          .find((c) => c.id === valid)
      : z
          .array(later)
          .parse(sample('reviewer/later.json'))
          .find((c) => c.id === valid)?.[stage]
  assert(card, 'Unknown card.')
  return {
    source: card.source,
    question: card.question,
    alternative: 'Type or dictate an explanation. A labelled diagram with a short explanation also works.',
  }
}

// Two opposite rotations assign case and condition independently. A mirrored
// run starts with the other family. All 12 schedules are reusable designs.
export function rotation(index) {
  z.int().min(0).max(11).parse(index)
  const offset = index % 3
  const direction = index % 6 < 3 ? 1 : -1
  const order = index < 6 ? families : families.slice().reverse()
  return order.flatMap((family, group) =>
    [0, 1, 2].map((position) => {
      const step = direction * (group === 0 ? 1 : -1) * position
      const condition = conditions[(3 + offset + step) % 3]
      const card = family + '-' + 'abc'[(3 + offset - step) % 3]
      return { family, position, condition, card, budgetSeconds: budget }
    }),
  )
}

export const schedules = () => Array.from({ length: 12 }, (_, i) => rotation(i))
