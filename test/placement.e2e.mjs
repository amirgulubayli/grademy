import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('class position, optional placement, a skipped draft and a later resume survive changing devices and layouts', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, errors, cleanup, button, link } = await visit(browser, 360, 790)
  const panel = page.locator('.placement-panel')
  const dialog = page.getByRole('dialog')
  const toggle = async () => {
    await panel.getByText('Starting point and lesson progress', { exact: true }).focus()
    await page.keyboard.press('Enter')
  }
  const shot = async (label) => {
    await fits(page, label)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + label + '.png', animations: 'disabled' })
  }
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'Europe/London', adult: true })
    const { id } = await api('/api/study/save_course', {
      name: 'Research design',
      operationId: crypto.randomUUID(),
      topics: ['Evaluate the sample', 'Check the claim'],
    })
    await page.goto('/app#subjects/' + id)
    await toggle()
    await panel.getByText('What did you cover?', { exact: true }).click()
    await panel.getByLabel('Last topic or step in class').fill('Comparing samples · Unit 7')
    await button('Save class position').click()
    await expect(panel).toContainText('Your class position is up to date.')
    await panel.getByLabel('Where did you stop?').fill('Paragraph two · Unit 6')
    await panel.getByLabel('Starting topic').selectOption('Check the claim')
    await button('Save starting point').click()
    await expect(panel).toContainText('Paragraph two · Unit 6')
    await expect(panel).toContainText('Comparing samples · Unit 7')
    await shot('placement-subject-phone')
    await button('Copy tutor prompt').click()
    const prompt = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(prompt, /Check the claim/)
    assert.doesNotMatch(prompt, /Comparing samples|Unit 7/)
    await button('Try a question here').click()
    await expect(dialog).toContainText('Check the claim')
    const answer = dialog.getByLabel('Your answer')
    await answer.fill('The fourth group was recruited after the others.')
    await dialog.getByText('Other ways to continue', { exact: true }).click()
    await button('Skip for now').click()
    await expect(dialog).toContainText('Saved without a mark')
    await shot('placement-skip')
    await button('Resume this question').click()
    await expect(dialog).toContainText('Ready to resume')
    await page.keyboard.press('Escape')
    await button('Pause lesson').click()
    await expect(panel).toContainText('We’ve saved your place for when you’re ready to continue.')
    await page.setViewportSize({ width: 1366, height: 880 })
    await page.goto('/app#progress/' + id)
    await page.reload()
    await toggle()
    await button('Resume lesson').click()
    await expect(panel).toContainText('Ready to continue.')
    await button('Continue question').click()
    await expect(answer).toHaveValue('The fourth group was recruited after the others.')
    await dialog.getByLabel('Confidence (optional)').selectOption('guess')
    await button('Submit answer').click()
    await expect(dialog).toContainText('Saved in History.')
    await dialog.getByText('What this answer shows', { exact: true }).click()
    await expect(dialog).toContainText('Try a different example')
    await button('Dispute this mark').click()
    await expect(dialog).toContainText('This result won’t count towards progress')
    await page.keyboard.press('Escape')
    await expect(panel).toContainText('This result needs a second look.')
    await shot('placement-progress-desktop')
    await link('Overview').click()
    await page.getByText('Skills by subject', { exact: true }).click()
    await expect(page.locator('.placement-summary')).toContainText('No topics checked yet')
    await page.setViewportSize({ width: 320, height: 720 })
    await shot('placement-narrow')
    const saved = await api('/api/workspace')
    assert.equal(saved.placements[0].position.label, 'Comparing samples · Unit 7')
    assert.equal(saved.placements[0].session.step, 'Paragraph two · Unit 6')
    assert.equal(saved.work.length, 1)
    assert.equal(saved.work[0].details.confidence, 'guess')
    assert.equal(saved.work[0].details.response, 'disputed')
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})
