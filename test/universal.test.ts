import { weekPlan } from '../src/domain/week'
import { readFileSync } from 'node:fs'
import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { openLocalDatabase } from '../src/server/local-db'
import { handle } from '../src/server/app'
import type { Workspace, Work } from '../src/domain/types'
import { taskNames } from '../src/domain/tutor'
import { aggregate } from '../src/domain/stats'

const op = () => crypto.randomUUID()
const origin = 'https://courses.test'
async function setup(t: TestContext, adaptive = true) {
  const db = openLocalDatabase(':memory:')
  let now = Date.parse('2027-01-11T12:00:00Z')
  t.mock.method(Date, 'now', () => now)
  const advance = (ms: number) => {
    now += ms
  }
  const fetcher = (url: string | URL | Request, init?: RequestInit) =>
    handle(new Request(url, init), {
      db,
      origin,
      ip: 'fixture',
      options: { catalogue: false, adaptive },
      staticFile: async () => new Response(''),
    })
  let cookie = ''
  async function api<T = Record<string, unknown>>(path: string, body?: unknown, status = 200) {
    const r = await fetcher(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Grademy': '1' },
    })
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie')!.split(';')[0]
    const response = await r.json()
    assert.equal(r.status, status, path + ' ' + String((response as { error?: string }).error || ''))
    return response as T
  }
  const learner = await api('auth/create', {
    name: 'Example learner',
    timezone: 'Europe/London',
    adult: true,
  })
  const web = () => api<Workspace>('workspace')
  const clients: Client[] = []
  async function connect(label: string, canWrite = true) {
    const { key } = await api('connections/key', { label, canWrite })
    const client = new Client({ name: label, version: '1.0.0' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + key } },
        fetch: fetcher as typeof fetch,
      }),
    )
    clients.push(client)
    return async <T = Record<string, unknown>>(
      name: string,
      args: Record<string, unknown> = {},
      fails = false,
    ) => {
      advance(2000)
      const result = await client.callTool({ name, arguments: args })
      assert.equal(
        Boolean(result.isError),
        fails,
        name + ' ' + (result.isError ? JSON.stringify(result.content).slice(0, 160) : ''),
      )
      return result.structuredContent as T
    }
  }
  t.after(async () => {
    await Promise.all(clients.map((c) => c.close()))
    await api('auth/key', { key: learner.key })
    await api('auth/delete', { confirm: 'DELETE' })
  })
  const a = await connect('First'),
    b = await connect('Second')
  const write = (name: string, args: Record<string, unknown>) =>
    a<{ id: string; version: number; verified?: boolean; keyMatch?: boolean }>(name, {
      operationId: op(),
      ...args,
    })
  const course = await write('save_course', {
    name: 'Service design',
    topics: ['Fair comparisons'],
    source: 'Fictional critique, slide 6',
  })
  const focus = { subjectId: course.id, topic: 'Fair comparisons' }
  return {
    api,
    db,
    a,
    b,
    write,
    advance,
    web,
    connect,
    focus,
    course,
    newBrowser: () => {
      cookie = ''
    },
  }
}
test('an omitted focus keeps the language review rules without assigning a skill or copying an answer into the receipt', async (t) => {
  const { a, b, write, web, api } = await setup(t)
  const topic = 'Arrange a meeting'
  const { id: subjectId } = await write('save_course', {
    name: 'Italian',
    topics: [topic],
    approach: 'language',
  })
  const scope = { subjectId, topic }
  const { id } = await write('issue_activity', {
    ...scope,
    mode: 'practice',
    title: 'Choose a time',
    prompt: 'Suggest a time to meet.',
  })
  const input = { id, version: 1, answer: 'Ci vediamo alle tre?', help: 'independent', operationId: op() }
  const receipt = await a<{ version: number; criteria: string[]; review: unknown }>('submit_attempt', input)
  assert.ok(receipt.review)
  assert.equal(receipt.criteria.length, 2)
  assert.doesNotMatch(JSON.stringify(receipt), /Ci vediamo/)
  assert.equal((await web()).work.find((w) => w.id === id)?.details?.languageFocus, undefined)
  const pending = await b('get_lesson_plan', scope)
  assert.equal(pending.action, 'feedback')
  assert.equal(pending.workId, id)
  const judgement = {
    id,
    version: receipt.version,
    correct: true,
    feedback: 'Time given.',
    evaluation: receipt.criteria.map((criterion) => ({ criterion, result: 'unclear', evidence: 'alle tre' })),
  }
  await b('propose_assessment', { ...judgement, operationId: op() }, true)
  await write('propose_assessment', { ...judgement, correct: null })
  assert.deepEqual(await a('submit_attempt', input), receipt)
  assert.notEqual((await b('get_lesson_plan', scope)).action, 'feedback')
  await api('import', { backup: await api('export'), confirm: false })
  assert.equal(aggregate((await web()).work).independent, 0)
})

