// Opt-in smoke test. Use a disposable Chrome profile and a new synthetic
// account. Never use a learner's existing device, session or push endpoint.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import { origin } from './browser-kit.mjs'

test(
  'a scheduled alert reaches a fresh Chrome profile with the study page closed',
  { skip: process.env.GRADEMY_TEST_PUSH !== '1', timeout: 410000 },
  async (t) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chrome',
      headless: true,
      ignoreDefaultArgs: ['--disable-background-networking'],
      baseURL: origin,
    })
    let created = false
    async function api(path, body) {
      const r = await context.request.fetch(origin + path, {
        method: body ? 'POST' : 'GET',
        data: body,
        headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Grademy': '1' },
      })
      assert.ok(r.ok(), path + ' HTTP ' + r.status())
      return r.json()
    }
    const path = '/api/checkins'
    async function change(action, fields = {}) {
      const { revision } = await api(path)
      return api(path, { action, revision, operationId: crypto.randomUUID(), ...fields })
    }
    try {
      await context.grantPermissions(['notifications'], { origin })
      const page = await context.newPage()
      await api('/api/auth/create', { name: 'Alex Sample', timezone: 'UTC', adult: true })
      created = true
      const settings = await api(path)
      assert.ok(settings.publicKey, 'No push key configured')
      await page.goto('/app#progress')
      // Keep a stalled browser registration inside the cleanup boundary.
      const subscription = await page.evaluate(async (key) => {
        const timeout = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Browser subscription timed out')), 60000),
        )
        return Promise.race([
          timeout,
          (async () => {
            await navigator.serviceWorker.register('/study-push.js', { scope: '/' })
            const registration = await navigator.serviceWorker.ready
            const sub = await registration.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: Uint8Array.from(
                atob(key.replaceAll('-', '+').replaceAll('_', '/')),
                (c) => c.charCodeAt(0),
              ),
            })
            return sub.toJSON()
          })(),
        ])
      }, settings.publicKey)
      console.log('Chrome subscribed')
      const clock = (offset) => new Date(Date.now() + offset * 60000).toISOString().slice(11, 16)
      const rule = {
        ...settings.rule,
        mode: 'daily',
        time: clock(3),
        quietFrom: clock(60),
        quietTo: clock(120),
      }
      const preview = await api(path, { action: 'preview', rule })
      await change('save', { rule, seal: preview.seal })
      await change('enable', { consent: true, label: 'Disposable Chrome', subscription })
      const worker = context.serviceWorkers().find((w) => w.url() === origin + '/study-push.js')
      assert.ok(worker)
      const waitForAlert = async (timeout) => {
        const deadline = Date.now() + timeout
        while (Date.now() < deadline) {
          const worker = context.serviceWorkers().find((w) => w.url() === origin + '/study-push.js')
          if (
            worker &&
            (await worker
              .evaluate(async () => {
                const notifications = await self.registration.getNotifications({ tag: 'study-check-in' })
                const seen = notifications.some(
                  (n) => n.title === 'grademy' && n.body === 'Your study check-in is ready.',
                )
                notifications.forEach((n) => n.close())
                return seen
              })
              .catch(() => false))
          )
            return true
          await new Promise((resolve) => setTimeout(resolve, 1000))
        }
        return false
      }
      const result = await change('test')
      console.log('Test broker result: ' + result.state)
      assert.equal(result.state, 'accepted')
      assert.ok(await waitForAlert(45000), 'No immediate notification observed')
      console.log('Immediate notification observed')
      await page.close()
      assert.ok(await waitForAlert(280000), 'No scheduled notification observed')
      t.diagnostic('Scheduled notification observed with the study page closed')
      await change('disable')
      assert.ok(!(await api(path)).device)
    } finally {
      try {
        if (created) {
          assert.equal((await api('/api/auth/session')).profile.name, 'Alex Sample')
          await api('/api/auth/delete', { confirm: 'DELETE' })
          assert.equal((await api('/api/auth/session')).profile, null)
        }
      } finally {
        await context.close()
      }
    }
  },
)
