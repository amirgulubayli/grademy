import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { openLocalDatabase } from '../src/server/local-db'
import { handle } from '../src/server/app'
import type { Workspace, Work, Recommendation } from '../src/domain/types'

const base = process.env.GRADEMY_TEST_ORIGIN || 'https://grademy.test'
const db = openLocalDatabase(':memory:')
const remote = !!process.env.GRADEMY_TEST_ORIGIN
const fetcher = async (url: string | URL | Request, init?: RequestInit) => {
  const request = new Request(url, init)
  if (remote) return fetch(request)
  return handle(request, { db, origin: base, ip: 'tests', staticFile: async () => new Response('') })
}
function browser() {
  let cookie = ''
  async function request(path: string, body?: unknown, status = 200, other: Record<string, string> = {}) {
    const r = await fetcher(base + path, {
      headers: { origin: base, 'X-Grademy': '1', 'Content-Type': 'application/json', cookie, ...other },
      method: body === undefined ? 'GET' : 'POST',
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const data = (await r.json()) as Record<string, unknown>
    assert.equal(r.status, status, path + ' ' + String(data.error ?? ''))
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie')!.split(';')[0]
    assert.match(r.headers.get('cache-control') || '', /no-store/)
    return data
  }
  return {
    request,
    async create() {
      return request('/api/auth/create', { name: 'Sample learner', timezone: 'Europe/London', adult: true })
    },
    async study() {
      return (await request('/api/workspace')) as unknown as Workspace
    },
    async remove() {
      return request('/api/auth/delete', { confirm: 'DELETE' })
    },
  }
}
async function clientFor(key: string, name: string) {
  const c = new Client({ name, version: '1.0.0' })
  const transport = new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
    requestInit: { headers: { Authorization: 'Bearer ' + key } },
    fetch: fetcher as typeof fetch,
  })
  await c.connect(transport)
  return c
}
const op = () => crypto.randomUUID()
test('account, role and origin boundaries, client handover, revocation and deletion', async (t) => {
  const a = browser(),
    b = browser(),
    c = browser()
  const { key } = await a.create()
  t.after(async () => {
    await a.remove()
  })
  await b.create()
  t.after(async () => {
    await b.remove()
  })
  await c.request('/api/auth/key', { key })
  const w = await a.study()
  assert.equal(w.sync?.revision, 0)
  assert.equal(w.sync?.lastStudySave, null)
  await a.request('/api/sync', undefined, 409, { 'X-Grademy-Account': (await b.study()).profile.id })
  await browser().request('/api/sync', undefined, 401)
  assert.equal(w.profile.id, (await c.study()).profile.id)
  assert.equal(w.subjects.length, 0)
  await a.request('/api/profile', w.profile, 403, { origin: 'https://unrelated.test' })
  await a.request('/api/profile', w.profile, 409, { 'X-Grademy-Account': (await b.study()).profile.id })
  await a.request('/api/auth/rotate', {}, 409, { 'X-Grademy-Account': (await b.study()).profile.id })
  await a.request('/api/auth/delete', { confirm: 'DELETE' }, 409, {
    'X-Grademy-Account': (await b.study()).profile.id,
  })
  const createKey = async (label: string, canWrite = true) =>
    String((await a.request('/api/connections/key', { label, canWrite })).key)
  const first = await createKey('Chat one'),
    second = await createKey('Chat two'),
    read = await createKey('Reader', false)
  const x = await clientFor(first, 'one'),
    y = await clientFor(second, 'two'),
    viewer = await clientFor(read, 'reader')
  t.after(async () => {
    await Promise.all([x.close(), y.close(), viewer.close()])
  })
  const tools = await x.listTools()
  assert.ok(tools.tools.some((t) => t.name === 'prepare_paper'))
  assert.ok(!tools.tools.some((t) => t.name === 'correct_result'))
  assert.ok(tools.tools.some((t) => t.name === 'reflect_on_work' && !t.annotations?.readOnlyHint))
  const apps = await x.listResources()
  const practice = apps.resources.find((r) => r.mimeType === 'text/html;profile=mcp-app')
  assert.ok(practice)
  const guide = apps.resources.find((r) => r.uri === 'grademy://guides/teaching')
  assert.ok(guide)
  const resource = await viewer.readResource({ uri: guide.uri })
  assert.ok(
    'text' in resource.contents[0] && resource.contents[0].text.includes('Relearning in a later chat'),
  )
  const widget = await x.readResource({ uri: practice.uri })
  assert.ok('text' in widget.contents[0] && widget.contents[0].text.includes('Opening your question'))
  const call = async (client: Client, name: string, args: Record<string, unknown>, error = false) => {
    const result = await client.callTool({ name, arguments: args })
    if (!!result.isError !== error)
      throw new Error(
        'Unexpected tool result for ' +
          name +
          ': ' +
          (result.isError ? JSON.stringify(result.content).slice(0, 220) : 'expected refusal'),
      )
    return result.structuredContent as Record<string, unknown>
  }
  const setPause = async (value: boolean) => {
    const { id, ...profile } = (await a.study()).profile
    return a.request('/api/profile', {
      ...profile,
      preferences: { ...profile.preferences, pauseSaves: value },
    })
  }
  type LinkStatus = { id: string; label: string; readAt?: number; savedAt?: number }
  const statusOf = async (label: string) =>
    ((await a.request('/api/connections')).keys as LinkStatus[]).find((k) => k.label === label)!
  assert.equal((await statusOf('Chat one')).readAt, undefined)
  // The short public setup prompt leaves planning and save checks to the server.
  const guidance = x.getInstructions() ?? ''
  assert.match(guidance, /get_lesson_plan/)
  assert.match(guidance, /canSave/)
  assert.match(guidance, /receipt/)
  await setPause(true)
  assert.equal((await call(x, 'get_study_context', {})).canSave, false)
  await call(x, 'save_course', { name: 'Private practice', operationId: op() }, true)
  assert.equal((await a.study()).subjects.length, 0)
  assert.ok((await statusOf('Chat one')).readAt)
  assert.ok(!(await statusOf('Chat one')).savedAt)
  assert.ok(!(await statusOf('Chat two')).readAt)
  await setPause(false)
  assert.equal((await call(x, 'get_study_context', {})).canSave, true)
  const course = {
    operationId: op(),
    name: 'Maths',
    topics: ['Differentiation', 'Integration'],
    source: 'Example booklet page 9',
  }
  await call(viewer, 'save_course', course, true)
  assert.equal((await c.request('/api/sync')).revision, 0)
  const saved = await call(x, 'save_course', course)
  assert.deepEqual(await call(x, 'save_course', course), saved)
  await call(x, 'save_course', { ...course, name: 'English' }, true)
  assert.equal((await statusOf('Chat one')).savedAt, saved.savedAt)
  const receipt = await c.request('/api/sync')
  assert.equal(receipt.revision, 1)
  assert.deepEqual(receipt.lastStudySave, { source: 'assistant', action: 'save_course', at: saved.savedAt })
  assert.equal((await b.request('/api/sync')).revision, 0)
  assert.doesNotMatch(JSON.stringify(receipt), /Maths|Integration|Differentiation|Sample|booklet/)
  assert.equal((await c.study()).sync?.revision, receipt.revision)
  const subjectId = saved.id as string
  const focus = await call(x, 'get_study_context', { subjectId, minutes: 15 })
  assert.equal((focus.next as { subjectId: string }).subjectId, subjectId)
  const question = await call(x, 'issue_activity', {
    operationId: op(),
    subjectId,
    topic: 'Differentiation',
    title: 'Gradient',
    mode: 'visual',
    prompt: 'Find the gradient of x² at x=3.',
    solution: '6',
    hint: 'Use the power rule.',
    explanation: 'The derivative 2x gives 6.',
  })
  const activity = question.activity as Work
  assert.ok(activity.id)
  assert.equal((activity as unknown as { answer_key: string }).answer_key, undefined)
  assert.doesNotMatch(JSON.stringify(question), /power rule|derivative 2x/)
  await b.request('/api/work?id=' + activity.id, undefined, 404)
  await b.request(
    '/api/study/submit_attempt',
    { id: activity.id, answer: '6', operationId: op(), version: 1 },
    404,
  )
  assert.equal((await b.study()).work.length, 0)
  const draft = await call(x, 'save_checkpoint', {
    operationId: op(),
    id: activity.id,
    version: 1,
    draft: '2x at 3',
  })
  const resumed = await call(y, 'get_study_context', { subjectId })
  assert.equal((resumed.lastSession as Work).id, activity.id)
  const summary = await call(viewer, 'get_study_brief', { subjectId })
  assert.match(String(summary.markdown), /Gradient.*unfinished/)
  assert.doesNotMatch(String(summary.markdown), /2x at 3|power rule|derivative 2x|Example booklet/)
  const stranger = await clientFor(
    String((await b.request('/api/connections/key', { label: 'Separate', canWrite: false })).key),
    'other',
  )
  try {
    await call(stranger, 'get_study_brief', { subjectId }, true)
  } finally {
    await stranger.close()
  }
  assert.equal((resumed.pending as Work).answer, '2x at 3')
  assert.equal((resumed.pending as Work).prompt, activity.prompt)
  await call(y, 'save_checkpoint', { operationId: op(), id: activity.id, version: 1, draft: 'stale' }, true)
  const hinted = await call(y, 'request_hint', { id: activity.id, operationId: op(), version: draft.version })
  assert.equal(hinted.hint, 'Use the power rule.')
  const afterHint = await call(x, 'get_study_context', { subjectId })
  assert.equal((afterHint.pending as Work).shownHint, hinted.hint)
  assert.doesNotMatch(JSON.stringify(afterHint), /derivative 2x/)
  assert.doesNotMatch(JSON.stringify(await call(viewer, 'get_study_brief', { subjectId })), /power rule/)
  const answer = {
    id: activity.id,
    operationId: op(),
    version: hinted.version,
    answer: '6',
    help: 'independent',
  }
  const mark = await call(y, 'submit_attempt', answer)
  assert.equal(mark.keyMatch, true)
  assert.equal(mark.verified, false)
  assert.equal(mark.correct, null)
  assert.deepEqual(await call(y, 'submit_attempt', answer), mark)
  await call(x, 'submit_attempt', { ...answer, operationId: op() }, true)
  const devices = await c.study()
  assert.equal(devices.work[0].help, 'assisted')
  assert.equal(devices.work[0].correct, null)
  assert.equal(devices.work[0].keyMatch, true)
  assert.equal(devices.work[0].keyOrigin, 'assistant')
  assert.equal(devices.work[0].firstAnswer, '2x at 3')
  const recovered = await call(x, 'get_work', { id: activity.id })
  assert.equal((recovered.activity as Work).answer, '6')
  assert.equal((recovered.activity as Work).shownHint, hinted.hint)
  const before = await call(y, 'get_next_action', {})
  assert.deepEqual(before.suggestions, devices.plan.suggestions)
  const reflect = {
    operationId: op(),
    id: activity.id,
    version: mark.version,
    signal: 'choose',
    step: 'private step · distinguishing the gradient from the value',
  }
  await call(viewer, 'reflect_on_work', reflect, true)
  await setPause(true)
  await call(x, 'reflect_on_work', reflect, true)
  await setPause(false)
  const feedback = await call(x, 'reflect_on_work', reflect)
  assert.deepEqual(await call(x, 'reflect_on_work', reflect), feedback)
  const changed = await c.study()
  assert.equal(changed.sync!.revision, devices.sync!.revision + 1)
  assert.equal(changed.sync!.lastStudySave!.action, 'reflect_on_work')
  assert.equal(changed.work[0].updatedAt, devices.work[0].updatedAt)
  const newChat = await call(y, 'get_study_context', { subjectId, topic: activity.topic })
  assert.deepEqual((newChat.studySummary as { checks: unknown }).checks, {
    total: 1,
    assisted: 1,
    independent: 0,
    independentCorrect: 0,
    unverified: 0,
  })
  assert.doesNotMatch(JSON.stringify(newChat.studySummary), /private|Differentiation|Maths|Chat one/)
  assert.equal((newChat.next as Recommendation).teaching?.method, 'contrast')
  assert.equal((newChat.previousAttempt as Work).reflection?.via, 'assistant')
  assert.equal((newChat.previousAttempt as Work).version, feedback.version)
  assert.doesNotMatch(JSON.stringify(newChat), /private step/)
  assert.equal((newChat.previousAttempt as { reflection: { hasStep: boolean } }).reflection.hasStep, true)
  assert.equal(
    ((await call(y, 'get_work', { id: activity.id })).activity as Work).reflection?.step,
    reflect.step,
  )
  assert.deepEqual((newChat.next as Recommendation).teaching, (await c.study()).plan.suggestions[0].teaching)
  assert.doesNotMatch(
    String((await call(y, 'get_study_brief', { subjectId })).markdown),
    /choose|contrast|reflection|private step/,
  )
  const fromHistory = await c.request('/api/study/reflect_on_work', {
    ...reflect,
    version: feedback.version,
    operationId: op(),
    signal: 'pace',
  })
  const handoff = await call(x, 'get_study_context', { subjectId, topic: activity.topic })
  assert.equal((handoff.next as Recommendation).teaching?.method, 'small-steps')
  const remove = { id: activity.id, operationId: op(), signal: null, version: fromHistory.version }
  await call(x, 'reflect_on_work', remove, true)
  await c.request('/api/study/reflect_on_work', remove)
  assert.deepEqual((await call(y, 'get_next_action', {})).suggestions, before.suggestions)
  // A second assistant may read a released item and link a new attempt. Before
  // submission the timer is visible, but the question and key stay on the paper.
  const paper = await call(x, 'prepare_paper', {
    operationId: op(),
    subjectId,
    title: 'Geometry skills',
    minutes: 10,
    notesAllowed: false,
    source: 'Original test fixture',
    questions: [
      {
        kind: 'number',
        topic: 'Area',
        marks: 1,
        prompt: 'A path covers 5 rows of 3 tiles. How many tiles?',
        key: '15',
        explanation: 'Count three in each of the five rows.',
      },
    ],
  })
  const summaryId = (paper.summary as { id: string; keyOrigin: string }).id
  const item = summaryId + '-0'
  assert.doesNotMatch(JSON.stringify(paper), /five rows|3 tiles/)
  const path = '/api/papers/' + summaryId
  const active = await a.request(path + '/start', {})
  await call(y, 'get_work', { id: item }, true)
  await call(y, 'start_practice', { operationId: op(), subjectId, topic: 'Area', relatedId: item }, true)
  const during = await call(y, 'get_study_context', { subjectId })
  assert.equal((during.activeTimer as { open: string }).open, base + '/app#papers/' + summaryId)
  assert.doesNotMatch(JSON.stringify(during), /five rows|3 tiles|Area/)
  assert.equal(during.next, null)
  assert.equal(during.studySummary, undefined)
  assert.equal((await c.study()).sync?.lastStudySave?.action, 'start_paper')
  assert.deepEqual(
    (await call(y, 'get_next_action', { subjectId, topic: 'Differentiation' })).suggestions,
    [],
  )
  assert.deepEqual((await call(y, 'find_work', { query: 'tiles' })).items, [])
  await a.request(path + '/submit', { version: active.version, current: 0, flags: [false], answers: ['8'] })
  assert.equal((await c.study()).sync?.lastStudySave?.action, 'submit_paper')
  await b.request('/api/work?id=' + item, undefined, 404)
  const released = (await call(y, 'get_work', { id: item })).activity as Work
  assert.match(released.feedback, /five rows/)
  assert.equal(released.answer, '8')
  assert.deepEqual([released.keyOrigin, released.correct, released.keyMatch], ['assistant', null, false])
  const after = await call(y, 'get_study_context', { subjectId })
  assert.equal(after.activeTimer, null)
  assert.equal((after.previousAttempt as Work).id, item)
  const hits = await call(viewer, 'find_work', { subjectId, query: 'tiles' })
  assert.equal((hits.items as Work[])[0].id, item)
  const followUp = { subjectId, topic: 'Area', relatedId: item, operationId: op() }
  await call(viewer, 'start_practice', followUp, true)
  const retry = (await call(y, 'start_practice', followUp)).activity as Work
  assert.equal(retry.relatedId, item)
  assert.notEqual(retry.prompt, released.prompt)
  assert.equal((await call(x, 'get_study_context', { subjectId })).canSave, true)
  const narrowed = await call(x, 'get_study_context', { subjectId, topic: '  INTEGRATION  ' })
  assert.equal((narrowed.next as Work).topic, 'Integration')
  assert.equal(narrowed.pending, null)
  assert.equal(narrowed.lastSession, null)
  await call(x, 'get_study_context', { subjectId, topic: 'Unrelated' }, true)
  const pending = await call(x, 'get_study_context', { subjectId })
  assert.equal((pending.pending as Work).id, retry.id)
  await call(x, 'save_course', {
    id: subjectId,
    version: saved.version,
    operationId: op(),
    goal: 'Check every step.',
  })
  const updated = (await c.study()).subjects[0]
  assert.deepEqual(
    [updated.name, updated.topics, updated.source],
    [course.name, course.topics, course.source],
  )
  const task = await c.request('/api/study/save_commitment', {
    operationId: op(),
    subjectId,
    topic: 'Integration',
    title: 'Hand in problem set',
    date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    minutes: 30,
  })
  const currentTask = await call(viewer, 'get_study_context', { subjectId, topic: 'Integration' })
  assert.equal(currentTask.canSave, false)
  assert.deepEqual((currentTask.studySummary as { tasks: unknown }).tasks, {
    open: 1,
    overdue: 0,
    dueInNextSevenDays: 1,
    plannedMinutesDue: 30,
  })
  assert.equal((currentTask.commitments as { id: string }[])[0].id, task.id)
  const connections = await a.request('/api/connections')
  assert.ok(!(await statusOf('Reader')).savedAt)
  assert.equal((await statusOf('Chat two')).savedAt, retry.createdAt)
  const id = (connections.keys as { id: string; label: string }[]).find((k) => k.label === 'Chat two')!.id
  await a.request('/api/connections/revoke', { type: 'key', id })
  const denied = await fetcher(base + '/mcp', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + second, 'Content-Type': 'application/json' },
    body: '{}',
  })
  assert.equal(denied.status, 401)
  const studentExport = await a.request('/api/export')
  assert.doesNotMatch(
    JSON.stringify(studentExport),
    /recovery_hash|token_hash|credential_id|answer_key|grant:/,
  )
  assert.equal((studentExport.work as Work[]).length, 2)
  assert.equal((studentExport.papers as Work[])[0].id, item)
  await c.request('/api/auth/logout', {})
  await c.request('/api/workspace', undefined, 401)
})