test('a priority goal guides a conversation across clients, accepts alternative wording and checks later without awarding fluency', async (t) => {
  const { a, b, web, write, advance, api } = await setup(t)
  const topic = 'Making a polite request'
  const course = {
    name: 'Portuguese',
    goal: 'Order lunch in Lisbon. Support in English.',
    topics: ['Asking for the bill', topic, 'Reading a menu'],
    approach: 'language',
    coreTopics: [topic],
  }
  await a('save_course', { ...course, operationId: op(), coreTopics: ['Unknown topic'] }, true)
  const subjectId = (await write('save_course', course)).id
  const focus = { subjectId, topic }
  const next = (
    await b<{ next: Workspace['plan']['suggestions'][number] }>('get_study_context', {
      subjectId,
      start: 'go',
    })
  ).next
  assert.equal(next.topic, topic)
  assert.equal(next.practice?.languageFocus, 'interaction')
  assert.match(next.reason, /priority/)
  assert.match(next.prompt, /natural|idiomatic/i)
  assert.equal((await web()).plan.suggestions[0].topic, topic)
  const recipe = await a('get_lesson_plan', focus)
  assert.equal(recipe.first, next.teaching?.first)
  assert.match(String(recipe.guidance), /pronunciation.*transcripts/)
  const ask = {
    ...focus,
    mode: 'practice',
    languageFocus: 'interaction',
    title: 'Order a coffee',
    prompt: 'O que vai querer?',
  }
  await a('issue_activity', { ...ask, operationId: op(), solution: 'Queria um café.' }, true)
  const activity = await write('issue_activity', ask)
  const input = {
    id: activity.id,
    version: 1,
    answer: 'Pode trazer-me um café, por favor?',
    help: 'independent',
  }
  const receipt = await write('submit_attempt', input)
  assert.equal(receipt.verified, false)
  assert.equal(receipt.keyMatch, undefined)
  const { activity: item } = await b<{ activity: Work }>('get_work', { id: activity.id })
  assert.equal(item.status, 'review')
  assert.equal(item.details?.languageFocus, 'interaction')
  assert.equal(item.details?.criteria?.length, 2)
  const waiting = await b('get_lesson_plan', focus)
  assert.equal(waiting.action, 'feedback')
  assert.equal(waiting.workId, activity.id)
  assert.match(String(waiting.first), /get_work/)
  assert.equal((await web()).plan.suggestions[0].decisionId, waiting.decisionId)
  const moved = await b('get_lesson_plan', { ...focus, languageFocus: 'form' })
  assert.match(String(moved.first), /ending/)
  const explicit = await b('get_lesson_plan', { ...focus, task: 'create' })
  assert.doesNotMatch(String(explicit.first), /get_work/)
  const feedback = {
    id: activity.id,
    version: receipt.version,
    correct: true,
    feedback: 'A clear, polite request.',
  }
  await a('propose_assessment', { ...feedback, operationId: op() }, true)
  await write('propose_assessment', {
    ...feedback,
    evaluation: item.details!.criteria!.map((criterion, i) => ({
      criterion,
      result: 'met',
      evidence: i ? 'por favor' : 'um café',
    })),
  })
  assert.equal(aggregate((await web()).work).independent, 0)
  const now = await b('get_lesson_plan', focus)
  assert.deepEqual(now.practice, { approach: 'language', languageFocus: 'comprehension' })
  advance(25 * 3600000)
  const review = (
    await b<{ next: Workspace['plan']['suggestions'][number] }>('get_study_context', {
      ...focus,
      start: 'go',
    })
  ).next
  assert.equal(review.workId, activity.id)
  assert.equal(review.kind, 'review')
  assert.match(review.teaching!.first, /memory.*without cues/)
  assert.equal(review.practice?.languageFocus, 'interaction')
  assert.equal(review.stage, 'practise')
  const backup = await api('export')
  await api('import', { backup, confirm: false })
  assert.match(JSON.stringify(backup), /"languageFocus":"interaction"/)
  assert.match(JSON.stringify(backup), /"core":true/)
})

test('a learner gets the same draft and help back, then an unprompted opportunity instead of an artificial pass', async (t) => {
  const { a, b, web, write } = await setup(t)
  const topic = 'At the station'
  const subjectId = (await write('save_course', { name: '日本語', topics: [topic], approach: 'language' })).id
  const focus = { subjectId, topic }
  const draft = await write('issue_activity', {
    ...focus,
    title: 'A ticket',
    prompt: 'どちらまでですか。',
    mode: 'practice',
    languageFocus: 'interaction',
  })
  const hinted = await write('request_hint', { id: draft.id, version: 1, draft: '京都' })
  const second = await b<{ opening: { action: string }; pending: Work }>('get_study_context', {
    ...focus,
    start: 'go',
  })
  assert.equal(second.opening.action, 'resume')
  assert.equal(second.pending.answer, '京都')
  assert.equal(second.pending.details?.languageFocus, 'interaction')
  assert.equal(second.pending.help, 'assisted')
  assert.match(second.pending.shownHint!, /phrase/)
  const continuation = await b('get_lesson_plan', focus)
  assert.equal(continuation.workId, draft.id)
  assert.equal(continuation.action, 'resume')
  await write('submit_attempt', {
    id: draft.id,
    version: hinted.version,
    answer: '京都までお願いします。',
    help: 'independent',
  })
  const data = await web()
  assert.equal(data.work[0].firstAnswer, '京都')
  assert.equal(data.work[0].help, 'assisted')
  assert.equal(aggregate(data.work).independent, 0)
  const waiting = await b('get_lesson_plan', focus)
  assert.equal(waiting.workId, draft.id)
  assert.equal(waiting.action, 'feedback')
  assert.equal(data.plan.suggestions[0].practice?.feedbackPending, true)
  assert.doesNotMatch(data.plan.suggestions[0].prompt, /京都/)
  await write('propose_assessment', {
    id: draft.id,
    version: data.work[0].version,
    correct: true,
    feedback: 'The destination and polite request are clear.',
    evaluation: data.work[0].details!.criteria!.map((criterion, i) => ({
      criterion,
      result: 'met',
      evidence: i ? 'お願いします' : '京都まで',
    })),
  })
  const plan = await a('get_lesson_plan', focus)
  assert.deepEqual(plan.practice, { approach: 'language', languageFocus: 'interaction' })
  assert.match(String(plan.first), /never the learner’s reply/)
})

test('a legacy assistant example cannot reject a different natural phrase but genuine numerical mismatches are preserved', async (t) => {
  const { write, web, focus } = await setup(t)
  const question = { ...focus, title: 'Example', mode: 'practice' }
  const issue = await write('issue_activity', {
    ...question,
    prompt: 'Ask for coffee.',
    solution: 'Queria um café.',
  })
  const submit = await write('submit_attempt', {
    id: issue.id,
    version: 1,
    answer: 'Um café, por favor.',
    help: 'independent',
  })
  assert.equal(submit.keyMatch, undefined)
  assert.equal((await web()).work[0].status, 'review')
  assert.notEqual((await web()).plan.suggestions[0].kind, 'repair')
  const number = await write('issue_activity', { ...question, prompt: 'How many?', solution: '12' })
  assert.equal((await write('submit_attempt', { id: number.id, version: 1, answer: '13' })).keyMatch, false)
})

