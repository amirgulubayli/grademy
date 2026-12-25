import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('Study time, a personalised check and a criterion-level repair stay in sync across narrow and wide screens', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, errors, cleanup, button } = await visit(browser, 360, 810)
  page.setDefaultTimeout(30000)
  page.setDefaultNavigationTimeout(60000)
  const dialog = page.getByRole('dialog')
  const shot = async (name) => {
    await fits(page, name)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/tutor-' + name + '.png', animations: 'disabled' })
  }
  const waitFor = async (check, message) =>
    expect.poll(async () => check(await api('/api/workspace')), { timeout: 20000, message }).toBeTruthy()
  const run = async (name) => {
    const b = button(name)
    await expect(b).toBeEnabled({ timeout: 20000 })
    await b.focus()
    await b.press('Enter')
  }
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
    const { id: subjectId } = await api('/api/study/save_course', {
      name: 'Environmental history',
      topics: ['Evidence from oral histories', 'Reading maps'],
      operationId: crypto.randomUUID(),
    })
    await page.goto('/app#progress')
    await button('Study timer and time log').waitFor()
    await shot('progress-mobile')
    await run('Study timer and time log')
    await dialog.getByLabel('Minutes studied').fill('14')
    await button('Log study time').click()
    await dialog.getByText('Recent time', { exact: true }).waitFor()
    await shot('time-mobile')
    await run('Correct time')
    await dialog.getByLabel('Minutes studied').fill('11')
    await run('Save corrected time')
    await waitFor(
      (w) => w.effort.entries.length === 1 && w.effort.entries[0].minutes === 11,
      'Correction replaces one entry',
    )
    await run('Start timer')
    await run('Pause timer')
    await waitFor((w) => w.effort.running && w.effort.running.activeSince === undefined, 'Paused on server')
    await page.reload()
    await run(/Paused ·/)
    await run('Resume timer')
    await button('Pause timer').waitFor()
    await run('Discard timer')
    await run('Confirm discard')
    await dialog.getByText('Timer discarded.', { exact: true }).waitFor()
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 1366, height: 900 })
    await page.goto('/app#progress')
    await button('Study timer and time log').waitFor()
    await shot('progress-wide')
    await page.goto('/app#papers')
    const panel = page.locator('.gp-personal')
    const menu = panel.getByText('Personalised test', { exact: true })
    await menu.click()
    await panel.getByLabel('Questions', { exact: true }).fill('1')
    await panel.getByLabel('Minutes', { exact: true }).fill('5')
    await run('Preview test plan')
    await button('Copy test prompt').waitFor()
    await run('Copy test prompt')
    const text = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(text, /Evidence from oral histories/)
    assert.ok(!text.includes(subjectId))
    await shot('personal-plan-wide')
    await run('Prepare written practice')
    await run('Start timer')
    const answer = 'An interviewer’s wording could change which parts of a story were retold.'
    await page.getByLabel('Your answer', { exact: true }).fill(answer)
    const path = new URL(page.url()).hash.slice('#papers/'.length)
    const endpoint = '/api/papers/' + path
    await expect.poll(async () => (await api(endpoint)).answers[0], { timeout: 15000 }).toBe(answer)
    const paper = await api(endpoint)
    assert.ok(!paper.questions[0].result)
    await page.reload()
    await expect(page.getByRole('textbox', { name: /Your answer/ })).toHaveValue(answer, { timeout: 20000 })
    assert.equal((await api(endpoint)).deadline, paper.deadline)
    await page.goto('/app#progress')
    await page.getByRole('link', { name: 'Return to paper' }).click()
    await expect(page.getByRole('textbox', { name: /Your answer/ })).toHaveValue(answer, { timeout: 20000 })
    page.once('dialog', (d) => d.accept())
    await button(/Submit paper|Submit answers|Submit and finish/i).click()
    await page.getByText('Review my response', { exact: true }).click()
    await page.getByRole('combobox', { name: 'My assessment' }).selectOption('revise')
    await page
      .getByLabel('Evidence from my answer')
      .fill('I identified a risk but gave no example of a leading question.')
    await page.getByLabel('What to try next (optional)').fill('Contrast a leading and a neutral question.')
    await run('Save self-review')
    await page.getByText(/Self-review · Revise · Provisional/).waitFor()
    await waitFor(
      (w) => w.work.some((a) => a.paperId === path && a.marker === 'self' && a.correct === null),
      'Self-review remains provisional',
    )
    await page.setViewportSize({ width: 320, height: 720 })
    await shot('review-small')
    await page.goto('/app#papers')
    await menu.click()
    await panel.getByLabel('What to check').selectOption('repair')
    await run('Preview test plan')
    await panel.getByText(/One missed criterion/).waitFor()
    await shot('repair-small')
    await run('Prepare written practice')
    await button('Start timer').waitFor()
    assert.equal((await api('/api/papers')).length, 2)
    assert.equal((await api('/api/workspace')).effort.entries.length, 1)
    assert.deepEqual(errors, [])
  } catch (error) {
    if (process.env.GRADEMY_CAPTURE === '1')
      await page
        .screenshot({ path: 'test-results/tutor-failure.png', animations: 'disabled' })
        .catch(() => {})
    throw error
  } finally {
    await cleanup()
  }
})