test('one submission wins across tabs and disabled analytics stay empty', { skip: remote }, async () => {
  const a = browser()
  await a.create()
  const course = await a.request('/api/study/save_course', { operationId: op(), name: 'Physics' })
  const item = await a.request('/api/study/start_practice', {
    operationId: op(),
    subjectId: course.id,
    topic: 'Moments',
  })
  const outcomes = await Promise.allSettled(
    ['1', '2'].map((answer) =>
      a.request('/api/study/submit_attempt', {
        operationId: op(),
        version: 1,
        id: item.id,
        answer,
        help: 'independent',
      }),
    ),
  )
  assert.equal(outcomes.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await a.study()).work.length, 1)
  await a.request('/api/analytics', { event: 'check_complete' })
  assert.equal((await db.prepare('SELECT * FROM counters').all()).results.length, 0)
  await a.remove()
  await a.request('/api/workspace', undefined, 401)
  assert.equal((await db.prepare('SELECT * FROM work').all()).results.length, 0)
})

function redeem(pass: Record<string, unknown>, headers: Record<string, string> = {}, query = '') {
  return fetcher(base + '/api/study-pass' + query, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ id: pass.id, phrase: pass.phrase }),
  })
}

test('One-time passes serve only the reviewed subject, once, and never grant MCP access', async (t) => {
  const a = browser(),
    b = browser()
  await a.create()
  t.after(() => a.remove().then(() => {}))
  await b.create()
  t.after(() => b.remove().then(() => {}))
  const { id } = await a.request('/api/study/save_course', {
    operationId: op(),
    name: 'Physics',
    topics: ['Moments'],
    source: 'https://example.org/private',
  })
  await a.request('/api/study/save_course', { operationId: op(), name: 'Another course' })
  const brief = '/api/connections/brief?subjectId=' + id
  const { markdown } = await a.request(brief)
  assert.match(String(markdown), /Moments/)
  assert.doesNotMatch(String(markdown), /Another course|private|Sample learner|https:/)
  await b.request(brief, undefined, 404)
  const chosen = { subjectId: id, preview: markdown }
  await b.request('/api/connections/pass', chosen, 404)
  await a.request('/api/connections/pass', { ...chosen, preview: 'different' }, 409)
  const first = await a.request('/api/connections/pass', chosen)
  assert.match(String(first.phrase), /^[a-z]{4}( [a-z]{4}){5}$/)
  const state = JSON.stringify((await a.request('/api/connections')).pass)
  assert.ok(!state.includes(String(first.phrase)) && !state.includes('hash'))
  await a.request('/api/connections/pass', chosen, 409)
  const next = await a.request('/api/connections/pass', { ...chosen, replace: first.id })
  assert.equal((await redeem(first)).status, 410)
  assert.equal((await redeem(next, {}, '?other=1')).status, 400)
  assert.equal((await redeem(next, { origin: 'https://elsewhere.example' })).status, 403)
  assert.equal((await redeem(next, { authorization: 'Bearer unrelated' })).status, 400)
  const bad = { ...next, phrase: 'xxxx xxxx xxxx xxxx xxxx xxxx' }
  assert.equal((await redeem(bad)).status, 410)
  const unrelated = await fetcher(base + '/mcp', { headers: { Authorization: 'Bearer ' + String(next.id) } })
  assert.equal(unrelated.status, 401)
  await b.request('/api/connections/revoke', { type: 'pass', id: next.id })
  const claims = await Promise.all([redeem(next), redeem(next)])
  assert.deepEqual(claims.map((r) => r.status).sort(), [200, 410])
  const once = claims.find((r) => r.ok)!
  assert.match(once.headers.get('Cache-Control') || '', /no-store/)
  assert.deepEqual(await once.json(), { markdown, format: 'text/markdown' })
  assert.equal((await a.request('/api/connections/pass')).pass, null)
  const revoke = await a.request('/api/connections/pass', chosen)
  await a.request('/api/connections/revoke', { type: 'pass', id: revoke.id })
  assert.equal((await redeem(revoke)).status, 410)
  const changed = await a.request('/api/connections/pass', chosen)
  await a.request('/api/study/start_practice', { operationId: op(), subjectId: id, topic: 'Moments' })
  const outdated = await redeem(changed)
  assert.equal(outdated.status, 410)
  assert.ok(!(await outdated.text()).includes('Moments'))
})