for (const withLesson of [false, true])
  test('course outside the bank across two clients, explicit lesson = ' + withLesson, async (t) => {
    const { a, b, web, write, api, advance, focus } = await setup(t)
    const context = async (start: string) =>
      (
        await a<{ opening: { action: string; options?: { minutes: number }[] } }>('get_study_context', {
          ...focus,
          start,
          minutes: 4,
        })
      ).opening
    assert.equal((await context('after-class')).action, 'check-in')
    assert.equal((await context('direct')).action, 'teach')
    assert.equal((await context('go')).action, 'begin')
    assert.deepEqual(
      (await context('material')).options?.map((o) => o.minutes),
      [4, 3, 4],
    )
    assert.equal((await context('research')).action, 'research')
    for (const task of taskNames) assert.equal((await a('get_lesson_plan', { ...focus, task })).task, task)
    const maths = await write('save_course', { name: 'Maths', topics: ['Area'] })
    const disabled = { subjectId: maths.id, topic: 'Area', operationId: op() }
    assert.deepEqual(await api('practice-option', disabled), { available: false })
    await a('start_practice', disabled, true)
    const base = { ...focus, title: 'Fair comparisons', mode: 'practice', source: 'Slide 6' }
    if (withLesson)
      await write('record_study', {
        ...base,
        kind: 'lesson',
        mode: 'explain',
        teachingMethod: 'contrast',
        prompt: 'Two groups may start from different baselines.',
      })
    const issued = await write('issue_activity', {
      ...base,
      prompt: 'How many more purchases did group B make if A had 20 and B had 30?',
      solution: '10',
    })
    const answer = await write('submit_attempt', {
      id: issued.id,
      version: 1,
      answer: '10',
      help: 'independent',
    })
    assert.equal(answer.verified, false)
    assert.equal(answer.keyMatch, true)
    const w = await write('issue_activity', {
      ...base,
      prompt: 'Would you recommend B if only returning visitors saw it?',
      relatedId: issued.id,
    })
    const draft = await write('save_checkpoint', {
      id: w.id,
      version: 1,
      draft: 'Returning visitors may trust us.',
    })
    const viewed = await b<{ pending: Work; opening: { action: string } }>('get_study_context', focus)
    assert.equal(viewed.opening.action, 'resume')
    assert.equal(viewed.pending.answer, 'Returning visitors may trust us.')
    const input = {
      operationId: op(),
      id: w.id,
      version: draft.version,
      answer: 'Returning visitors may trust us. Randomise within groups.',
      help: 'independent',
    }
    const saved = await b<{ version: number }>('submit_attempt', input)
    assert.deepEqual(await b('submit_attempt', input), saved)
    await b('propose_assessment', {
      id: w.id,
      version: saved.version,
      feedback: 'The groups differ. You proposed a fair comparison.',
      correct: true,
      operationId: op(),
    })
    advance(25 * 3600000)
    const data = await web()
    assert.equal(data.plan.reviews.length, 1)
    assert.equal(data.plan.reviews[0].date, '2027-01-12')
    assert.equal(aggregate(data.work).independent, 0)
    assert.equal(data.plan.objectives.find((o) => o.topic === focus.topic)?.stage, 'practise')
    const next = (await a<{ next: { kind: string; workId: string } }>('get_study_context', focus)).next
    assert.equal(next.kind, 'review')
    assert.equal(next.workId, w.id)
    const transfer = await write('issue_activity', {
      ...base,
      relatedId: w.id,
      purpose: 'recall',
      prompt: 'Visitors chose the quiet gallery. What else might explain their longer stay?',
    })
    await write('submit_attempt', {
      id: transfer.id,
      version: 1,
      answer: 'Different interests.',
      help: 'independent',
    })
    assert.equal((await web()).plan.reviews.length, 0)
  })

