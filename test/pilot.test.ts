import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { handle } from '../src/server/app'
import { openLocalDatabase } from '../src/server/local-db'
import { aggregate } from '../src/domain/stats'
import type { Workspace } from '../src/domain/types'

const local = (file: string) => import(new URL('../evals/pilot/' + file, import.meta.url).href)
const { cardFor, loadMaterials, sample, schedules, validateMaterials, validateRecipe } =
  await local('materials.mjs')
const { reportPilot } = await local('report.mjs')
const { syntheticPilot } = await local('synthetic.mjs')
const runner = fileURLToPath(new URL('../scripts/evaluate-pilot.mjs', import.meta.url))
const run = (args: string[], input?: unknown) =>
  spawnSync(process.execPath, [runner, ...args], {
    encoding: 'utf8',
    input: input ? JSON.stringify(input) : undefined,
  })
const original = sample('recipe.json')

test('G16.3 · A public recipe needs provenance, an accessible alternative and a separate provisional key', () => {
  const result = validateRecipe(original)
  assert.equal(result.independentCredit, false)
  assert.equal(result.judgement, 'provisional')
  for (const key of ['source', 'provenance', 'goal', 'alternative', 'prerequisite'])
    assert.throws(() => validateRecipe({ ...original, [key]: '' }))
  for (const key of ['commonError', 'correction', 'criterion', 'contrast', 'transfer', 'transferCriterion'])
    assert.throws(() => validateRecipe({ ...original, reviewer: { ...original.reviewer, [key]: '' } }))
  assert.throws(() => validateRecipe({ ...original, reviewer: { ...original.reviewer, marker: 'approved' } }))
  assert.throws(() => validateRecipe({ ...original, prompt: original.reviewer.correction }))
  assert.throws(() => validateRecipe({ ...original, answer: original.reviewer.example }))
  const command = run(['--recipe'])
  assert.equal(command.status, 0, command.stderr)
  assert.deepEqual(JSON.parse(command.stdout), result)
  for (const value of [original.reviewer.correction, original.reviewer.transfer, original.reviewer.example])
    assert.ok(!command.stdout.includes(value))
})

test('G16.3 · The actual study API keeps an unfamiliar practical response ungraded and a new transfer item separate', async () => {
  const db = openLocalDatabase(':memory:')
  const origin = 'https://fixtures.test'
  let cookie = ''
  async function api<T = Record<string, unknown>>(path: string, body?: unknown) {
    const req = new Request(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Grademy': '1' },
    })
    const response = await handle(req, {
      db,
      origin,
      ip: 'fixture',
      options: { catalogue: false, adaptive: true },
      staticFile: async () => new Response(''),
    })
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie')!.split(';')[0]
    const result = (await response.json()) as T
    assert.equal(response.status, 200, path + ' ' + String((result as { error?: string }).error ?? ''))
    return result
  }
  const write = (action: string, fields: Record<string, unknown>) =>
    api('study/' + action, { operationId: crypto.randomUUID(), ...fields })
  const { teaching } = validateRecipe(original)
  await api('auth/create', { name: 'Fictional adult', timezone: 'UTC', adult: true })
  const subject = await write('save_course', {
    name: teaching.subject,
    topics: [teaching.goal],
    source: teaching.provenance,
  })
  const scope = { subjectId: subject.id, topic: teaching.goal }
  assert.deepEqual(await api('practice-option', { ...scope, operationId: crypto.randomUUID() }), {
    available: false,
  })
  const q = await write('issue_activity', {
    ...scope,
    mode: 'practice',
    task: 'create',
    title: 'Crossing',
    source: teaching.source,
    prompt: teaching.prompt + ' ' + teaching.alternative,
  })
  const start = await api<Workspace>('workspace')
  assert.ok(!JSON.stringify(start).includes(original.reviewer.example))
  assert.ok(!JSON.stringify(start).includes(original.reviewer.transfer))
  await write('submit_attempt', {
    id: q.id,
    version: q.version,
    answer: original.reviewer.example,
    help: 'independent',
  })
  await write('issue_activity', {
    ...scope,
    mode: 'practice',
    task: 'transfer',
    title: 'Bridge',
    prompt: original.reviewer.transfer,
    relatedId: q.id,
  })
  const end = await api<Workspace>('workspace')
  assert.equal(end.work.length, 2)
  assert.equal(end.work.find((w) => w.id === q.id)?.correct, null)
  assert.equal(end.work.find((w) => w.relatedId === q.id)?.status, 'open')
  assert.equal(aggregate(end.work).independent, 0)
})

test('G17.3 · Numeric and written cards rotate across every condition, task and position in both orders', () => {
  const order = schedules()
  assert.equal(order.length, 12)
  const pairs = new Map<string, number>()
  type Row = { condition: string; position: number; family: string; card: string; budgetSeconds: number }
  for (const rows of order as Row[][]) {
    assert.equal(rows.length, 6)
    assert.equal(new Set(rows.map((r) => r.card)).size, 6)
    for (const family of ['numeric', 'written']) {
      const group = rows.filter((r) => r.family === family)
      assert.equal(new Set(group.map((r) => r.condition)).size, 3)
      for (const r of group) {
        assert.equal(r.budgetSeconds, 300)
        for (const key of [
          r.card + '/' + r.condition,
          r.card + '/' + r.position,
          family + '/' + r.condition + '/' + r.position,
        ])
          pairs.set(key, (pairs.get(key) ?? 0) + 1)
      }
    }
  }
  assert.equal(pairs.size, 54)
  for (const n of pairs.values()) assert.equal(n, 4)
  assert.equal(order.filter((rows: Row[]) => rows[0].family === 'written').length, 6)
})