test(
  'Pass expiry, removal and replacement keys enforce account boundaries and preserve read-only scope',
  { skip: remote },
  async (t) => {
    const a = browser(),
      b = browser()
    await a.create()
    await b.create()
    t.after(() => b.remove().then(() => {}))
    const { id } = await a.request('/api/study/save_course', { operationId: op(), name: 'Physics' })
    const brief = await a.request('/api/connections/brief?subjectId=' + id)
    const chosen = { subjectId: id, preview: brief.markdown }
    const pass = await a.request('/api/connections/pass', chosen)
    const row = await db.prepare('SELECT * FROM study_passes WHERE id=?').bind(pass.id).first()
    assert.ok(row && !JSON.stringify(row).includes(String(pass.phrase)))
    assert.ok(!JSON.stringify(row).includes('Physics'))
    await db.prepare('UPDATE study_passes SET expires_at=0 WHERE id=?').bind(pass.id).run()
    assert.equal((await redeem(pass)).status, 410)
    const key = await a.request('/api/connections/key', { label: 'Reader', canWrite: false })
    const first = ((await a.request('/api/connections')).keys as { id: string }[])[0].id
    await b.request('/api/connections/rotate', { id: first }, 409)
    const newKey = await a.request('/api/connections/rotate', { id: first })
    await a.request('/api/connections/rotate', { id: first }, 409)
    assert.equal(
      (await fetcher(base + '/mcp', { headers: { Authorization: 'Bearer ' + key.key } })).status,
      401,
    )
    const reader = await clientFor(String(newKey.key), 'Reader')
    const firstRead = await reader.callTool({ name: 'get_study_context', arguments: {} })
    assert.equal((firstRead.structuredContent as { canSave: boolean }).canSave, false)
    await reader.close()
    const last = await a.request('/api/connections/pass', chosen)
    await a.remove()
    assert.equal((await redeem(last)).status, 410)
  },
)