test('an approved rename and versioned sources survive a host change, assignment, replay, export and restore', async (t) => {
  const { a, b, web, api, focus, course, write, connect, newBrowser } = await setup(t)
  const older = await write('record_study', {
    ...focus,
    title: 'What differs?',
    kind: 'lesson',
    mode: 'explain',
    teachingMethod: 'contrast',
    prompt: 'Compare the audiences.',
  })
  const idBefore = (await web()).plan.objectives[0].objectiveId
  const section = await a<{ objectives: { id: string }[] }>('read_course_section', { subjectId: course.id })
  const ref = section.objectives[0].id
  const proposal = {
    subjectId: course.id,
    version: 1,
    objectives: [
      { id: ref, label: 'Designing fair tests', module: 'Methods' },
      { label: 'Sampling', prerequisites: ['Designing fair tests'] },
    ],
    tasks: [{ title: 'Critique', date: '2027-01-17', minutes: 40, topic: 'Sampling' }],
    sources: [
      {
        title: 'Design brief',
        location: 'Slide 6',
        edition: 'Spring',
        origin: 'material',
        excerpt: 'Approved extract.',
        topics: ['Designing fair tests'],
      },
    ],
  }
  const preview = await a<{ preview: string; differences: unknown[] }>('preview_course_update', { proposal })
  assert.equal(preview.differences.length, 4)
  assert.equal((await web()).subjects[0].version, 1)
  const apply = { operationId: op(), proposal, preview: preview.preview, confirm: true }
  await b('apply_course_update', { ...apply, proposal: { ...proposal, goal: 'Changed since review' } }, true)
  const reader = await connect('reader', false)
  await reader('apply_course_update', apply, true)
  const receipt = await a('apply_course_update', apply)
  assert.deepEqual(await b('apply_course_update', apply), receipt)
  const after = await web()
  assert.equal(after.commitments.length, 1)
  assert.equal(after.plan.objectives.find((o) => o.topic === 'Designing fair tests')?.objectiveId, idBefore)
  assert.equal(after.plan.objectives.length, 2)
  assert.equal(after.work[0].topic, 'Designing fair tests')
  assert.equal(after.work[0].originalTopic, focus.topic)
  assert.equal(
    (await b<{ activity: Work }>('get_work', { id: older.id })).activity.topic,
    'Designing fair tests',
  )
  const search = await b<{ items: Work[] }>('find_work', { query: 'Designing fair tests' })
  assert.equal(search.items[0].id, older.id)
  const same = await b('preview_course_update', { proposal: { ...proposal, version: 2 } })
  assert.equal(same.unchanged, true)
  const src = after.subjects[0].materials![0]
  assert.doesNotMatch(JSON.stringify(await b('get_course', { subjectId: course.id })), /Approved extract/)
  assert.match(
    JSON.stringify(await b('read_course_section', { subjectId: course.id, sourceId: src.id })),
    /Approved extract/,
  )
  await b(
    'issue_activity',
    {
      operationId: op(),
      ...focus,
      topic: 'Sampling',
      sourceId: src.id,
      mode: 'practice',
      title: 'Unrelated',
      prompt: 'Question',
    },
    true,
  )
  const exercise = await write('issue_activity', {
    ...focus,
    sourceId: src.id,
    mode: 'practice',
    title: 'Interpret this',
    prompt: 'How do these audiences differ?',
    relatedId: older.id,
  })
  const revised = {
    subjectId: course.id,
    version: 2,
    sources: [{ ...proposal.sources[0], excerpt: 'Later edit', replaces: src.id }],
  }
  const updated = await b('preview_course_update', { proposal: revised })
  await write('apply_course_update', { preview: updated.preview, proposal: revised, confirm: true })
  const newer = await web()
  assert.equal(newer.subjects[0].materials?.[1].revision, 2)
  assert.equal(newer.work.find((w) => w.id === exercise.id)?.details?.sourceId, src.id)
  const exported = await api('export')
  newBrowser()
  await api('auth/create', { name: 'Different learner', timezone: 'UTC', adult: true })
  await a('get_work', { id: exercise.id })
  await api('work?id=' + exercise.id, undefined, 404)
  await api('import', { backup: exported, confirm: false })
  assert.equal((await web()).subjects.length, 0)
  await api('import', { backup: exported, confirm: true })
  const imported = await web()
  assert.deepEqual(imported.subjects[0].materials, newer.subjects[0].materials)
  assert.equal(imported.work[0].details?.sourceId, src.id)
  assert.equal(imported.work[0].kind, 'note')
  await api('auth/delete', { confirm: 'DELETE' })
})
test('stale deadlines, circular prerequisites, ambiguous renames and long course pagination', async (t) => {
  const { a, api, focus, course, web, write } = await setup(t)
  const id = (await web()).subjects[0].outline![0].id
  const task = await write('save_commitment', { ...focus, title: 'Read', date: '2027-01-16', minutes: 25 })
  const proposal = {
    subjectId: course.id,
    version: 1,
    objectives: [{ id, label: 'Better experiments' }],
    tasks: [{ ...task, id: task.id, version: 1, title: 'Read', date: '2027-01-18' }],
  }
  const draft = { ...proposal, tasks: [{ id: task.id, version: 1, title: 'Read', date: '2027-01-18' }] }
  const before = await a('preview_course_update', { proposal: draft })
  await write('save_commitment', { id: task.id, version: 1, subjectId: course.id, minutes: 20 })
  await a(
    'apply_course_update',
    { operationId: op(), proposal: draft, confirm: true, preview: before.preview },
    true,
  )
  assert.equal((await web()).subjects[0].version, 1)
  const p = { subjectId: course.id, version: 1 }
  await a(
    'preview_course_update',
    {
      proposal: {
        ...p,
        objectives: [
          { label: 'A', prerequisites: ['B'] },
          { label: 'B', prerequisites: ['A'] },
        ],
      },
    },
    true,
  )
  await a(
    'preview_course_update',
    { proposal: { ...p, objectives: [{ id, label: 'Sampling' }, { label: 'Sampling' }] } },
    true,
  )
  await a(
    'preview_course_update',
    {
      proposal: {
        ...p,
        objectives: [
          { id, weight: 51, label: 'Sampling' },
          { label: 'Reporting', weight: 50 },
        ],
      },
    },
    true,
  )
  const many = { ...p, objectives: Array.from({ length: 80 }, (_, i) => ({ label: 'Topic ' + i })) }
  const preview = await api('course/preview', { proposal: many })
  await api('course/apply', { operationId: op(), proposal: many, preview: preview.preview, confirm: true })
  const summary = await a<{ subject: { topics: string[]; moreTopics: boolean } }>('get_course', {
    subjectId: course.id,
  })
  assert.equal(summary.subject.topics.length, 80)
  assert.equal(summary.subject.moreTopics, true)
  assert.equal(
    (
      await a<{ objectives: { label: string }[] }>('read_course_section', {
        subjectId: course.id,
        offset: 80,
      })
    ).objectives[0].label,
    'Topic 79',
  )
  await a(
    'save_course',
    { operationId: op(), id: course.id, version: 2, topics: summary.subject.topics },
    true,
  )
  assert.equal((await web()).subjects[0].topics.length, 81)
})

