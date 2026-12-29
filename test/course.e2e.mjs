import assert from 'node:assert/strict'
import test from 'node:test'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('a new course, reviewed edits, a pinned week and a portable graph work by keyboard at phone and desktop widths', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, button, link, errors, cleanup } = await visit(browser, 360, 780)
  const dialog = page.getByRole('dialog')
  const screenshot = async (name) => {
    await fits(page, name)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + name + '.png', animations: 'disabled' })
  }
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
    const create = (action, body) =>
      api('/api/study/' + action, { operationId: crypto.randomUUID(), ...body })
    const { id: subjectId } = await create('save_course', {
      name: 'Service design',
      topics: ['Fair comparisons'],
    })
    const day = new Date().toISOString().slice(0, 10)
    await page.goto('/app#subjects')
    await button(/Service design/)
      .first()
      .click()
    await button('Update course').focus()
    await page.keyboard.press('Enter')
    await dialog.getByLabel('Objective to update').selectOption({ label: 'Fair comparisons' })
    await dialog.getByLabel('Objective name').fill('Evaluate two designs')
    await dialog.getByLabel('Module').fill('Experiment design')
    await dialog.getByText('How to practise', { exact: true }).click()
    await dialog.getByLabel('Skill to practise').selectOption('argument')
    await dialog.getByLabel('Prioritise this topic').check()
    await dialog.getByText('Source or revised edition').click()
    await dialog.getByLabel('Source title').fill('Workshop notes')
    await dialog.getByLabel('Page, section or timestamp').fill('Slide 6')
    await dialog.getByLabel('Selected passage').fill('The groups had different starting points.')
    await dialog.getByText('Add a deadline', { exact: true }).click()
    await dialog.getByLabel('Assignment').fill('Write a critique')
    await dialog.getByLabel('Due date').fill(day)
    await dialog.getByLabel('Minutes left').fill('40')
    await button('Preview changes').click()
    await expect(dialog).toContainText('Evaluate two designs')
    await expect(dialog).toContainText('Evidence and argument · Priority topic')
    await expect(dialog).toContainText('Workshop notes')
    await screenshot('course-preview')
    assert.equal((await api('/api/workspace')).subjects[0].version, 1)
    await button('Edit selection').click()
    await expect(dialog.getByLabel('Skill to practise')).toHaveValue('argument')
    await expect(dialog.getByLabel('Selected passage')).toHaveValue(
      'The groups had different starting points.',
    )
    await button('Preview changes').click()
    await button('Save approved changes').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText(/Previously Fair comparisons/)).toBeVisible()
    await expect(page.getByText(/Previously Fair comparisons/)).toContainText(
      'Evidence and argument · Priority topic',
    )
    const stage = page.locator('.course-topics .end').first()
    await expect(stage).toHaveText('Starting point')
    const fragments = await stage.evaluate((el) => {
      const range = document.createRange()
      range.setStart(el.firstChild, 0)
      range.setEnd(el.firstChild, 'Starting'.length)
      return range.getClientRects().length
    })
    assert.equal(fragments, 1, 'The topic stage must wrap at word boundaries')
    await page.getByText(/Sources and editions/).click()
    await page.getByText(/Workshop notes · v1/).click()
    await expect(page.getByText('The groups had different starting points.')).toBeVisible()
    await screenshot('course-phone')
    await link('Progress').click()
    await expect(page.locator('article.suggestion:visible')).toHaveCount(1)
    await page.locator('article.suggestion').first().getByRole('button', { name: 'Practice options' }).click()
    await expect(dialog.getByLabel('Suggested prompt')).toHaveValue(/Write a critique/)
    await expect(dialog.getByText('Try a quick question here')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await button('Plan my week').click()
    const today = dialog.getByRole('spinbutton').first()
    await expect(today).toHaveAttribute('placeholder', 'Auto')
    await today.fill('0')
    await expect(dialog.getByText('Day off').first()).toBeVisible()
    await today.fill('15')
    await button('Pin a task to a day').click()
    await expect(dialog).toContainText('25m still to fit in')
    await expect(dialog).toContainText('Pinned')
    await screenshot('week-phone')
    await button('Save week').click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText(/15m scheduled · 25m still/).first()).toBeVisible()
    await expect(page.locator('article.suggestion').first()).toContainText('Pinned for today')
    const { subjects } = await api('/api/workspace')
    const visual = {
      kind: 'series',
      axis: 'Month',
      measure: 'Responses',
      points: [
        { label: 'March', value: 20 },
        { label: 'April', value: 30 },
      ],
      selected: 0,
    }
    const { id } = await create('issue_activity', {
      subjectId,
      topic: 'Fair comparisons',
      title: 'Fair test',
      mode: 'visual',
      prompt: 'What changed in April?',
      visual,
      sourceId: subjects[0].materials[0].id,
      steps: ['Predict first', 'Explain why'],
      criteria: ['Use the data', 'Recognise uncertainty'],
    })
    await page.reload()
    const draftRow = page
      .getByRole('region', { name: 'Recent work' })
      .getByRole('button', { name: /Fair test.*Draft/ })
    await draftRow.focus()
    await page.keyboard.press('Enter')
    await dialog.getByRole('slider', { name: 'Selected point' }).press('ArrowRight')
    await expect(dialog).toContainText('April · 30')
    await dialog.getByRole('textbox', { name: /Predict first/ }).fill('The count rises by ten.')
    await dialog.getByLabel('Your answer').fill('We should check the baseline.')
    await screenshot('chart-phone')
    await button('Save draft').click()
    await expect(dialog).toContainText('Draft saved')
    await page.setViewportSize({ width: 1366, height: 900 })
    await page.reload()
    await draftRow.click()
    await expect(dialog.getByRole('textbox', { name: /Predict first/ })).toHaveValue(
      'The count rises by ten.',
    )
    await expect(dialog.getByRole('slider', { name: 'Selected point' })).toHaveValue('2')
    await dialog.getByRole('textbox', { name: /Explain why/ }).fill('Other changes could explain it.')
    await button('Get a hint').click()
    await expect(dialog.getByLabel('I used help')).toBeChecked()
    await button('Submit answer').click()
    await expect(dialog.getByText('Record my own review')).toBeVisible()
    await dialog.getByText('Continue in a different AI').click()
    const draft = dialog.getByLabel('Edit what goes to the next chat')
    await expect(draft).toHaveValue(/The count rises by ten/)
    await expect(draft).not.toHaveValue(/different starting points/)
    await dialog.getByLabel('Include the selected source passage').check()
    await button('Copy handover').click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('different starting points')
    await screenshot('chart-desktop')
    const work = (await api('/api/workspace')).work.find((w) => w.id === id)
    assert.equal(work.topic, 'Evaluate two designs')
    assert.equal(work.help, 'assisted')
    assert.equal(work.visual.selected, 1)
    assert.equal(work.details.originalVisual.selected, 0)
    assert.equal(work.details.responses[1], 'Other changes could explain it.')
    await page.keyboard.press('Escape')
    await page.reload()
    await page.getByText('Adjust review', { exact: true }).click()
    await button('One day later').click()
    await expect(button('Original date')).toBeVisible()
    const target = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10)
    await page.getByLabel('Review on', { exact: true }).fill(target)
    await button('Move review').click()
    await expect.poll(async () => (await api('/api/workspace')).plan.reviews[0].date).toBe(target)
    await button('Dismiss review').click()
    await page.getByText('Dismissed reviews').click()
    await button('Restore review').click()
    await expect(page.getByText('Adjust review', { exact: true })).toBeVisible()
    await screenshot('course-progress')
    await link('History').click()
    await button('Sessions').click()
    await button('Paste a recap').click()
    await dialog.getByLabel('Bring back a question and my attempt').check()
    await dialog.getByRole('combobox', { name: /From/ }).selectOption('NotebookLM')
    await dialog.getByLabel('Topic').fill('Evaluate two designs')
    await dialog.getByLabel('Original question').fill('Why do we need a comparison group?')
    await dialog.getByLabel('My answer').fill('To see what else changed.')
    await dialog.getByRole('combobox', { name: /Help/ }).selectOption('independent')
    await button('Save recap').click()
    await expect(dialog).toContainText('To see what else changed.')
    const record = await api('/api/workspace')
    assert.equal(record.work[0].source, 'NotebookLM')
    assert.equal(record.work[0].correct, null)
    assert.equal(record.plan.reviews.length, 1)
    assert.deepEqual(errors, [])
  } catch (error) {
    if (errors.length) t.diagnostic(errors.join(', '))
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/course-error.png', animations: 'disabled' })
    throw error
  } finally {
    await cleanup()
  }
})
