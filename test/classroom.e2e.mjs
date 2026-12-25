import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('teacher returns a criterion, student practises privately on a phone and a later revision keeps its source', async (t) => {
  const browser = await openBrowser(t)
  const teacher = await visit(browser, 1366, 880)
  const student = await visit(browser, 360, 790)
  const sharing = '/api/sharing'
  const op = () => crypto.randomUUID()
  const topic = 'Read a comparison'
  const goal = 'Choose one detail from each passage'
  const saved = 'Paused at the second paragraph'
  const feedback = 'Include a contrast from the second passage.'
  const snapshot = async (page, label) => {
    await fits(page, label)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + label + '.png', animations: 'disabled' })
  }
  try {
    for (const [seat, role] of [
      [teacher, 'teacher'],
      [student, 'student'],
    ]) {
      await seat.api('/api/auth/create', {
        role,
        name: 'Alex Sample',
        timezone: 'Europe/London',
        adult: true,
      })
    }
    const { id: subjectId } = await student.api('/api/study/save_course', {
      operationId: op(),
      name: 'History',
      topics: [topic, 'Evaluate sources'],
    })
    await student.api('/api/study/save_course', { operationId: op(), name: 'Media', topics: [topic] })
    await student.api('/api/placement', {
      action: 'start',
      operationId: op(),
      subjectId,
      subjectVersion: 1,
      version: 0,
      session: { topic, route: 'teach', step: saved },
      confirm: true,
    })
    await teacher.api(sharing, { action: 'create', name: 'Seminar' })
    const { id: target } = (await teacher.api(sharing)).rooms[0]
    const invite = { scope: 'class', target }
    const preview = await teacher.api(sharing, { action: 'preview', ...invite })
    const { id, token } = await teacher.api(sharing, { action: 'invite', ...invite, ...preview, days: 7 })
    await student.api(sharing, { action: 'claim', token })
    const { claimant } = (await teacher.api(sharing)).links[0]
    await teacher.api(sharing, { action: 'approve', id, claimant })
    await teacher.api(sharing, {
      action: 'assign',
      id: target,
      topic,
      question: 'Which passage makes the stronger case?',
      due: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    })
    await student.page.goto('/app#sharing')
    await teacher.page.goto('/app#assignments')
    const count = (name) => teacher.page.locator('.sh-review dl div').filter({ hasText: name }).locator('dd')
    await expect(count('Missing')).toHaveText('1')
    const answer = student.page.getByLabel(/Only this response/)
    await answer.fill('The first passage has more examples.')
    await student.button('Submit answer').click()
    await student.page.getByText('Awaiting review', { exact: true }).waitFor()
    await teacher.button('Refresh').click()
    await expect(count('Awaiting review')).toHaveText('1')
    await teacher.page.getByLabel('Feedback for Alex Sample').fill(feedback)
    await teacher.page.getByText('Review a criterion', { exact: true }).click()
    await teacher.page.getByLabel('Criterion', { exact: true }).fill('Back up both points')
    await teacher.page.getByLabel('Judgement').selectOption('revise')
    await teacher.button('Publish feedback').click()
    await expect(teacher.page.locator('.sh-criterion')).toContainText('1 of 1 reviewed submissions')
    await snapshot(teacher.page, 'classroom-teacher')
    await student.button('Refresh').click()
    await expect(student.page.locator('.sh-answer')).toContainText(feedback)
    await student.page.getByText('Practise this privately', { exact: true }).click()
    await student.page.getByLabel('Practice subject').selectOption(subjectId)
    await student.page.getByLabel('Practice topic').selectOption(topic)
    await student.page.getByLabel('Next step in your own words').fill(goal)
    await expect(student.button('Use in my next lesson')).toBeEnabled()
    assert.deepEqual((await student.api(sharing)).goals, [])
    await snapshot(student.page, 'classroom-approval')
    await student.button('Use in my next lesson').focus()
    await student.page.keyboard.press('Enter')
    await student.link('Open my lesson →').waitFor()
    assert.equal((await teacher.api(sharing)).submissions.length, 1)
    assert.doesNotMatch(JSON.stringify(await teacher.api(sharing)), new RegExp([goal, saved].join('|')))
    await student.link('Open my lesson →').click()
    const panel = student.page.locator('.placement-panel')
    await panel.getByText('Starting point and lesson progress', { exact: true }).click()
    await expect(panel).toContainText(goal)
    await expect(panel).toContainText(saved)
    await student.button('Copy practice prompt').click()
    const prompt = await student.page.evaluate(() => navigator.clipboard.readText())
    assert.match(prompt, new RegExp(goal))
    assert.doesNotMatch(prompt, /Alex Sample|Include a contrast|Back up both|Seminar|Paused at/)
    await student.link('Review source or clear goal').click()
    await expect(student.page.locator('.sh-answer')).toBeFocused()
    await student.page.setViewportSize({ width: 320, height: 700 })
    await snapshot(student.page, 'classroom-source')
    await answer.fill('The first passage supplies measurements. The second relies on a recollection.')
    await student.button('Submit revision').click()
    await student.page.getByText('Awaiting review', { exact: true }).waitFor()
    await expect(student.page.locator('.sh-goal')).toContainText('Based on attempt 1')
    await teacher.button('Refresh').click()
    await expect(count('Awaiting review')).toHaveText('1')
    await expect(teacher.page.locator('.sh-criterion')).toHaveCount(0)
    await student.button('Clear practice goal').click()
    await expect(student.button('Clear practice goal')).toHaveCount(0)
    assert.equal((await student.api('/api/workspace')).placements[0].session.step, saved)
    await teacher.api(sharing, { action: 'revoke', id })
    await student.page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(student.page.locator('.sh-answer')).toHaveCount(0)
    await expect(
      student.page.getByText('This review is no longer available.', { exact: false }),
    ).toBeVisible()
    assert.deepEqual(teacher.errors, [])
    assert.deepEqual(student.errors, [])
  } finally {
    await Promise.all([student.cleanup(), teacher.cleanup()])
  }
})