test('week has seven local days, respects a pin, reports overflow and cannot consume effort or overwrite another client', async (t) => {
  const { a, b, write, api, web, focus, connect } = await setup(t)
  const date = '2027-01-11'
  const task = await write('save_commitment', { ...focus, title: 'Write the comparison', date, minutes: 40 })
  const other = await write('save_commitment', {
    subjectId: focus.subjectId,
    title: 'Read the next chapter',
    date: '2027-01-12',
    minutes: 25,
  })
  const get = () =>
    b<{ version: number } & ReturnType<typeof import('../src/domain/week').weekPlan>>('get_week_plan')
  assert.equal((await get()).configured, false)
  const input = {
    version: 0,
    confirm: true,
    days: [
      { date, minutes: 15 },
      { date: '2027-01-12', minutes: 25 },
    ],
    pins: [{ date: '2027-01-12', minutes: 25, commitmentId: other.id }],
    operationId: op(),
  }
  const result = await a('save_week_plan', input)
  assert.deepEqual(await a('save_week_plan', input), result)
  const saved = await get()
  assert.equal(saved.version, 1)
  assert.equal(saved.days.length, 7)
  assert.deepEqual(
    saved.days.map((d) => d.free),
    [0, 0, 0, 0, 0, 0, 0],
  )
  assert.equal(saved.days[0].blocks[0].id, task.id)
  assert.equal(saved.days[1].blocks[0].pinned, true)
  assert.equal(saved.unscheduled, 25)
  assert.equal(saved.scheduled, 40)
  assert.equal((await web()).commitments.find((c) => c.id === task.id)?.minutes, 40)
  assert.equal((await web()).work.length, 0)
  await b('save_week_plan', { ...input, operationId: op() }, true)
  await api(
    'schedule',
    { ...input, version: 1, operationId: op(), pins: [{ date, minutes: 16, commitmentId: task.id }] },
    400,
  )
  await api(
    'schedule',
    { ...input, version: 1, operationId: op(), pins: [{ date, minutes: 4, commitmentId: op() }] },
    400,
  )
  await api(
    'schedule',
    { ...input, version: 1, operationId: op(), days: [{ date: '2027-01-18', minutes: 5 }] },
    400,
  )
  await api(
    'schedule',
    {
      ...input,
      version: 1,
      operationId: op(),
      pins: [{ date: '2027-01-12', minutes: 25, commitmentId: task.id }],
    },
    400,
  )
  const observer = await connect('Observer', false)
  await observer('save_week_plan', { ...input, version: 1, operationId: op() }, true)
  assert.equal((await get()).version, 1)
  const pin = { date, minutes: 10, commitmentId: other.id }
  await api('schedule', { ...input, version: 1, operationId: op(), pins: [pin] })
  const ctx = await a<{ next: { commitmentId: string; minutes: number }; today: { id: string }[] }>(
    'get_study_context',
  )
  assert.equal(ctx.next.commitmentId, other.id)
  assert.equal(ctx.next.minutes, 10)
  assert.equal(ctx.today[0].id, other.id)
  assert.equal((await get()).unscheduled, 35)
})

test('a deferred or dismissed review stays quiet until restored or superseded by a fresh attempt', async (t) => {
  const { a, web, write, api, focus, advance } = await setup(t)
  const issue = async (prompt: string) => {
    const w = await write('issue_activity', { ...focus, title: 'Critique', mode: 'practice', prompt })
    await write('submit_attempt', {
      id: w.id,
      version: 1,
      answer: 'Compare similar visitors.',
      help: 'independent',
    })
    return w.id
  }
  const workId = await issue('Is our sample fair?')
  const save = (version: number, action: string, until?: string) =>
    api('schedule', { version, confirm: true, review: { workId, action, until }, operationId: op() })
  await save(0, 'defer', '2027-01-14')
  advance(26 * 3600000)
  assert.equal((await web()).plan.reviews[0].date, '2027-01-14')
  assert.equal((await web()).plan.suggestions.length, 0)
  await save(1, 'dismiss')
  assert.equal((await web()).plan.reviews.length, 0)
  assert.equal((await a('get_study_context')).next, null)
  await save(2, 'restore')
  assert.equal((await web()).plan.suggestions[0].kind, 'review')
  await save(3, 'dismiss')
  const newId = await issue('Could response rates change the result?')
  assert.equal((await web()).plan.reviews[0].workId, newId)
  assert.deepEqual((await web()).schedule?.reviews, [])
  assert.deepEqual((await a('get_week_plan')).adjustments, [])
  await api(
    'schedule',
    { version: 4, confirm: true, review: { workId, action: 'restore' }, operationId: op() },
    409,
  )
})

test('arithmetic has server-computed keys, counts only fresh unaided work and leaves causal reasoning open', async (t) => {
  const { a, b, write, web, focus } = await setup(t)
  const rows = [
    { label: 'Entry A', value: 20 },
    { label: 'Entry B', value: 30 },
  ]
  const input = {
    ...focus,
    title: 'Compare visits',
    mode: 'practice',
    calculation: { operation: 'difference', rows, unit: 'visits' },
  }
  await a('issue_calculation', { ...input, operationId: op(), solution: '100' }, true)
  await a(
    'issue_calculation',
    {
      ...input,
      operationId: op(),
      calculation: { operation: 'ratio', rows: [{ ...rows[0], value: 0 }, rows[1]] },
    },
    true,
  )
  const first = await write('issue_calculation', input)
  const get = async (id: string) => (await b<{ activity: Work }>('get_work', { id })).activity
  const issued = await get(first.id)
  assert.match(issued.prompt, /Entry A = 20/)
  assert.doesNotMatch(JSON.stringify(issued), /solution|explanation|answer_key/)
  const correct = await write('submit_attempt', {
    id: first.id,
    version: 1,
    answer: '10',
    help: 'independent',
  })
  assert.equal(correct.verified, true)
  assert.match((await get(first.id)).feedback, /calculation only/)
  const plan = (await web()).plan
  assert.equal(plan.objectives[0].stage, 'practise')
  assert.equal(plan.suggestions[0].teaching?.method, 'self-explanation')
  const duplicate = await write('issue_calculation', input)
  await write('submit_attempt', { id: duplicate.id, version: 1, answer: '10', help: 'independent' })
  assert.equal((await get(duplicate.id)).details?.rehearsal, true)
  const ratio = await write('issue_calculation', { ...input, calculation: { operation: 'ratio', rows } })
  await write('request_hint', { id: ratio.id, version: 1, draft: '1.4' })
  const answer = await write('submit_attempt', {
    id: ratio.id,
    version: 2,
    answer: '3/2',
    help: 'independent',
  })
  assert.equal(answer.keyMatch, true)
  assert.equal((await get(ratio.id)).help, 'assisted')
  const mean = await write('issue_calculation', { ...input, calculation: { operation: 'mean', rows } })
  assert.equal(
    (await write('submit_attempt', { id: mean.id, version: 1, answer: '25 seconds', help: 'independent' }))
      .verified,
    false,
  )
  assert.equal(aggregate((await web()).work).independent, 1)
})

