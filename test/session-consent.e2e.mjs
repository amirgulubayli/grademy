import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { fits, local, openBrowser, visit } from './browser-kit.mjs'

test(
  'a learner can allow and stop temporary lesson notes from AI connections',
  { skip: !local },
  async (t) => {
    const browser = await openBrowser(t)
    const { page, api, button, cleanup, errors } = await visit(browser, 360, 810)
    try {
      await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
      await api('/api/connections/key', { label: 'Practice client', canWrite: true })
      await api('/api/connections/key', { label: 'Observer', canWrite: false })
      const start = button('Allow lesson notes for up to 1 hour')
      const stop = button('Stop lesson logging')
      const grants = async () => (await api('/api/connections')).keys.filter((key) => key.routineUntil)
      await page.goto('/app#connections')
      await expect(start).toHaveCount(1)
      await expect(page.getByText('Ask before saving', { exact: true })).toBeVisible()
      assert.deepEqual(await grants(), [])
      await fits(page, 'Lesson permission on phone')
      await start.click()
      await expect(stop).toBeEnabled()
      assert.deepEqual(
        (await grants()).map((key) => key.label),
        ['Practice client'],
      )
      await fits(page, 'Active permission on phone')
      await page.setViewportSize({ width: 1280, height: 850 })
      await page.reload()
      await page.goto('/app#connections')
      await expect(page.getByText(/Lesson logging until/)).toBeVisible()
      await fits(page, 'Active permission on desktop')
      await stop.click()
      await expect(start).toBeEnabled()
      assert.deepEqual(await grants(), [])
      assert.deepEqual(errors, [])
    } finally {
      await cleanup()
    }
  },
)
