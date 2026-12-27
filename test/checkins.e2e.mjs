import test from 'node:test'
import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { fits, openBrowser, visit } from './browser-kit.mjs'

test('cancelling after class preserves the question and a saved task answers it', async (t) => {
  const browser = await openBrowser(t)
  const { api, page, errors, cleanup, button } = await visit(browser, 390, 844)
  page.setDefaultTimeout(30000)
  try {
    // Keep the lesson comfortably in the past on the learner's current civil day.
    const hour = new Date().getUTCHours()
    const timezone = hour >= 6 && hour <= 20 ? 'UTC' : 'Asia/Tokyo'
    await api('/api/auth/create', { name: 'Alex Sample', timezone, adult: true })
    const { id: subjectId } = await api('/api/study/save_course', {
      name: 'Botany',
      topics: ['Leaves'],
      operationId: crypto.randomUUID(),
    })
    const { now } = await api('/api/workspace')
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(now)
    const change = {
      version: 0,
      change: { rules: [{ kind: 'class', subjectId, date, start: '04:00', end: '04:30', repeat: 'once' }] },
    }
    const { previewId } = await api('/api/academic/preview', change)
    await api('/api/academic/apply', {
      ...change,
      previewId,
      confirm: true,
      operationId: crypto.randomUUID(),
    })
    // Simulate the last snapshot just before eligibility. Subsequent sync and
    // workspace reads use the real server and an unchanged study revision.
    const before = await api('/api/workspace')
    assert.equal(before.checkins.prompt.kind, 'class')
    await page.route(
      '**/api/workspace',
      (route) =>
        route.fulfill({
          json: { ...before, checkins: { prompt: null, nextAt: before.now + 750 } },
        }),
      { times: 1 },
    )
    await page.goto('/app#progress')
    const check = page.getByRole('region', { name: 'Study check-in' })
    const dialog = page.getByRole('dialog')
    const notes = check.getByRole('button', { name: 'Add notes' })
    const task = check.getByRole('button', { name: 'Add work' })
    await expect(notes).toBeVisible({ timeout: 10000 })
    assert.equal((await api('/api/workspace')).sync.revision, before.sync.revision)
    await notes.click()
    await dialog.locator('input[name=title]').waitFor()
    await page.keyboard.press('Escape')
    await expect(notes).toBeVisible()
    await notes.click()
    await dialog.getByRole('combobox', { name: 'Type' }).selectOption('note')
    await dialog.locator('input[name=title]').fill('Leaf structure')
    await dialog.locator('textarea[name=prompt]').fill('We labelled the veins in a leaf.')
    await button('Save work').click()
    await dialog.getByRole('heading', { name: 'Leaf structure' }).waitFor()
    await page.keyboard.press('Escape')
    await expect(check.getByText('Was anything set in Botany?')).toBeVisible()
    await task.click()
    await dialog.locator('input[name=date]').waitFor()
    await page.keyboard.press('Escape')
    await expect(task).toBeVisible()
    assert.equal((await api('/api/workspace')).commitments.length, 0)
    const other = await browser.newContext({ storageState: await page.context().storageState() })
    try {
      const tab = await other.newPage()
      await tab.goto(page.url())
      const otherQuestion = tab.getByRole('region', { name: 'Study check-in' })
      await expect(otherQuestion.getByText('Was anything set in Botany?')).toBeVisible()
      await other.setOffline(true)
      await expect(tab.getByRole('button', { name: 'Sync status' })).toContainText('Check failed')
      await task.click()
      await dialog.locator('input[name=title]').fill('Label the diagram')
      await dialog.locator('input[name=date]').fill(date)
      await button('Save deadline').click()
      await expect(dialog).toHaveCount(0)
      await expect(check).toHaveCount(0)
      await expect(otherQuestion).toBeVisible()
      await other.setOffline(false)
      await expect(otherQuestion).toHaveCount(0, { timeout: 10000 })
      await expect(tab.getByRole('button', { name: 'Sync status' })).toContainText('Checked')
    } finally {
      await other.close()
    }
    const saved = await api('/api/workspace')
    assert.equal(saved.commitments.length, 1)
    assert.equal(saved.checkins.prompt, null)
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})

test('study check-ins on a narrow screen, confirmed times, private calendar fallback, pause and return link', async (t) => {
  const browser = await openBrowser(t)
  const { api, page, errors, cleanup, button } = await visit(browser, 320, 780)
  page.setDefaultTimeout(30000)
  const shot = async (name) => {
    await fits(page, name)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + name + '.png', animations: 'disabled' })
  }
  try {
    const first = await api('/api/auth/create', {
      name: 'Alex Sample',
      timezone: 'Europe/London',
      adult: true,
    })
    const { id } = await api('/api/study/save_course', {
      name: 'Biology',
      topics: ['Leaves'],
      operationId: crypto.randomUUID(),
    })
    await api('/api/study/record_study', {
      subjectId: id,
      kind: 'lesson',
      mode: 'explain',
      title: 'Plants',
      prompt: 'Leaves and light.',
      topic: 'Leaves',
      operationId: crypto.randomUUID(),
    })
    await page.goto('/app#progress')
    const setup = page.locator('summary').filter({ hasText: 'Study reminders' })
    await expect(setup).toBeVisible()
    await expect(button('Only when I visit')).toBeHidden()
    await setup.focus()
    await page.keyboard.press('Enter')
    await button('Only when I visit').waitFor()
    await shot('checkin-first-phone')
    await button('Only when I visit').click()
    await expect(
      page.getByText('You’ll see check-ins here without receiving phone notifications.'),
    ).toBeVisible()
    const saved = await api('/api/workspace')
    assert.equal(saved.checkins.prompt, null)
    assert.equal((await api('/api/checkins')).device, undefined)
    await button('Account and settings').click()
    await page.locator('summary').filter({ hasText: 'Study check-ins' }).focus()
    await page.keyboard.press('Enter')
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('details.reminder-settings')).toHaveAttribute('open', '')
    await dialog.getByRole('combobox', { name: 'Schedule' }).selectOption('weekdays')
    await button('Tuesday').click()
    await button('Friday').click()
    await dialog.getByLabel('Local time').fill('16:45')
    await button('Preview schedule').click()
    await expect(dialog.getByText(/16:45/)).toBeVisible()
    assert.equal((await api('/api/checkins')).rule.mode, 'visit')
    await shot('checkin-preview-phone')
    await button('Confirm schedule').click()
    await expect(dialog.getByText('Schedule saved.')).toBeVisible()
    const config = await api('/api/checkins')
    assert.deepEqual(config.rule.days, [4, 5])
    assert.equal(config.next.length, 2)
    assert.equal(config.device, undefined)
    assert.equal((await api('/api/workspace')).sync.revision, saved.sync.revision)
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      button('Download calendar times').click(),
    ])
    const bytes = await file.createReadStream()
    let text = ''
    for await (const chunk of bytes) text += chunk.toString()
    assert.equal(text.match(/BEGIN:VEVENT/g)?.length, 2)
    assert.doesNotMatch(text, /Leaves|Alex|Biology|[0-9a-f-]{36}/)
    // Check keyboard focus across a control that is removed on success.
    const pause = dialog.getByText('Pause check-ins', { exact: true })
    await pause.focus()
    await page.keyboard.press('Enter')
    await expect(button('Pause indefinitely')).toBeVisible()
    await dialog.locator('.reminder-form').evaluate((form) => {
      const sizes = [...form.querySelectorAll('*')].map((el) => [
        el,
        parseFloat(getComputedStyle(el).fontSize),
      ])
      for (const [el, size] of sizes) el.style.fontSize = size * 2 + 'px'
    })
    await fits(page, 'check-in controls at double text size')
    await dialog.locator('.reminder-form').evaluate((form) => {
      for (const el of form.querySelectorAll('*')) el.style.removeProperty('font-size')
    })
    await button('Pause indefinitely').focus()
    await page.keyboard.press('Enter')
    await expect(button('Resume check-ins')).toBeFocused()
    await expect(dialog.getByRole('status').filter({ hasText: 'Paused until you resume.' })).toBeVisible()
    await page.setViewportSize({ width: 1366, height: 900 })
    await shot('checkin-paused')
    await page.keyboard.press('Enter')
    await expect(dialog.getByText('Check-ins resumed.')).toBeVisible()
    await expect(pause).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(button('Account and settings')).toBeFocused()
    await page.goto('/app?from=checkin#progress')
    await expect(page.getByText(/This check-in is no longer due|Here is your current check-in/)).toBeVisible()
    assert.equal((await api('/api/checkins')).device, undefined)
    for (const [asset, matcher] of [
      ['/study-push.js', /javascript/],
      ['/manifest.webmanifest', /json|manifest/],
    ]) {
      const result = await page.request.get(asset)
      assert.ok(result.ok())
      assert.match(result.headers()['content-type'], matcher)
    }
    // The instance remains disabled. Exercise an unsupported browser before
    // the permission-denied and opt-in cases on the same schedule.
    await page.route('**/api/checkins', async (route) => {
      if (route.request().method() !== 'GET') return route.abort()
      const response = await route.fetch()
      const data = await response.json()
      await route.fulfill({ response, json: { ...data, publicKey: 'B' + 'A'.repeat(86) } })
    })
    await page.evaluate(() => {
      delete window.Notification
    })
    await button('Account and settings').click()
    await page.locator('summary').filter({ hasText: 'Study check-ins' }).click()
    await expect(dialog.getByText(/This browser does not support alerts here/)).toBeVisible()
    await expect(button('Enable on this device')).toHaveCount(0)
    await expect(button('Download calendar times')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.evaluate(() => {
      window.checkInRequests = 0
      class DeniedNotification {
        static permission = 'default'
        static async requestPermission() {
          window.checkInRequests++
          this.permission = 'denied'
          return this.permission
        }
      }
      Object.defineProperty(window, 'Notification', { value: DeniedNotification, configurable: true })
      if (!('PushManager' in window))
        Object.defineProperty(window, 'PushManager', { value: class {}, configurable: true })
    })
    await button('Account and settings').click()
    await page.locator('summary').filter({ hasText: 'Study check-ins' }).click()
    await button('Enable on this device').waitFor()
    assert.equal(await page.evaluate(() => window.checkInRequests), 0)
    await button('Enable on this device').click()
    await expect(dialog.getByText(/Permission is blocked/)).toBeVisible()
    await expect(button('Download calendar times')).toBeVisible()
    assert.equal(await page.evaluate(() => window.checkInRequests), 1)
    assert.equal((await api('/api/checkins')).device, undefined)
    await page.keyboard.press('Escape')
    await page.unroute('**/api/checkins')
    // Exercise the real settings UI, registration and service worker with
    // simulated permission, subscription, broker and OS display. This never
    // grants OS permissions or calls a push broker. Enrolment, encryption and
    // the delivery transaction are covered separately with a local collector.
    let linked = false
    const endpoints = []
    const fakeBroker = 'https://push.invalid/example'
    await page.route('**/api/checkins', async (route) => {
      const req = route.request()
      if (req.method() === 'GET') {
        const response = await route.fetch()
        const data = await response.json()
        return route.fulfill({
          response,
          json: {
            ...data,
            publicKey: 'B' + 'A'.repeat(86),
            device: linked
              ? { here: true, label: 'Sample browser', expiresAt: Date.now() + 3600000 }
              : undefined,
          },
        })
      }
      const input = req.postDataJSON()
      endpoints.push(input)
      if (input.action === 'enable') linked = true
      if (input.action === 'disable') linked = false
      return route.fulfill({ json: { state: 'accepted' } })
    })
    await page.evaluate((endpoint) => {
      window.checkInRequests = 0
      window.unsubscribed = 0
      window.Notification.permission = 'default'
      window.Notification.requestPermission = async () => {
        window.checkInRequests++
        window.Notification.permission = 'granted'
        return 'granted'
      }
      let current = null
      const pushManager = {
        getSubscription: async () => current,
        subscribe: async (settings) => {
          if (!settings.userVisibleOnly || settings.applicationServerKey.length !== 65)
            throw Error('Unexpected subscription')
          current = {
            options: settings,
            toJSON: () => ({ endpoint, expirationTime: null, keys: { auth: 'fixture', p256dh: 'fixture' } }),
            unsubscribe: async () => {
              window.unsubscribed++
              current = null
              return true
            },
          }
          return current
        },
      }
      Object.defineProperty(ServiceWorkerRegistration.prototype, 'pushManager', {
        configurable: true,
        get: () => pushManager,
      })
    }, fakeBroker)
    await button('Account and settings').click()
    await page.locator('summary').filter({ hasText: 'Study check-ins' }).click()
    await dialog.getByLabel('Device name').fill('Sample browser')
    assert.equal(await page.evaluate(() => window.checkInRequests), 0)
    await button('Enable on this device').click()
    await expect(dialog.getByText(/This device · Sample browser/)).toBeVisible({ timeout: 15000 })
    assert.equal(await page.evaluate(() => window.checkInRequests), 1)
    assert.equal(endpoints[0].consent, true)
    assert.equal(endpoints[0].subscription.endpoint, fakeBroker)
    await button('Send a test').click()
    await expect(dialog.getByText(/The push service accepted a test/)).toBeVisible()
    const sw = page
      .context()
      .serviceWorkers()
      .find((w) => w.url().endsWith('/study-push.js'))
    assert.ok(sw)
    const display = await sw.evaluate(async () => {
      const output = {}
      Object.defineProperty(self.registration, 'showNotification', {
        value: async (title, options) => {
          output.title = title
          output.options = options
        },
      })
      Object.defineProperty(self.clients, 'openWindow', {
        value: async (url) => {
          output.url = url
        },
      })
      for (const type of ['push', 'notificationclick']) {
        const pending = []
        const event = new Event(type)
        event.waitUntil = (p) => pending.push(p)
        event.notification = {
          close: () => {
            output.closed = true
          },
        }
        event.data = { text: () => 'Private title', json: () => ({ title: 'Biology', score: '100%' }) }
        self.dispatchEvent(event)
        await Promise.all(pending)
      }
      return output
    })
    assert.equal(display.title, 'grademy')
    assert.equal(display.options.body, 'Your study check-in is ready.')
    assert.equal(display.closed, true)
    assert.equal(display.url, new URL('/app?from=checkin#progress', page.url()).href)
    assert.doesNotMatch(JSON.stringify(display), /Private title|Biology|Alex|100%|Leaves|[0-9a-f-]{36}/)
    await button('Remove device').click()
    await expect(dialog.getByText(/This device is no longer linked/)).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.unsubscribed)).toBe(1)
    assert.deepEqual(
      endpoints.map((e) => e.action),
      ['enable', 'test', 'disable'],
    )
    assert.equal((await api('/api/checkins')).device, undefined)
    await page.unroute('**/api/checkins')
    await page.goto(display.url)
    await expect(page.getByText(/This check-in is no longer due|Here is your current check-in/)).toBeVisible()
    // An already displayed notification can outlive its browser session. Reuse
    // the exact same link in a different account with an identical display name.
    await page.goto('about:blank')
    await api('/api/auth/logout', {})
    try {
      const second = await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
      assert.notEqual(first.profile.id, second.profile.id)
      await api('/api/study/save_course', {
        name: 'Geography',
        topics: ['Glaciers'],
        operationId: crypto.randomUUID(),
      })
      await page.goto(display.url)
      await expect(page.getByText(/This check-in is no longer due/)).toBeVisible()
      await expect(page.locator('body')).toContainText('Geography')
      await expect(page.locator('body')).not.toContainText(/Biology|Leaves|Plants/)
      assert.equal((await api('/api/checkins')).rule.mode, 'visit')
      assert.equal((await api('/api/workspace')).work.length, 0)
    } finally {
      await page.goto('about:blank')
      if ((await api('/api/auth/session')).profile) await api('/api/auth/delete', { confirm: 'DELETE' })
      await api('/api/auth/key', { key: first.key })
    }
    assert.equal((await api('/api/checkins')).rule.mode, 'weekdays')
    assert.deepEqual(errors, [])
  } catch (error) {
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/checkin-failure.png', animations: 'disabled' })
    throw error
  } finally {
    await cleanup()
  }
})