test('a visual and multipart response survive a host switch, hint, revision and named critique', async (t) => {
  const { a, b, write, web, api, focus } = await setup(t)
  const points = [
    { label: 'March', value: 6 },
    { label: 'April', value: 11 },
  ]
  const visual = { kind: 'series', axis: 'Month', measure: 'Purchases', points, selected: 0 }
  const criteria = ['Compare the values', 'Test an alternative explanation']
  const input = {
    ...focus,
    title: 'Purchases by month',
    mode: 'visual',
    task: 'critique',
    visual,
    prompt: 'Do the numbers prove the change worked?',
    criteria,
    steps: ['What changed?', 'Do we know why?'],
  }
  const w = await write('issue_activity', input)
  const ref = { id: w.id, version: 1 }
  await a('save_checkpoint', { ...ref, visual: { ...visual, selected: 2 }, operationId: op() }, true)
  await a(
    'save_checkpoint',
    { ...ref, visual: { ...visual, points: points.slice().reverse() }, operationId: op() },
    true,
  )
  await write('save_checkpoint', { ...ref, visual: { ...visual, selected: 1 }, responses: ['Five more', ''] })
  await b('request_hint', { id: w.id, version: 2, operationId: op() })
  const item = async () => (await b<{ activity: Work }>('get_work', { id: w.id })).activity
  assert.equal((await item()).firstAnswer, 'Five more')
  assert.deepEqual((await item()).visual, { ...visual, selected: 1 })
  assert.deepEqual((await item()).details?.originalVisual, visual)
  assert.deepEqual((await item()).details?.responses, ['Five more', ''])
  await b('submit_attempt', {
    id: w.id,
    version: 3,
    operationId: op(),
    answer: 'So it worked.',
    help: 'independent',
    responses: ['Five more', 'The change caused it.'],
  })
  const feedback = {
    id: w.id,
    version: 4,
    correct: null,
    feedback: 'The increase is clear. Explain why it might have happened.',
    next: 'Check seasonality.',
  }
  const evaluation = [
    { criterion: criteria[0], result: 'met', evidence: 'Five more' },
    {
      criterion: criteria[1],
      result: 'revise',
      evidence: 'Only one reason given.',
      next: 'Compare with April last year.',
    },
  ]
  await a('propose_assessment', { ...feedback, operationId: op(), evaluation: evaluation.slice(1) }, true)
  await write('propose_assessment', { ...feedback, evaluation })
  const out = await item()
  assert.equal(out.help, 'assisted')
  assert.equal(out.firstAnswer, 'Five more')
  assert.equal(out.correct, null)
  assert.deepEqual(out.details?.evaluation, evaluation)
  assert.equal(aggregate((await web()).work).independent, 0)
  const backup = await api('export')
  assert.match(JSON.stringify(backup), /Compare with April last year/)
  await api('import', { backup, confirm: false })
})

test('long papers validate each section, hide every key and retain a single clock and final question across clients', async (t) => {
  const { a, b, api, focus } = await setup(t)
  const questions = Array.from({ length: 90 }, (_, i) => ({
    topic: focus.topic,
    prompt: 'For group ' + (i + 1) + ', how many visitors did we count?',
    marks: 1,
    kind: 'number',
    key: '23',
    explanation: 'Sealed marking guidance ' + (i + 1),
  }))
  const sections = ['A', 'B', 'C'].map((title) => ({ title, count: 30, marks: 30, minutes: 10 }))
  const spec = {
    subjectId: focus.subjectId,
    operationId: op(),
    paperKind: 'original',
    title: 'Testing comparisons',
    source: 'Fictional design exercise',
    minutes: 30,
    notesAllowed: false,
    questions,
  }
  await a('prepare_paper', spec, true)
  await a('prepare_paper', { ...spec, sections: [{ ...sections[0], marks: 29 }, ...sections.slice(1)] }, true)
  await a('prepare_paper', { ...spec, sections, minutes: 31 }, true)
  const result = await a<{ summary: { id: string; marks: number } }>('prepare_paper', { ...spec, sections })
  const id = result.summary.id
  assert.equal(result.summary.marks, 90)
  assert.doesNotMatch(JSON.stringify(result), /Sealed marking|solution/)
  const url = 'papers/' + id
  assert.doesNotMatch(JSON.stringify(await api(url)), /Sealed marking|how many visitors/)
  const started = await api<import('../src/domain/papers').Paper>(url + '/start', {})
  assert.equal(started.questions.length, 90)
  assert.equal(started.deadline! - started.started!, 30 * 60000)
  assert.doesNotMatch(JSON.stringify(started), /Sealed marking|solution/)
  const packet = {
    version: started.version,
    answers: questions.map((_, i) => (i === 89 ? '23' : '')),
    flags: questions.map(() => false),
    current: 89,
  }
  const saved = await api<import('../src/domain/papers').Paper>(url + '/draft', packet)
  await b('get_work', { id: id + '-89' }, true)
  assert.equal((await b('get_study_context')).next, null)
  assert.deepEqual(
    Object.keys(
      await b('check_worked_example', {
        compareRates: [
          { label: 'A', count: 1, total: 2 },
          { label: 'B', count: 2, total: 3 },
        ],
      }),
    ),
    ['instruction'],
  )
  await api(url + '/draft', packet, 409)
  await api(url + '/submit', { ...packet, version: saved.version })
  const released = (await b<{ activity: Work }>('get_work', { id: id + '-89' })).activity
  assert.match(released.feedback, /Sealed marking guidance 90/)
  assert.equal(released.answer, '23')
  assert.equal(released.correct, null)
  assert.equal(released.keyMatch, true)
})

