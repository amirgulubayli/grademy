import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localStudy } from './study-driver'
import { openLocalDatabase } from '../src/server/local-db'
import { change } from '../src/server/actions'
import { ApiError, type Context } from '../src/server/http'
import { getWork, workspace } from '../src/server/records'
import { commitPlacement, readPlacement, signalActivity } from '../src/server/placement'
import {
  competence,
  placementContext,
  placementLesson,
  placementPriority,
  pausedPlacementWork,
} from '../src/domain/placement'
import { eligible } from '../src/domain/evidence'
import { learningState } from '../src/domain/learning'
import type { Work } from '../src/domain/types'

const op = () => crypto.randomUUID()
const now = Date.parse('2027-01-11T12:00:00Z')
const day = 86_400_000
const topic = 'Interpret a comparison'
const mean = {
  operation: 'mean',
  rows: [
    { label: 'Mon', value: 6 },
    { label: 'Tue', value: 8 },
  ],
  unit: 'visits',
}
const origin = 'https://placement.test'
async function create(db = openLocalDatabase(':memory:')): Promise<Context> {
  const id = op()
  await db.prepare('INSERT INTO users(id) VALUES(?)').bind(id).run()
  return {
    db,
    now,
    origin,
    user: {
      id,
      role: 'student',
      name: 'Student',
      version: 1,
      timezone: 'Europe/London',
      preferences: {
        minutes: 12,
        avoidModes: [],
        instructions: '',
        analytics: false,
        host: 'Trial',
        inferModes: true,
      },
    },
  }
}
async function seed() {
  const ctx = await create()
  const course = await change(ctx, 'save_course', {
    operationId: op(),
    name: 'Service research',
    topics: [topic, 'Match the groups', 'Discuss the limits'],
  })
  const subjectId = course.id
  const base = { subjectId, topic, title: 'Choose a measure', mode: 'practice' }
  const start = {
    action: 'start',
    operationId: op(),
    subjectId,
    version: 0,
    subjectVersion: 1,
    confirm: true,
    session: { route: 'check', topic },
  }
  return { ctx, subjectId, base, start }
}
function work(opts: Partial<Work> = {}): Work {
  const id = op()
  return {
    id,
    version: 1,
    subjectId: 'one',
    title: 'Sample',
    topic,
    kind: 'check',
    mode: 'practice',
    host: 'Test',
    createdAt: now,
    updatedAt: now,
    source: '',
    minutes: 0,
    timeKind: 'reported',
    help: 'independent',
    status: 'completed',
    marker: 'key',
    keyOrigin: 'built-in',
    correct: true,
    prompt: 'Example ' + id,
    answer: '8',
    feedback: '',
    ...opts,
  }
}
const status = (n: number) => (e: unknown) => e instanceof ApiError && e.status === n
test('confidence and a disputed item cannot overstate independent evidence', () => {
  const trial = work({ details: { confidence: 'guess' } })
  assert.equal(eligible(trial), false)
  const dis = work({ details: { response: 'disputed' } })
  assert.equal(eligible(dis), false)
  const checked = (history: Work[]) => learningState(history, (t) => Math.floor(t / day))
  assert.equal(checked([trial]).stage, 'practise')
  assert.equal(checked([dis]).stage, 'diagnose')
  assert.equal(
    checked([work(), work({ correct: false, details: { response: 'disputed' } })]).stage,
    'independent',
  )
  assert.equal(checked([work(), work({ correct: false, details: { confidence: 'sure' } })]).stage, 'explain')
  const late = work({ createdAt: now + day, updatedAt: now + day })
  const assisted = work({ help: 'assisted', createdAt: now + 1, updatedAt: now + 1 })
  assert.equal(checked([work(), assisted, late]).stage, 'independent')
  assert.equal(checked([work(), late]).stage, 'remembered')
})
test('count distinct objectives, keep a delayed success inside the independent count and an old edition visible', async () => {
  const { ctx } = await seed()
  const data = await workspace(ctx)
  const subject = {
    ...data.subjects[0],
    id: 'one',
    topics: Array.from({ length: 12 }, (_, i) => 'Skill ' + i),
    outline: undefined,
  }
  const rows = subject.topics.slice(0, 4).map((topic) => work({ topic }))
  const late = rows
    .slice(0, 2)
    .map((w) => work({ topic: w.topic, createdAt: now + day, updatedAt: now + day }))
  const assisted = subject.topics.slice(4, 7).map((topic) => work({ topic, help: 'assisted' }))
  const result = competence({ ...data, now: now + day, work: [...late, ...assisted, ...rows] }, subject)
  assert.equal(result.total, 12)
  assert.equal(result.independent, 4)
  assert.equal(result.recalled, 2)
  assert.equal(result.practising, 3)
  assert.equal(result.unchecked, 5)
  const extended = { ...subject, topics: [...subject.topics, 'A later topic'] }
  const exam = competence(
    { ...data, now: now + day, work: [...late, ...rows, work({ topic: 'A later topic' })] },
    extended,
    [...subject.topics, 'Skill 1', 'Withdrawn topic'],
  )
  assert.deepEqual([exam.total, exam.independent, exam.recalled], [12, 4, 2])
  assert.equal(competence(data, extended, []).total, null)
  assert.equal(competence(data, { ...subject, topics: [] }, [subject.name]).total, null)
  assert.equal(competence(data, { ...subject, topics: [] }).total, null)
  const source = {
    id: 'v2',
    title: 'Brief',
    edition: '2',
    location: 'cover',
    url: '',
    excerpt: '',
    origin: 'material' as const,
    issuer: 'Test',
    observedAt: '2027-01-04',
    revision: 2,
    links: [],
    replaces: 'v1',
  }
  const stale = work({ topic: 'Skill 0', details: { sourceId: 'v1' } })
  const corrected = competence({ ...data, work: [stale] }, { ...subject, materials: [source] })
  assert.equal(corrected.independent, 0)
  assert.equal(corrected.objectives[0].reviewEdition, true)
})
test('class position, reported sample and lesson remain separate and can be corrected', async () => {
  const { ctx, subjectId, start } = await seed()
  const base = {
    subjectId,
    version: 0,
    subjectVersion: 1,
    confirm: true,
    action: 'class',
    operationId: op(),
    position: { label: 'Unit 7', date: '2027-01-11' },
  }
  const saved = await commitPlacement(ctx, base, 'assistant')
  assert.deepEqual(await commitPlacement(ctx, base, 'assistant'), saved)
  await assert.rejects(
    commitPlacement(ctx, { ...base, position: { label: 'Changed' } }, 'assistant'),
    status(409),
  )
  const sample = {
    ...start,
    version: 1,
    session: {
      route: 'work',
      topic,
      prior: 'Teacher comment on unit 6, no conditions recorded',
      step: 'Paragraph two',
    },
  }
  await commitPlacement(ctx, sample, 'dashboard')
  let data = await workspace(ctx)
  assert.equal(data.placements?.[0].position?.label, 'Unit 7')
  assert.equal(data.placements?.[0].session?.step, 'Paragraph two')
  assert.equal(competence(data, data.subjects[0]).independent, 0)
  assert.match(placementPriority(data, subjectId)!.first, /sample|work|example/i)
  const approved = await readPlacement(ctx, { subjectId, topic })
  assert.ok('reportedSample' in approved)
  assert.deepEqual(approved.reportedSample, {
    description: sample.session.prior,
    origin: 'reported',
    verified: false,
  })
  const elsewhere = await readPlacement(ctx, { subjectId, scope: ['Match the groups'] })
  assert.doesNotMatch(JSON.stringify(elsewhere), /Teacher comment|Paragraph two|Unit 7/)
  assert.doesNotMatch(JSON.stringify(await readPlacement(ctx, {})), /Teacher comment/)
  const next = { ...base, operationId: op(), version: 2, position: { label: 'Unit 8' } }
  await commitPlacement(ctx, next, 'dashboard')
  data = await workspace(ctx)
  assert.equal(data.placements?.[0].previous?.[0].label, 'Unit 7')
  assert.equal(data.placements?.[0].session?.topic, topic)
  await assert.rejects(commitPlacement(ctx, { ...base, operationId: op() }, 'assistant'), status(409))
  const other = await create(ctx.db)
  await assert.rejects(commitPlacement(other, { ...base, operationId: op() }, 'dashboard'), status(404))
  assert.deepEqual((await workspace(other)).placements, [])
})
test('a confident miss precedes teaching, while a guess keeps the right answer and requests another example', async () => {
  const { ctx, base, start, subjectId } = await seed()
  await commitPlacement(ctx, start, 'dashboard')
  const ask = () =>
    change(ctx, 'issue_calculation', { ...base, operationId: op(), calculation: mean, placementVersion: 1 })
  const q = await ask()
  const input = {
    id: q.id,
    version: 1,
    operationId: op(),
    answer: '7',
    help: 'independent',
    confidence: 'guess',
  }
  const answer = await change(ctx, 'submit_attempt', input)
  assert.equal(answer.correct, true)
  assert.equal(answer.independent, false)
  let data = await workspace(ctx)
  const guess = placementContext(data, subjectId)
  assert.equal(guess?.move?.kind, 'confirm')
  assert.equal(competence(data, data.subjects[0]).independent, 0)
  await assert.rejects(ask(), status(409))
  assert.equal((await workspace(ctx)).work.length, 1)
  const fresh = {
    ...mean,
    rows: [
      { label: 'A', value: 4 },
      { label: 'B', value: 6 },
    ],
  }
  const second = await change(ctx, 'issue_calculation', {
    ...base,
    operationId: op(),
    calculation: fresh,
    placementVersion: 2,
  })
  const sure = await change(ctx, 'submit_attempt', {
    ...input,
    id: second.id,
    operationId: op(),
    answer: '4',
    confidence: 'sure',
  })
  assert.equal(sure.correct, false)
  assert.doesNotMatch(sure.feedback!, /stored answer|= 5/i)
  data = await workspace(ctx)
  assert.equal(placementContext(data, subjectId)?.move?.kind, 'reason')
  const withdrawn = { id: second.id, version: 2, signal: 'disputed', operationId: op(), confirm: true }
  await signalActivity(ctx, withdrawn, 'dashboard')
  assert.equal(eligible(await getWork(ctx, second.id)), false)
  assert.equal(placementContext(await workspace(ctx), subjectId)?.move?.kind, 'replace')
})
test('skipping, not covered and changing format are ungraded and resumable without marking assistance', async () => {
  for (const signal of ['skip', 'not-covered', 'inaccessible']) {
    const { ctx, base, start, subjectId } = await seed()
    await commitPlacement(ctx, start, 'assistant')
    const item = await change(ctx, 'issue_activity', {
      ...base,
      prompt: 'Which comparison is fair?',
      operationId: op(),
      placementVersion: 1,
    })
    const signalInput = {
      id: item.id,
      version: 1,
      operationId: op(),
      signal,
      confirm: true,
      draft: 'My start',
    }
    const receipt = await signalActivity(ctx, signalInput, 'assistant')
    assert.deepEqual(await signalActivity(ctx, signalInput, 'assistant'), receipt)
    const before = await getWork(ctx, item.id)
    assert.equal(before.status, 'open')
    assert.equal(before.correct, null)
    assert.equal(before.help, 'unknown')
    assert.equal(before.answer, 'My start')
    const data = await workspace(ctx)
    assert.equal(
      placementContext(data, subjectId)?.move?.kind,
      signal === 'skip' ? 'stop' : signal === 'not-covered' ? 'teach' : 'format',
    )
    assert.equal(competence(data, data.subjects[0]).unchecked, 3)
    const other = await create(ctx.db)
    await assert.rejects(
      signalActivity(other, { ...signalInput, operationId: op() }, 'assistant'),
      status(404),
    )
    await signalActivity(
      ctx,
      { ...signalInput, operationId: op(), version: 2, signal: 'resume' },
      'assistant',
    )
    assert.equal(placementPriority(await workspace(ctx), subjectId)?.workId, item.id)
  }
})
test('a paused survey survives a draft, graph, hint, host switch and detour to an earlier topic', async () => {
  const { ctx, start, base, subjectId } = await seed()
  await commitPlacement(
    ctx,
    { ...start, session: { route: 'survey', topic, limit: 5, minutes: 10 } },
    'dashboard',
  )
  const graph = { kind: 'lever', force: 10, distance: 1, angle: 90 }
  const parent = await change(ctx, 'issue_activity', {
    ...base,
    operationId: op(),
    placementVersion: 1,
    visual: graph,
    prompt: 'Explain the shape of the curve',
    hint: 'Compare endpoints',
    criterion: 'State one limitation',
  })
  await change(ctx, 'request_hint', {
    operationId: op(),
    version: 1,
    id: parent.id,
    draft: 'Starts high',
    visual: { ...graph, angle: 45 },
  })
  const child = await change(ctx, 'issue_activity', {
    ...base,
    topic: 'Match the groups',
    prompt: 'How did the groups start?',
    operationId: op(),
    placementVersion: 2,
    parentId: parent.id,
  })
  let data = await workspace(ctx)
  assert.equal(placementPriority(data, subjectId)?.workId, child.id)
  const tweak = {
    action: 'pause',
    subjectId,
    subjectVersion: 1,
    version: 3,
    confirm: true,
    operationId: op(),
  }
  await commitPlacement(ctx, tweak, 'assistant')
  data = await workspace(ctx)
  assert.equal(placementPriority(data, subjectId), undefined)
  assert.equal(
    pausedPlacementWork(
      data,
      data.work.find((w) => w.id === child.id)!,
    ),
    true,
  )
  await commitPlacement(ctx, { ...tweak, version: 4, operationId: op(), action: 'resume' }, 'dashboard')
  await change(ctx, 'submit_attempt', {
    operationId: op(),
    id: child.id,
    version: 1,
    answer: 'Different baselines',
    help: 'independent',
  })
  const after = await workspace(ctx)
  assert.equal(placementPriority(after, subjectId)?.workId, parent.id)
  const back = await getWork(ctx, parent.id)
  assert.equal(back.answer, 'Starts high')
  assert.equal(back.shownHint, 'Compare endpoints')
  assert.deepEqual(back.visual, { ...graph, angle: 45 })
  assert.equal(back.details?.criterion, 'State one limitation')
  assert.equal(after.placements?.[0].session?.itemIds.length, 2)
})
test('new learners can ask directly and a deadline steers a multi-course start without awarding a grade', async () => {
  const ctx = await create()
  const direct = await readPlacement(ctx, { route: 'teach', objective: 'Elasticity' })
  assert.match(String(direct.first), /Explain Elasticity/)
  assert.equal((await workspace(ctx)).subjects.length, 0)
  for (let n = 1; n <= 6; n++) {
    await change(ctx, 'save_course', {
      operationId: op(),
      name: 'Subject ' + n,
      topics: ['Part one'],
      ...(n === 5 ? { deadline: '2027-01-12' } : {}),
    })
  }
  const menu = await readPlacement(ctx, {})
  assert.ok('name' in menu)
  assert.equal(menu.name, 'Subject 5')
  assert.equal(menu.subjects?.length, 6)
  assert.deepEqual(
    menu.subjects?.map((x) => x.independent),
    [0, 0, 0, 0, 0, 0],
  )
  assert.deepEqual((await workspace(ctx)).placements, [])
  const free = await change(ctx, 'save_course', {
    operationId: op(),
    name: 'Garden project',
    goal: 'Identify native plants',
  })
  const trial = await readPlacement(ctx, { subjectId: free.id, route: 'check' })
  assert.ok('coverage' in trial && 'proposed' in trial)
  assert.equal(trial.coverage?.total, null)
  assert.match(String(trial.proposed?.first), /Identify native plants/)
})
test('a written judgement remains provisional, confidence may be withdrawn and small samples cannot invent coverage', async () => {
  const { ctx, subjectId, base, start } = await seed()
  await commitPlacement(ctx, start, 'dashboard')
  const item = await change(ctx, 'issue_activity', {
    operationId: op(),
    placementVersion: 1,
    ...base,
    prompt: 'Does this figure support the claim?',
    criteria: ['Explain the limitation'],
  })
  await change(ctx, 'submit_attempt', {
    operationId: op(),
    id: item.id,
    version: 1,
    answer: 'Only one class took part.',
    help: 'independent',
  })
  await change(
    ctx,
    'propose_assessment',
    {
      operationId: op(),
      id: item.id,
      version: 2,
      evaluation: [
        {
          criterion: 'Explain the limitation',
          result: 'met',
          evidence: 'The writer mentions sample selection.',
        },
      ],
      feedback: 'You named the issue.',
      correct: true,
    },
    { host: 'Trial', client: 'mcp' },
  )
  const result = await readPlacement(ctx, { subjectId, topic })
  assert.ok('evidence' in result)
  assert.equal(result.coverage?.independent, 0)
  assert.equal(result.evidence?.[0]?.criterion, 'Explain the limitation')
  assert.equal(result.evidence?.[0]?.marker, 'model')
  assert.match(result.evidence?.[0]?.evidence ?? '', /provisional/i)
  const reported = await change(ctx, 'issue_calculation', {
    operationId: op(),
    ...base,
    calculation: mean,
    criterion: 'Master the entire project',
  })
  await change(ctx, 'submit_attempt', {
    operationId: op(),
    id: reported.id,
    version: 1,
    answer: '7',
    help: 'independent',
  })
  const report = await readPlacement(ctx, { subjectId, topic })
  assert.ok('evidence' in report)
  assert.equal(report.coverage?.independent, 0)
  assert.ok(
    report.evidence?.some(
      (e) => e.criterion === 'Calculate the arithmetic mean' && e.evidence.includes('independently'),
    ),
  )
  await signalActivity(
    ctx,
    { id: reported.id, version: 2, signal: 'guess', confirm: true, operationId: op() },
    'dashboard',
  )
  assert.equal(eligible(await getWork(ctx, reported.id)), false)
  await assert.rejects(
    signalActivity(
      ctx,
      { id: reported.id, version: 3, signal: 'sure', confirm: true, operationId: op() },
      'assistant',
    ),
    status(409),
  )
})
test('a second authorised MCP client sees the exact draft, narrower views hide unrelated steps and a repeat write is safe', async (t) => {
  const { learner } = localStudy(t)
  const owner = await learner()
  const first = await owner.connect('Prepare')
  const second = await owner.connect('Review')
  const viewer = await owner.connect('Read', false)
  const stranger = await (await learner('Other learner')).connect('Other')
  const subjectId = (
    await first<{ id: string }>('save_course', {
      operationId: op(),
      name: 'Reasoning',
      topics: [topic, 'Sampling'],
    })
  ).id
  const initial = await viewer('get_placement', { subjectId, route: 'survey' })
  assert.equal(initial.version, 0)
  const start = {
    operationId: op(),
    confirm: true,
    version: 0,
    subjectVersion: 1,
    subjectId,
    action: 'start',
    session: {
      route: 'survey',
      topic,
      limit: 4,
      minutes: 15,
      scope: [topic, 'Sampling'],
      step: 'Draft the first sentence',
    },
  }
  await viewer('save_placement', start, true)
  await stranger('get_placement', { subjectId }, true)
  const saved = await first('save_placement', start)
  const replay = await first('save_placement', start)
  assert.deepEqual(replay, saved)
  const before = (await owner.web()).sync?.revision
  const focus = { subjectId, topic, minutes: 5 }
  type PlacementRead = { move: { minutes: number; workId?: string }; session: { minutes: number } }
  const short = await second<PlacementRead>('get_placement', focus)
  assert.equal(short.move.minutes, 5)
  assert.equal(short.session.minutes, 15)
  assert.equal(
    (await first<{ placement: PlacementRead }>('get_study_context', focus)).placement.move.minutes,
    5,
  )
  assert.equal(
    (await first<{ suggestions: { minutes: number }[] }>('get_next_action', focus)).suggestions[0].minutes,
    5,
  )
  assert.equal((await owner.web()).sync?.revision, before)
  const ask = {
    operationId: op(),
    subjectId,
    topic,
    prompt: 'What would make these groups comparable?',
    mode: 'practice',
    title: 'Design',
    hint: 'Look at the groups before the change.',
    placementVersion: 1,
    criterion: 'Identify one possible mismatch',
  }
  const issue = await first<{ id: string; placementVersion: number }>('issue_activity', ask)
  assert.equal(issue.placementVersion, 2)
  await first('save_checkpoint', {
    operationId: op(),
    id: issue.id,
    version: 1,
    draft: 'One group started earlier.',
  })
  const here = await second<{ pending: Work; placement: { move: { workId: string } } }>('get_study_context', {
    subjectId,
    topic,
  })
  assert.equal(here.pending.id, issue.id)
  assert.equal(here.placement.move.workId, issue.id)
  assert.equal(here.pending.answer, 'One group started earlier.')
  assert.doesNotMatch(JSON.stringify(here), /Look at the groups before the change/)
  const tiny = await viewer<PlacementRead>('get_placement', { subjectId, topic, minutes: 2 })
  assert.equal(tiny.move.minutes, 2)
  assert.equal(tiny.move.workId, issue.id)
  const otherTopic = await second('get_placement', { subjectId, topic: 'Sampling' })
  assert.equal(otherTopic.session, undefined)
  assert.equal(otherTopic.move, undefined)
  assert.doesNotMatch(JSON.stringify(otherTopic), /Draft the first sentence|One group started earlier/)
  await second('respond_to_activity', {
    id: issue.id,
    version: 2,
    operationId: op(),
    confirm: true,
    signal: 'not-covered',
  })
  const revised = await first<{ move: { kind: string } }>('get_placement', { subjectId })
  assert.equal(revised.move.kind, 'teach')
  await second('save_placement', {
    subjectId,
    subjectVersion: 1,
    operationId: op(),
    confirm: true,
    action: 'pause',
    version: 2,
    question: 'Where would you find the entry conditions?',
  })
  const reread = await owner.web()
  assert.equal(reread.placements?.[0].session?.question, 'Where would you find the entry conditions?')
  assert.equal(reread.placements?.[0].session?.status, 'paused')
  assert.equal(reread.work.length, 1)
  await owner.api('placement', {
    subjectId,
    subjectVersion: 1,
    operationId: op(),
    confirm: true,
    action: 'resume',
    version: 3,
  })
  assert.equal((await viewer('get_placement', { subjectId })).version, 4)
})
test('an attachment uses one atomic write even when two tutors issue different questions at the same time', async () => {
  const { ctx, subjectId, start, base } = await seed()
  await commitPlacement(ctx, { ...start, session: { ...start.session, limit: 1 } }, 'dashboard')
  const make = (prompt: string) =>
    change(ctx, 'issue_activity', { ...base, prompt, operationId: op(), placementVersion: 1 })
  const result = await Promise.allSettled([make('Question A'), make('Question B')])
  assert.equal(result.filter((r) => r.status === 'fulfilled').length, 1)
  const rejected = result.find((r) => r.status === 'rejected')
  assert.ok(status(409)(rejected?.reason))
  const data = await workspace(ctx)
  assert.equal(data.work.length, 1)
  assert.equal(data.work[0].subjectId, subjectId)
  assert.deepEqual(data.placements?.[0].session?.itemIds, [data.work[0].id])
  const check = placementContext(data, subjectId)
  assert.equal(check?.session?.canAttach, false)
  assert.equal(check?.move?.workId, data.work[0].id)
  await change(ctx, 'submit_attempt', {
    id: data.work[0].id,
    version: 1,
    operationId: op(),
    answer: 'My first step',
  })
  const capped = await workspace(ctx)
  assert.equal(placementContext(capped, subjectId)?.session?.canAttach, false)
  assert.equal(placementPriority(capped, subjectId), undefined)
  const prompt = placementLesson(capped.placements![0].session!)
  assert.match(prompt, /check is complete/)
  assert.doesNotMatch(prompt, /placementVersion/)
})
test('the saved budget caps an active survey and changing the course requires a fresh confirmation', async () => {
  const { ctx, subjectId, start, base } = await seed()
  ctx.user.preferences.minutes = 5
  const proposed = await readPlacement(ctx, { subjectId, route: 'survey' })
  assert.ok('proposed' in proposed)
  assert.equal(proposed.proposed?.minutes, 5)
  await commitPlacement(ctx, { ...start, session: { route: 'survey', topic, minutes: 20 } }, 'dashboard')
  const item = await change(ctx, 'issue_activity', {
    ...base,
    operationId: op(),
    placementVersion: 1,
    prompt: 'Which sample do you trust?',
  })
  const current = await readPlacement(ctx, { subjectId })
  assert.ok('move' in current)
  assert.equal(current.move?.minutes, 5)
  assert.equal(current.session?.minutes, 20)
  assert.equal(current.session?.courseVersion, 1)
  const data = await workspace(ctx)
  const longer = { ...data, work: data.work.map((w) => ({ ...w, minutes: 15 })) }
  const short = placementContext(longer, subjectId)
  assert.equal(short?.move?.kind, 'teach')
  assert.equal(short?.move?.workId, undefined)
  assert.equal(placementContext({ ...longer, minutes: 15 }, subjectId)?.move?.workId, item.id)
  assert.equal(placementContext({ ...longer, resumeId: item.id }, subjectId)?.move?.workId, item.id)
  const other = await change(ctx, 'issue_activity', {
    ...base,
    operationId: op(),
    prompt: 'Choose a source.',
  })
  await change(ctx, 'save_course', { operationId: op(), id: subjectId, version: 1, name: 'New title' })
  const old = await workspace(ctx)
  assert.equal(placementContext(old, subjectId)?.move?.kind, 'stop')
  assert.equal(
    pausedPlacementWork(
      old,
      old.work.find((w) => w.id === item.id)!,
    ),
    true,
  )
  const revision = { subjectId, version: 2, subjectVersion: 2, confirm: true }
  await assert.rejects(
    commitPlacement(
      ctx,
      { ...revision, action: 'attach', operationId: op(), item: { id: other.id, version: 1 } },
      'assistant',
    ),
    status(409),
  )
  await commitPlacement(ctx, { ...revision, action: 'resume', operationId: op() }, 'dashboard')
  assert.equal(placementContext(await workspace(ctx), subjectId)?.move?.workId, item.id)
})
test('a private session, running paper and expired course version all block placement writes', async () => {
  const { ctx, start, subjectId } = await seed()
  ctx.user.preferences.pauseSaves = true
  await assert.rejects(commitPlacement(ctx, start, 'assistant'), status(403))
  ctx.user.preferences.pauseSaves = false
  const paper = op()
  await ctx.db
    .prepare(
      "INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,started,deadline,draft) VALUES(?,?,?,?,'{}',?,?,?,'{}')",
    )
    .bind(paper, ctx.user.id, subjectId, op(), now, now, now + 300000)
    .run()
  await assert.rejects(commitPlacement(ctx, start, 'assistant'), status(409))
  await ctx.db.prepare('DELETE FROM papers WHERE id=?').bind(paper).run()
  await change(ctx, 'save_course', { operationId: op(), id: subjectId, version: 1, name: 'Revised course' })
  await assert.rejects(commitPlacement(ctx, start, 'assistant'), status(409))
  assert.deepEqual((await workspace(ctx)).placements, [])
})
test('a portable placement restores as a paused report only and cannot overwrite a later local decision', async (t) => {
  const { learner } = localStudy(t)
  const a = await learner(),
    b = await learner('Other learner')
  const { id: subjectId } = await a.api<{ id: string }>('study/save_course', {
    operationId: op(),
    name: 'Project',
    topics: [topic],
  })
  const base = { subjectId, subjectVersion: 1, confirm: true }
  await a.api('placement', {
    ...base,
    operationId: op(),
    action: 'class',
    position: { label: 'Unit 7' },
    version: 0,
  })
  await a.api('placement', {
    ...base,
    operationId: op(),
    action: 'start',
    session: { route: 'work', topic, prior: 'Earlier mark without conditions' },
    version: 1,
  })
  const question = await a.api<{ id: string }>('study/issue_calculation', {
    operationId: op(),
    subjectId,
    topic,
    title: 'Mean',
    mode: 'practice',
    calculation: mean,
    placementVersion: 2,
  })
  await a.api('study/submit_attempt', {
    operationId: op(),
    id: question.id,
    version: 1,
    answer: '7',
    confidence: 'guess',
    help: 'independent',
  })
  const backup = await a.api('export')
  assert.ok(Array.isArray(backup.placements))
  await b.api('import', { backup, confirm: false })
  assert.equal((await b.web()).placements?.length, 0)
  await b.api('import', { backup, confirm: true })
  const restored = await b.web()
  assert.equal(restored.placements?.[0].position?.origin, 'imported')
  assert.equal(restored.placements?.[0].session?.status, 'paused')
  assert.deepEqual(restored.placements?.[0].session?.itemIds, [])
  assert.equal(restored.work[0].keyOrigin, 'imported')
  assert.equal(competence(restored, restored.subjects[0]).independent, 0)
  await b.api('placement', {
    ...base,
    subjectId: restored.subjects[0].id,
    operationId: op(),
    action: 'class',
    position: { label: 'Updated' },
    version: 1,
  })
  await b.api('import', { backup, confirm: true })
  assert.equal((await b.web()).placements?.[0].position?.label, 'Updated')
  const restoredId = restored.subjects[0].id
  await b.api('placement', {
    ...base,
    subjectId: restoredId,
    operationId: op(),
    action: 'resume',
    version: 2,
  })
  await b.api('study/issue_calculation', {
    subjectId: restoredId,
    operationId: op(),
    topic,
    title: 'Fresh check',
    mode: 'practice',
    calculation: mean,
    placementVersion: 3,
  })
  const report = await b.api<{ reportedSample: { origin: string; verified: boolean } }>(
    'placement?subjectId=' + restoredId,
  )
  assert.equal(report.reportedSample.origin, 'imported')
  assert.equal(report.reportedSample.verified, false)
})
