import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect } from '@playwright/test'
import { fits, origin, openBrowser, visit } from './browser-kit.mjs'

test('A programme travels across two connections and only the authorised one can log lesson notes', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, cleanup, errors } = await visit(browser, 390, 844)
  const clients = []
  async function connect(label) {
    const { key } = await api('/api/connections/key', { label, canWrite: true })
    const client = new Client({ name: label, version: '1.0.0' })
    clients.push(client)
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + key } },
      }),
    )
    return async (name, args = {}) => {
      const result = await client.callTool({ name, arguments: args })
      assert.ok(!result.isError, name + ' failed')
      return result.structuredContent
    }
  }
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
    await page.goto('/app#progress')
    await page.getByRole('button', { name: 'Use Moodle', exact: true }).click()
    await page.getByText('Import a Moodle course', { exact: true }).click()
    await expect(
      page.getByText(/Your school can enable course imports|Only use a web service token/),
    ).toBeVisible()
    await fits(page, 'first course')
    await page.keyboard.press('Escape')
    const a = await connect('First tutor'),
      b = await connect('Second tutor')
    assert.equal((await a('get_study_context', { planning: true })).opening.action, 'review-modules')
    const proposal = {
      profile: { examWindow: 'April' },
      modules: [
        { name: 'Fieldwork', objectives: [{ label: 'Maps' }] },
        { name: 'Surveying', prerequisites: ['Fieldwork'], objectives: [{ label: 'Bearings' }] },
      ],
    }
    const { preview } = await a('preview_onboarding', { proposal })
    const saved = await a('apply_onboarding', {
      proposal,
      preview,
      operationId: crypto.randomUUID(),
      confirm: true,
    })
    assert.equal(saved.created.length, 2)
    assert.match(saved.next, /present_question/)
    const plan = await a('get_lesson_plan', { subjectId: saved.created[0].subjectId, topic: 'Maps' })
    assert.match(plan.lessonDirection, /present_question/)
    const first = await a('present_question', {
      topic: 'Maps',
      prompt: 'Which scale shows more detail?',
      choices: ['1:500', '1:5000'],
    })
    assert.equal(first.question.choices.length, 2)
    assert.equal((await api('/api/workspace')).work.length, 0)
    const scope = { subjectId: saved.created[0].subjectId, topic: 'Maps' }
    const skills = ['Compare two map scales', 'Convert map distances']
    const lesson = await a('get_lesson_plan', { ...scope, skills })
    assert.equal(lesson.skillPlan.skills.length, 2)
    await a('record_skill_check', {
      ...scope,
      skills,
      skill: skills[0],
      version: 0,
      operationId: crypto.randomUUID(),
      confirm: true,
      question: 'Compare two scales',
      check: 'diagnostic',
      help: 'independent',
      outcome: 'correct',
    })
    assert.equal((await b('get_study_context', scope)).skillFocus.version, 1)
    const next = await b('get_study_context', { planning: true })
    assert.equal(next.recovery.moduleCount, 2)
    assert.equal(next.recovery.subjectsWithDate, 0)
    const { keys } = await api('/api/connections')
    const id = keys.find((k) => k.label === 'First tutor').id
    await api('/api/connections/session-consent', { type: 'key', id, action: 'start' })
    const { routineLogging } = await a('get_study_context')
    const subjectId = saved.created[0].subjectId
    const note = await a('log_lesson', {
      sessionId: routineLogging.sessionId,
      operationId: crypto.randomUUID(),
      subjectId,
      topic: 'Maps',
      mode: 'visual',
      prompt: 'Compared two map scales.',
      next: 'Try a fresh scale.',
    })
    const back = await b('get_study_context', { subjectId, topic: 'Maps' })
    assert.equal(back.routineLogging, null)
    assert.ok(back.revision > next.revision)
    assert.equal((await b('get_work', { id: note.id })).activity.next, 'Try a fresh scale.')
    // Return to the already open dashboard after studying in a different client.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.getByText(/1 of 2 skills checked/).click({ timeout: 20000 })
    await expect(page.getByText('Compare two map scales', { exact: true })).toBeVisible()
    await fits(page, 'skill progress')
    await page.locator('#academic-plan').click({ timeout: 20000 })
    await page.getByText('Import a Moodle course', { exact: true }).click()
    await page.getByText(/Moodle and university calendars/).click()
    await fits(page, 'calendar sources')
    await page.setViewportSize({ width: 1280, height: 840 })
    await fits(page, 'desktop calendar sources')
    assert.deepEqual(errors, [])
  } finally {
    await Promise.allSettled(clients.map((c) => c.close()))
    await cleanup()
  }
})