test('new topics and unavailable sources can be taught privately without leaking the current course or changing a record', async (t) => {
  const { a, connect, web } = await setup(t)
  const before = await web()
  const reader = await connect('Read only', false)
  for (const [material, expected] of Object.entries({
    missing: /unavailable/,
    unreadable: /clear crop/,
    conflicting: /disputed dates/,
    reported: /recollection/,
    readable: /selected page/,
  })) {
    const recipe = await reader('get_lesson_plan', {
      objective: 'Tell a short story in Spanish',
      task: 'create',
      material,
      voice: true,
    })
    assert.match(String(recipe.sourceAction), expected)
    assert.equal(recipe.provisional, true)
    assert.equal(recipe.canSave, false)
    assert.match(String(recipe.voicePolicy), /Read back uncertain numbers/)
    assert.doesNotMatch(JSON.stringify(recipe), /Service design|Fair comparisons|Fictional critique/)
  }
  assert.equal((await web()).sync?.revision, before.sync?.revision)
  assert.equal((await web()).work.length, 0)
  await a('get_lesson_plan', { objective: '   ' }, true)
})

test('worked example audit flags a mistaken reversal before publishing a guide and never awards progress', async (t) => {
  const { web, connect } = await setup(t)
  const reader = await connect('Proofreader', false)
  const before = await web()
  const pairs = (a: number, b: number) => [
    { label: 'A', count: 20, total: a },
    { label: 'B', count: 30, total: b },
  ]
  const audit = async (a: number, b: number) =>
    reader<{
      largerCount: string
      largerRate: string
      reversal: boolean
      rates: { percentApprox: number }[]
    }>('check_worked_example', { compareRates: pairs(a, b) })
  assert.equal((await audit(200, 100)).reversal, false)
  const result = await audit(50, 150)
  assert.deepEqual(
    result.rates.map((r) => r.percentApprox),
    [40, 20],
  )
  assert.deepEqual([result.largerCount, result.largerRate, result.reversal], ['second', 'first', true])
  assert.equal((await audit(100, 150)).largerRate, 'equal')
  await reader('check_worked_example', { compareRates: pairs(0, 100) }, true)
  await reader('check_worked_example', {}, true)
  const result2 = await reader('check_worked_example', {
    calculation: {
      operation: 'mean',
      rows: [
        { label: 'A', value: 3 },
        { label: 'B', value: 6 },
        { label: 'C', value: 2 },
      ],
    },
  })
  assert.equal(result2.result, '11/3')
  const after = await web()
  assert.equal(after.sync?.revision, before.sync?.revision)
  assert.deepEqual(after.work, [])
})

test('backup restores current availability once, rebinds pins, skips unsafe reservations and preserves later edits', async (t) => {
  const { api, web, write, focus, newBrowser } = await setup(t)
  const date = '2027-01-11'
  const task = await write('save_commitment', { ...focus, title: 'Draft the critique', date, minutes: 25 })
  await api('schedule', {
    confirm: true,
    operationId: op(),
    version: 0,
    days: [{ date, minutes: 20 }],
    pins: [{ date, minutes: 10, commitmentId: task.id }],
  })
  const backup = await api<{
    week: {
      days: { date: string; minutes: number }[]
      pins: { date: string; minutes: number; commitmentId: string }[]
    }
  }>('export')
  assert.equal(backup.week.pins[0].commitmentId, task.id)
  newBrowser()
  await api('auth/create', { name: 'Destination', timezone: 'Europe/London', adult: true })
  try {
    backup.week.pins.push({ date, minutes: 40, commitmentId: op() })
    const preview = await api('import', { backup })
    assert.deepEqual(preview.week, { days: 1, pins: 1, ignored: 1 })
    assert.equal((await web()).schedule?.version, 0)
    await api(
      'import',
      {
        backup: { ...backup, week: { ...backup.week, days: [...backup.week.days, ...backup.week.days] } },
        confirm: true,
      },
      400,
    )
    assert.equal((await web()).commitments.length, 0)
    await api('import', { backup, confirm: true })
    const w = await web()
    assert.notEqual(w.commitments[0].id, task.id)
    assert.equal(w.schedule?.pins[0].commitmentId, w.commitments[0].id)
    assert.equal(w.schedule?.pins.length, 1)
    assert.equal(w.commitments[0].minutes, 25)
    assert.deepEqual((await api<typeof backup>('export')).week.pins, [backup.week.pins[0]])
    await api('schedule', {
      version: 1,
      operationId: op(),
      confirm: true,
      pins: [],
      days: [{ date, minutes: 35 }],
    })
    const again = await api('import', { backup, confirm: true })
    assert.deepEqual(again.week, { days: 0, pins: 0, ignored: 2 })
    assert.equal((await web()).schedule?.days[0].minutes, 35)
  } finally {
    await api('auth/delete', { confirm: 'DELETE' })
  }
})

const cards = JSON.parse(readFileSync(new URL('../evals/unseen.json', import.meta.url), 'utf8')) as Record<
  string,
  string