function connectedTutor(t: TestContext) {
  return async (account: ReturnType<typeof browser>, label: string, canWrite = true) => {
    const key = await account.request('/api/connections/key', { label, canWrite })
    const client = await clientFor(String(key.key), label)
    t.after(() => client.close())
    return async <T = Record<string, unknown>>(
      name: string,
      input: Record<string, unknown>,
      denied = false,
    ) => {
      const result = await client.callTool({ name, arguments: input })
      assert.equal(
        Boolean(result.isError),
        denied,
        name + (result.isError ? ' ' + JSON.stringify(result.content).slice(0, 200) : ''),
      )
      return result.structuredContent as T
    }
  }
}

test('MCP clients and dashboard share the lesson focus, approved goals, draft and guided revision', async (t) => {
  const web = browser()
  await web.create()
  t.after(() => web.remove().then(() => {}))
  const connect = connectedTutor(t)
  const first = await connect(web, 'Learner chat'),
    second = await connect(web, 'Tutor chat'),
    reader = await connect(web, 'Private practice', false)
  const course = {
    operationId: op(),
    name: 'Español',
    goal: 'Handle a café order in Spanish. Use English when I ask for help.',
    topics: ['Baking terms', 'Order in a café', 'Read a menu'],
    approach: 'language',
    coreTopics: ['Order in a café'],
  }
  const { id: subjectId } = await first<{ id: string }>('save_course', course)
  const scope = { subjectId, topic: course.topics[1] }
  const context = await second<{ next: Recommendation; opening: { instruction: string } }>(
    'get_study_context',
    { subjectId, start: 'go' },
  )
  const { next } = context
  assert.equal(next.topic, scope.topic)
  assert.equal(next.practice?.languageFocus, 'interaction')
  assert.equal(context.opening.instruction, next.teaching?.first)
  assert.equal(next.decisionId, (await web.study()).plan.suggestions[0].decisionId)
  const check = await reader('get_lesson_plan', scope)
  assert.equal(check.canSave, false)
  assert.equal(check.first, next.teaching?.first)
  const item = {
    ...scope,
    operationId: op(),
    mode: 'practice',
    title: 'Two drinks',
    prompt: 'Place your order.',
    languageFocus: 'interaction',
    criteria: ['Clear request', 'Plural agreement'],
  }
  await reader('issue_activity', item, true)
  const q = await first<{ id: string }>('issue_activity', item)
  await first('request_hint', { id: q.id, version: 1, operationId: op(), draft: 'Quiero dos café.' })
  const state = await second<{ pending: Work }>('get_study_context', scope)
  assert.equal(state.pending.answer, 'Quiero dos café.')
  assert.equal(state.pending.help, 'assisted')
  assert.equal(state.pending.details?.languageFocus, 'interaction')
  const submission = await second('submit_attempt', {
    id: q.id,
    version: 2,
    operationId: op(),
    answer: 'Quiero dos cafés.',
    help: 'independent',
  })
  assert.match(JSON.stringify(submission.review), /quantities agree/)
  assert.equal(submission.verified, false)
  const assessment = {
    id: q.id,
    version: 3,
    feedback: 'Check the plural.',
    correct: true,
    evaluation: [
      { criterion: 'Clear request', result: 'met', evidence: 'Quiero' },
      { criterion: 'Plural agreement', result: 'unclear', evidence: 'dos cafés' },
    ],
  }
  await second('propose_assessment', { ...assessment, operationId: op() }, true)
  await second('propose_assessment', {
    ...assessment,
    operationId: op(),
    feedback: 'The number and noun agree.',
    evaluation: [assessment.evaluation[0], { ...assessment.evaluation[1], result: 'met' }],
  })
  const data = await web.study()
  assert.equal(data.work[0].firstAnswer, 'Quiero dos café.')
  assert.equal(data.work[0].help, 'assisted')
  assert.equal(data.work[0].marker, 'model')
  assert.equal(data.plan.objectives.find((o) => o.topic === scope.topic)?.stage, 'practise')
  const resumed = await first<{ next: Recommendation }>('get_study_context', scope)
  assert.equal(resumed.next.workId, q.id)
  assert.equal(resumed.next.practice?.languageFocus, 'interaction')
  assert.match(resumed.next.reason, /help/i)
})

