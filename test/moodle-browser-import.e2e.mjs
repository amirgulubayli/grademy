import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('a browser outline is private through review and cancellation, then saved once', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, cleanup, errors } = await visit(browser, 360, 810)
  const title = 'Sample Methods 3'
  const file = {
    name: 'grademy-moodle.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        format: 'grademy-moodle-v1',
        name: title,
        sections: [{ label: 'Waves', materials: ['Wave equation handout'] }],
      }),
    ),
  }
  const writes = []
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.postData()?.includes(title)) writes.push(new URL(req.url()).pathname)
  })
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
    await page.goto('/app#progress')
    await page.getByRole('button', { name: 'Use Moodle', exact: true }).click()
    await page.getByText('Import from your browser', { exact: true }).click()
    const upload = page.getByLabel('Moodle outline (.json)')
    await upload.setInputFiles(file)
    await expect(page.getByText(title, { exact: true })).toBeVisible()
    await fits(page, 'Moodle outline preview')
    const preview = page
      .locator('details')
      .filter({ has: page.getByRole('button', { name: 'Save as a new subject' }) })
      .last()
    await preview.getByRole('button', { name: 'Cancel', exact: true }).click()
    await upload.setInputFiles(file)
    assert.deepEqual(writes, [])
    const receipt = page.waitForResponse('**/api/study/save_course', { timeout: 30000 })
    await page.getByRole('button', { name: 'Save as a new subject' }).click()
    assert.ok((await receipt).ok())
    const { subjects } = await api('/api/workspace')
    assert.equal(subjects.length, 1)
    assert.equal(subjects[0].name, title)
    assert.deepEqual(subjects[0].topics, ['Waves'])
    assert.match(subjects[0].source, /Wave equation handout/)
    assert.deepEqual(writes, ['/api/study/save_course'])
    await page.reload()
    await page.locator('#academic-plan').click()
    await page.getByText('Import from your browser', { exact: true }).click()
    await upload.setInputFiles(file)
    await expect(page.getByText(/You already have this subject/)).toBeVisible()
    assert.deepEqual(writes, ['/api/study/save_course'])
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})