>[]
assert.equal(new Set(cards.map((c) => c.family)).size, 7)
for (const c of cards)
  test('unseen course with catalogue disabled · ' + c.family, async (t) => {
    const { a, b, web, api, advance, write } = await setup(t)
    const intro = await a('get_lesson_plan', {
      objective: c.topic,
      task: c.task,
      material: 'readable',
      minutes: 12,
    })
    assert.equal(intro.provisional, true)
    assert.equal(intro.objective, c.topic)
    assert.equal(intro.task, c.task)
    assert.equal((await web()).subjects.length, 1)
    const subject = await write('save_course', { name: c.subject, topics: [c.topic], source: c.source })
    const scope = { subjectId: subject.id, topic: c.topic }
    assert.deepEqual(await api('practice-option', { ...scope, operationId: op() }), { available: false })
    const direct = await a<{ opening: { action: string } }>('get_study_context', {
      ...scope,
      start: 'direct',
    })
    assert.equal(direct.opening.action, 'teach')
    const q = await write('issue_activity', {
      ...scope,
      task: c.task,
      mode: 'practice',
      source: c.source,
      title: c.topic,
      prompt: c.question,
      criteria: [c.criterion],
    })
    const draft = await write('save_checkpoint', { id: q.id, version: q.version, draft: c.draft })
    const other = await b<{ pending: Work }>('get_study_context', scope)
    assert.equal(other.pending.id, q.id)
    assert.equal(other.pending.answer, c.draft)
    assert.equal(other.pending.prompt, c.question)
    assert.deepEqual(other.pending.details?.criteria, [c.criterion])
    assert.equal(other.pending.details?.task, c.task)
    assert.ok(!JSON.stringify(other.pending).includes(c.answer))
    const response = {
      id: q.id,
      version: draft.version,
      operationId: op(),
      answer: c.answer,
      help: 'independent',
    }
    const saved = await b('submit_attempt', response)
    assert.deepEqual(await b('submit_attempt', response), saved)
    const w = await web()
    assert.equal(w.work.length, 1)
    assert.equal(w.work[0].correct, null)
    assert.equal(w.work[0].firstAnswer, c.draft)
    assert.equal(w.work[0].answer, c.answer)
    assert.equal(w.plan.reviews.length, 1)
    assert.equal(aggregate(w.work).independent, 0)
    advance(25 * 3600000)
    const next = await a<{ next: { kind: string; workId: string } }>('get_study_context', scope)
    assert.equal(next.next.kind, 'review')
    assert.equal(next.next.workId, q.id)
    const retry = await write('issue_activity', {
      ...scope,
      mode: 'recall',
      title: c.topic,
      purpose: 'recall',
      prompt: c.followUp,
      relatedId: q.id,
    })
    assert.equal((await b<{ pending: Work }>('get_study_context', scope)).pending.id, retry.id)
  })

test('adaptive rollback keeps saved attempts readable without adding a provisional review', async (t) => {
  const { web, write, focus, advance } = await setup(t, false)
  const q = await write('issue_activity', {
    ...focus,
    mode: 'practice',
    title: 'Critique',
    prompt: 'What does the difference tell us?',
  })
  await write('submit_attempt', {
    id: q.id,
    version: 1,
    answer: 'Only the purchase counts differ.',
    help: 'independent',
  })
  advance(26 * 3600000)
  const w = await web()
  assert.equal(w.work[0].answer, 'Only the purchase counts differ.')
  assert.equal(w.work[0].correct, null)
  assert.equal(w.plan.reviews.length, 0)
  assert.equal(aggregate(w.work).independent, 0)
})

test('calling a first question recall or repeating within a day cannot consume the next check', async (t) => {
  const { write, focus, web, advance } = await setup(t)
  const check = async (prompt: string, relatedId?: string) => {
    const question = await write('issue_activity', {
      ...focus,
      title: 'Practice',
      mode: 'recall',
      prompt,
      purpose: 'recall',
      relatedId,
    })
    await write('submit_attempt', {
      id: question.id,
      version: 1,
      answer: 'Compare like with like.',
      help: 'independent',
    })
    return question.id
  }
  const first = await check('What matters when comparing two groups?')
  const due = (await web()).plan.reviews[0]
  assert.equal(due.workId, first)
  advance(2 * 3600000)
  const next = await check('What matters when comparing two neighbourhoods?', first)
  assert.ok((await web()).plan.reviews[0].readyAt! > due.readyAt!)
  advance(25 * 3600000)
  const same = await check('What matters when comparing two neighbourhoods?', next)
  assert.equal((await web()).plan.reviews[0].workId, same)
  advance(25 * 3600000)
  await check('A shop sees more purchases during a holiday. How could you test its display?', same)
  assert.equal((await web()).plan.reviews.length, 0)
})
test('a weighted unfamiliar topic opens with its prerequisite and keeps the learner free to pick another', async (t) => {
  const { a, web, focus, course } = await setup(t)
  const proposal = {
    subjectId: course.id,
    version: course.version,
    objectives: [
      { label: 'Interpreting a comparison', module: 'Critique', weight: 75, prerequisites: [focus.topic] },
    ],
  }
  const { preview } = await a('preview_course_update', { proposal })
  await a('apply_course_update', { operationId: op(), proposal, preview, confirm: true })
  const data = await web()
  assert.equal(data.plan.suggestions[0].topic, 'Interpreting a comparison')
  assert.match(data.plan.suggestions[0].teaching!.first, /Fair comparisons/)
  const selected = await a<{ next: { topic: string } }>('get_study_context', { ...focus, start: 'direct' })
  assert.equal(selected.next.topic, focus.topic)
})

test('a pinned block stays fixed and cannot bring a delayed check forward', async (t) => {
  const { web, focus, write } = await setup(t)
  const task = await write('save_commitment', { ...focus, title: 'Essay', date: '2027-01-13', minutes: 10 })
  const state = await web()
  const readyAt = Date.parse('2027-01-12T16:00:00Z')
  const days = [
    { date: '2027-01-11', minutes: 10 },
    { date: '2027-01-12', minutes: 10 },
  ]
  const pins = [{ ...days[0], commitmentId: task.id }]
  state.plan.reviews = [{ ...focus, workId: op(), date: '2027-01-10', readyAt, reason: 'Rehearsal' }]
  const schedule = { version: 1, days, pins, reviews: [] }
  const week = weekPlan(state, schedule)
  assert.equal(week.days[0].blocks[0].title, 'Essay')
  assert.equal(week.days[1].blocks[0].kind, 'review')
  assert.equal(week.days[1].blocks[0].readyAt, readyAt)
  assert.equal(week.scheduled, 15)
  const changed = weekPlan(state, { ...schedule, days: [{ ...days[0], minutes: 5 }, days[1]] })
  assert.equal(changed.conflicts.length, 1)
  assert.ok(changed.remaining.some((t) => t.id === task.id))
  assert.equal(changed.days[1].blocks.length, 1)
  assert.equal(changed.days[1].blocks[0].kind, 'review')
})