test('a real MCP transport carries a reviewed source, draft, week and scoped feedback across two connections', async (t) => {
  const web = browser(),
    stranger = browser()
  await web.create()
  t.after(() => web.remove().then(() => {}))
  await stranger.create()
  t.after(() => stranger.remove().then(() => {}))
  const connect = connectedTutor(t)
  const first = await connect(web, 'First tutor'),
    second = await connect(web, 'Another tutor'),
    other = await connect(stranger, 'Separate account')
  const topic = 'Compare audiences'
  const course = await first<{ id: string }>('save_course', {
    operationId: op(),
    name: 'Service design',
    topics: [topic],
  })
  const subjectId = course.id
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(new Date())
  const proposal = {
    subjectId,
    version: 1,
    objectives: [{ label: topic, weight: 40, module: 'Experiments' }],
    sources: [
      {
        origin: 'material',
        title: 'Design studio',
        location: 'Slide 6',
        topics: [topic],
        excerpt: 'Only returning visitors saw B.',
      },
    ],
    tasks: [{ title: 'Write a critique', date, minutes: 40, topic }],
  }
  const review = await first('preview_course_update', { proposal })
  assert.equal((await web.study()).commitments.length, 0)
  const approved = { confirm: true, operationId: op(), proposal, preview: review.preview }
  const receipt = await first('apply_course_update', approved)
  assert.deepEqual(await second('apply_course_update', approved), receipt)
  const current = await web.study()
  assert.equal(current.commitments.length, 1)
  const sourceId = current.subjects[0].materials![0].id
  await other('read_course_section', { subjectId, sourceId }, true)
  const page = await second('read_course_section', { subjectId, sourceId })
  assert.match(JSON.stringify(page), /returning visitors/)
  assert.doesNotMatch(JSON.stringify(await second('get_study_brief', { subjectId })), /returning visitors/)
  const edit = {
    operationId: op(),
    version: 0,
    confirm: true,
    days: [{ date, minutes: 15 }],
    pins: [{ commitmentId: current.commitments[0].id, date, minutes: 15 }],
  }
  const week = await first('save_week_plan', edit)
  assert.deepEqual(await first('save_week_plan', edit), week)
  assert.equal((await second('get_week_plan', {})).unscheduled, 25)
  assert.doesNotMatch(JSON.stringify(await other('get_week_plan', {})), /critique/)
  const focus = { subjectId, topic }
  const lesson = await second('get_lesson_plan', { ...focus, task: 'critique', material: 'readable' })
  assert.equal(lesson.task, 'critique')
  const issued = await first<{ id: string }>('issue_activity', {
    ...focus,
    sourceId,
    title: 'Compare groups',
    prompt: 'Should we switch to B?',
    mode: 'practice',
    task: 'critique',
    criteria: ['Identify the mismatch'],
    operationId: op(),
  })
  const ref = { id: issued.id }
  const checkpoint = await first('save_checkpoint', {
    ...ref,
    version: 1,
    operationId: op(),
    draft: 'The groups differ.',
  })
  await other('get_work', ref, true)
  const resumed = await second<{ pending: Work }>('get_study_context', focus)
  assert.equal(resumed.pending.answer, 'The groups differ.')
  assert.equal(resumed.pending.details?.sourceId, sourceId)
  const response = await second('submit_attempt', {
    ...ref,
    version: checkpoint.version,
    operationId: op(),
    answer: 'Returning visitors differ from new visitors.',
    help: 'independent',
  })
  await first('propose_assessment', {
    ...ref,
    version: response.version,
    operationId: op(),
    correct: null,
    feedback: 'Check the alternative.',
    evaluation: [
      { criterion: 'Identify the mismatch', result: 'met', evidence: 'Distinguishes returning visitors.' },
    ],
  })
  const after = await web.study()
  assert.equal(after.work[0].firstAnswer, 'The groups differ.')
  assert.equal(after.work[0].correct, null)
  assert.equal(after.plan.reviews.length, 1)
  const check = await first<{ id: string }>('issue_calculation', {
    ...focus,
    title: 'Compare totals',
    mode: 'practice',
    operationId: op(),
    calculation: {
      operation: 'difference',
      rows: [
        { label: 'A', value: 20 },
        { label: 'B', value: 30 },
      ],
    },
  })
  const scored = await second('submit_attempt', {
    id: check.id,
    version: 1,
    operationId: op(),
    answer: '10',
    help: 'independent',
  })
  assert.equal(scored.verified, true)
  assert.equal(scored.independent, true)
  const backup = await web.request('/api/export')
  assert.match(JSON.stringify(backup), /Design studio/)
  assert.doesNotMatch(JSON.stringify(backup), /answer_key|token_hash|recovery_hash/)
  await stranger.request('/api/import', { backup, confirm: false })
  assert.equal((await stranger.study()).subjects.length, 0)
  await stranger.request('/api/import', { backup, confirm: true })
  assert.ok((await stranger.study()).work.every((w) => w.kind === 'note' && w.keyOrigin === 'imported'))
})