test('G17.3 · All displayed numeric quantities reproduce separate keys. Learner cards exclude later sources and reviewer fields.', () => {
  const { prompts, laterCards } = loadMaterials()
  assert.equal(prompts.length, 6)
  for (const prompt of prompts) {
    for (const stage of ['lesson', 'recall', 'transfer']) {
      const item = cardFor(prompt.id, stage)
      assert.deepEqual(Object.keys(item).sort(), ['alternative', 'question', 'source'])
    }
    const first = JSON.stringify(cardFor(prompt.id))
    const next = laterCards.find((c: { id: string }) => c.id === prompt.id)
    assert.ok(!first.includes(next.transfer.source) && !first.includes(next.recall.source))
  }
  const keys = sample('reviewer/keys.json')
  keys[0].transfer.expected += 1
  assert.throws(() => validateMaterials(prompts, laterCards, keys), /rate difference/)
  assert.throws(() => cardFor('numeric-a', 'reviewer'))
})

test('G17.4 · Each follow-up has an auditable denominator. Withdrawal removes results, absence is unknown, zero observations abstain.', () => {
  const trial = syntheticPilot()
  const report = reportPilot(trial)
  assert.equal(report.fullyCounterbalanced, true)
  assert.equal(report.invitations.invited, 16)
  assert.equal(report.invitations.retained, 12)
  assert.equal(report.invitations.withdrawn, 1)
  assert.equal(report.totals.sessions, 72)
  for (const group of [
    report.totals,
    report.byCondition.ordinary,
    report.byCondition.instructions,
    report.byCondition.connected,
  ]) {
    assert.equal(group.sessions, group.completed + group.interrupted + group.skipped)
    assert.equal(group.sessions, group.instruction.observed + group.instruction.missing)
    assert.equal(group.checkpoints.tested, group.checkpoints.resumed + group.checkpoints.lost)
    assert.ok(group.placement.tooEasy > 0 && group.placement.tooHard > 0)
    for (const f of [group.recall, group.transfer]) {
      assert.equal(f.eligible + f.notDue, group.sessions)
      assert.equal(f.invited + f.notInvited, f.eligible)
      assert.equal(f.returned + f.noReturn + f.optedOut, f.invited)
      assert.equal(f.attempted + f.skipped, f.returned)
      assert.equal(f.assisted + f.repeated + f.outsideWindow + f.independent, f.attempted)
      assert.equal(f.successful + f.unsuccessful + f.unresolved, f.independent)
      assert.equal(f.successful + f.unsuccessful + f.missing, f.eligible)
      assert.ok(f.disagreements > 0)
    }
  }
  const none = reportPilot({ ...trial, invitations: [{ status: 'withdrawn' }] })
  assert.equal(none.totals.instruction.medianSeconds, null)
  assert.equal(none.totals.recall.observedSuccessFraction, null)
  assert.equal(none.totals.transfer.eligibleSuccessBounds, null)
  assert.equal(none.fullyCounterbalanced, false)
  for (const extra of [{ email: 'synthetic' }, { sessions: trial.invitations[4].sessions }])
    assert.throws(() => reportPilot({ ...trial, invitations: [{ status: 'withdrawn', ...extra }] }))
  assert.throws(() => reportPilot({ ...trial, synthetic: false }))
  const invalid = run(['--stdin'], { ...trial, extra: 'do not echo this material' })
  assert.notEqual(invalid.status, 0)
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /do not echo this material/)
})

test('G17.4 · Exact time boundaries, prior help, both reviewers and unresolved cases control independent evidence', () => {
  const trial = syntheticPilot()
  const attempt = { status: 'attempted', reviews: ['pass', 'pass'], fresh: true, first: true, help: 'none' }
  const sessions = Array.from({ length: 6 }, (_, i) => ({
    status: 'completed',
    firstUsefulSeconds: i === 0 ? null : i * 10,
    hints: 1,
    placement: 'fit',
    checkpoint: 'untested',
    recall: {
      ...attempt,
      hours: [23.99, 24, 48, 48.01, 31, 27][i],
      help: i === 4 ? 'hint' : 'none',
      first: i !== 5,
    },
    transfer: {
      ...attempt,
      hours: [167.99, 168, 169, 170, 171, 200][i],
      reviews: [
        ['pass', 'pass'],
        ['fail', 'pass'],
        ['pass', 'abstain'],
        ['abstain', 'abstain'],
        ['fail', 'fail'],
        ['pass', 'pass'],
      ][i],
      ...(i === 1 ? { resolution: 'pass' } : {}),
    },
  }))
  const out = reportPilot({ ...trial, invitations: [{ status: 'consented', rotation: 0, sessions }] }).totals
  assert.equal(out.instruction.medianSeconds, 30)
  assert.equal(out.instruction.missing, 1)
  assert.equal(out.recall.successful, 2)
  assert.equal(out.recall.unsuccessful, 0)
  assert.equal(out.recall.outsideWindow, 2)
  assert.equal(out.recall.assisted, 1)
  assert.equal(out.recall.repeated, 1)
  assert.equal(out.transfer.successful, 2)
  assert.equal(out.transfer.unsuccessful, 1)
  assert.equal(out.transfer.disagreements, 2)
  assert.equal(out.transfer.adjudicated, 1)
  assert.equal(out.transfer.unresolved, 2)
  assert.deepEqual(out.transfer.eligibleSuccessBounds, [2 / 6, 5 / 6])
  assert.equal(out.transfer.observedSuccessFraction, 2 / 3)
})
