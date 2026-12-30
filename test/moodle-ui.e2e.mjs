import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('Moodle opt-in, refresh, feedback and disconnect with simulated school responses', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, cleanup, errors } = await visit(browser, 360, 810)
  const host = 'school.example'
  const token = 'example-token-for-fixtures'
  const calls = []
  let connection = null
  const fixture = {
    id: crypto.randomUUID(),
    host,
    changes: [],
    failed: false,
    checked: Date.now(),
    courses: [
      {
        id: 1,
        name: 'Fieldwork',
        sections: ['Maps'],
        partial: false,
        resources: [
          {
            name: 'Worksheet',
            section: 'Maps',
            kind: 'file',
            url: 'https://school.example/mod/resource/view.php?id=1',
          },
        ],
        assignments: [
          {
            id: 2,
            name: 'Map reading',
            dueAt: Date.now() + 86400000,
            status: 'submitted',
            grade: '8/10',
            feedback: 'Add a scale to the map.',
            url: 'https://school.example/mod/assign/view.php?id=2',
          },
        ],
      },
    ],
  }
  await page.route('**/api/academic/moodle', async (route) => {
    const list = {
      courses: Array.from({ length: 7 }, (_, i) => ({
        id: i + 1,
        name: i === 0 ? 'Fieldwork' : 'Geography ' + (i + 1),
      })),
    }
    await route.fulfill({ json: route.request().method() === 'GET' ? { sites: [host] } : list })
  })
  await page.route('**/api/academic/moodle-sync', async (route) => {
    const req = route.request()
    if (req.method() === 'POST') {
      const body = req.postDataJSON()
      calls.push(body)
      if (body.action === 'connect') connection = fixture
      if (body.action === 'refresh') connection = { ...fixture, changes: ['Map reading deadline moved.'] }
      if (body.action === 'disconnect') connection = null
    }
    await route.fulfill({ json: { enabled: true, connection } })
  })
  try {
    await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
    await page.goto('/app#progress')
    await page.getByRole('button', { name: 'Use Moodle', exact: true }).click()
    const panel = page.locator('.moodle-sync')
    const click = async (text) => panel.getByText(text, { exact: true }).click()
    await click('Moodle sync')
    const input = panel.getByLabel('Web service token')
    await input.fill(token)
    await click('Find my courses')
    const connect = panel.getByRole('button', { name: 'Connect Moodle' })
    await expect(connect).toBeDisabled()
    await panel.getByLabel('Fieldwork').check()
    await expect(connect).toBeDisabled()
    for (let i = 2; i <= 6; i++) await panel.getByLabel('Geography ' + i).check()
    await expect(panel.getByLabel('Geography 7')).toBeDisabled()
    await fits(page, 'phone selection')
    await click('Moodle sync')
    await expect(input).toHaveCount(0)
    await click('Moodle sync')
    await expect(input).toHaveValue('')
    await input.fill(token)
    await click('Find my courses')
    await panel.getByLabel('Fieldwork').check()
    await panel.getByLabel(/Allow grademy/).check()
    await connect.click()
    await expect(panel.getByText('Moodle connected.')).toBeVisible()
    assert.deepEqual(calls, [{ action: 'connect', host, token, courseIds: [1], confirm: true }])
    await expect(input).toHaveCount(0)
    await page.reload()
    await page.getByRole('button', { name: 'Use Moodle', exact: true }).click()
    await click('Moodle sync')
    await click('Refresh now')
    await expect(panel.getByText('Map reading deadline moved.')).toBeVisible()
    await click('Fieldwork')
    await expect(panel.getByText('Add a scale to the map.')).toBeHidden()
    await click('Grade and feedback')
    await expect(panel.getByText('Add a scale to the map.')).toBeVisible()
    await click('Resources in Moodle')
    await expect(panel.getByRole('link', { name: 'Worksheet' })).toHaveAttribute(
      'href',
      fixture.courses[0].resources[0].url,
    )
    await fits(page, 'phone updates')
    await page.setViewportSize({ width: 1280, height: 840 })
    await fits(page, 'desktop updates')
    await click('Disconnect Moodle')
    await click('Cancel')
    assert.equal(calls.length, 2)
    await click('Save as subject')
    await expect(panel.getByLabel('Subject name')).toHaveValue('Fieldwork')
    assert.equal((await api('/api/workspace')).subjects.length, 0)
    await click('Confirm subject')
    await page.locator('#academic-plan').click({ timeout: 20000 })
    const { subjects } = await api('/api/workspace')
    assert.equal(subjects.length, 1)
    assert.deepEqual(subjects[0].topics, ['Maps'])
    assert.equal(subjects[0].source, 'school.example · Moodle course 1')
    await click('Moodle sync')
    await click('Fieldwork')
    await expect(panel.getByText('This course is already in Subjects.')).toBeVisible()
    await expect(panel.getByText('Save as subject')).toHaveCount(0)
    await click('Disconnect Moodle')
    await click('Confirm disconnect')
    await expect(panel.getByText('Moodle disconnected.')).toBeVisible()
    await expect(input).toHaveValue('')
    assert.deepEqual(calls.slice(1), [
      { action: 'refresh', id: fixture.id },
      { action: 'disconnect', id: fixture.id },
    ])
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})