test('G17 · two MCP clients share a placement checkpoint, an assessment and timed effort across the browser and D1 transport', async (t) => {
  const web = browser()
  await web.create()
  t.after(() => web.remove().then(() => {}))
  const connect = connectedTutor(t)
  const author = await connect(web, 'Text-only client')
  const second = await connect(web, 'Second client')
  const reader = await connect(web, 'Read-only client', false)
  const topic = 'Research design'
  const { id: subjectId } = await author<{ id: string }>('save_course', {
    operationId: op(),
    name: 'Field methods',
    topics: [topic, 'Sampling'],
  })
  const focus = { subjectId, topic, minutes: 5 }
  const baseline = await web.study()
  const direct = await reader<{ canSave: boolean; opening: { action: string } }>('get_study_context', {
    ...focus,
    start: 'direct',
  })
  assert.equal(direct.opening.action, 'teach')
  assert.equal(direct.canSave, false)
  const start = {
    operationId: op(),
    subjectId,
    subjectVersion: 1,
    version: 0,
    action: 'start',
    confirm: true,
    session: { topic, route: 'survey', minutes: 15, limit: 4, scope: [topic, 'Sampling'] },
  }
  await reader('save_placement', start, true)
  assert.equal((await web.study()).sync?.revision, baseline.sync?.revision)
  const receipt = await author('save_placement', start)
  assert.deepEqual(await second('save_placement', start), receipt)
  const placement = await reader<{ move: { minutes: number } }>('get_placement', focus)
  assert.equal(placement.move.minutes, 5)
  const { id } = await author<{ id: string }>('issue_activity', {
    subjectId,
    topic,
    operationId: op(),
    placementVersion: 1,
    mode: 'practice',
    title: 'Field comparison',
    prompt: 'How could we make the sites comparable?',
    criterion: 'Identify one variable to control',
  })
  const saved = await author('save_checkpoint', {
    operationId: op(),
    id,
    version: 1,
    draft: 'Measure at the same time of day.',
  })
  const resumed = await second<{ pending: Work }>('get_study_context', { subjectId, topic })
  assert.equal(resumed.pending.answer, 'Measure at the same time of day.')
  assert.equal(resumed.pending.version, saved.version)
  assert.equal((await web.study()).work.find((item) => item.id === id)?.firstAnswer, resumed.pending.answer)
  // Future dates are explicit, so this test has no dependence on a school day or time of day.
  const date = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
  const change = {
    rules: [{ kind: 'free', date: date(2), start: '16:00', end: '16:30', repeat: 'daily', until: date(5) }],
    assessment: {
      subjectId,
      title: 'Field study',
      type: 'exam',
      topics: [topic, 'Sampling'],
      minutes: 120,
      dueDate: date(6),
      dueTime: '09:00',
      allowed: 'Closed book',
      mockMinutes: 30,
    },
  }
  const proposal = { version: 0, change }
  const preview = await author('preview_academic_plan', proposal)
  assert.equal(preview.canApply, true)
  assert.equal((await web.study()).academic?.assessments.length, 0)
  const approved = { ...proposal, operationId: op(), confirm: true, previewId: preview.previewId }
  await second('apply_academic_plan', approved)
  const data = await web.study()
  const assessmentId = data.academic!.assessments[0].id
  assert.equal(
    data.academic?.blocks.reduce((sum, a) => sum + a.minutes, 0),
    120,
  )
  assert.equal(data.effort?.entries.length, 0)
  const plan = await reader('get_paper_plan', { subjectId, purpose: 'mock', assessmentId })
  assert.equal(plan.minutes, 30)
  assert.equal(plan.paperKind, 'original')
  const report = { operationId: op(), version: 0, action: 'report', assessmentId, subjectId, minutes: 12 }
  await reader('save_effort', report, true)
  const logged = await author('save_effort', report)
  assert.deepEqual(await second('save_effort', report), logged)
  const after = await web.study()
  assert.equal(after.academic?.assessments[0].remaining, 120)
  assert.deepEqual(
    after.effort?.entries.map((i) => i.minutes),
    [12],
  )
  const { markdown } = await reader('get_study_brief', { subjectId })
  assert.match(String(markdown), /Field methods/)
  assert.doesNotMatch(String(markdown), /Bearer |sign-in key|private_key|session_token/i)
})
