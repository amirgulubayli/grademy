import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
export const origin = process.env.GRADEMY_TEST_ORIGIN || 'http://127.0.0.1:4173'
assert.equal(new URL(origin).origin, origin)
export const local = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname)
if (!local && !origin.startsWith('https://')) throw Error('Use an HTTPS test origin')
export async function openBrowser(t) {
  const channel =
    process.env.GRADEMY_BROWSER || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
  const browser = await chromium.launch({ channel })
  t.after(() => browser.close())
  return browser
}

export async function visit(browser, width = 1280, height = 850) {
  const context = await browser.newContext({
    viewport: { width, height },
    baseURL: origin,
    locale: 'en-GB',
    permissions: ['clipboard-read', 'clipboard-write'],
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.name + ' ' + e.message.slice(0, 140)))
  page.on('console', (e) => {
    if (e.type() === 'error' && !e.text().includes('Failed to load resource'))
      errors.push(e.text().slice(0, 190))
  })
  page.setDefaultTimeout(10000)
  const api = async (path, body) => {
    const r = await context.request.fetch(origin + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Origin: origin, 'X-Grademy': '1', 'Content-Type': 'application/json' },
      data: body,
    })
    if (!r.ok()) throw Error(path + ' returned ' + r.status())
    return r.json()
  }
  const cleanup = async () => {
    const { profile } = await api('/api/auth/session')
    if (profile) {
      assert.equal(profile.name, 'Alex Sample', 'Expected a synthetic test account')
      await api('/api/auth/delete', { confirm: 'DELETE' })
      assert.equal((await api('/api/auth/session')).profile, null)
    }
    await context.close()
  }
  return {
    context,
    page,
    api,
    errors,
    cleanup,
    button: (name) => page.getByRole('button', { name, exact: typeof name === 'string' }),
    link: (name) => page.getByRole('link', { name, exact: typeof name === 'string' }),
  }
}
// The hosted account picker offers Google first. Key-only installations go
// directly to the form. Exercise the same fallback path on both.
export async function chooseKey(page, create = true) {
  const choice = page.getByRole('button', {
    name: create ? 'Create an account without Google' : 'Use a saved key',
    exact: true,
  })
  const form = page.locator(create ? 'input[name=name]' : 'input[name=key]')
  const tab = page.getByRole('button', { name: create ? 'New account' : 'Sign in', exact: true })
  await choice.or(form).or(tab).first().waitFor()
  if (await choice.isVisible()) await choice.click()
  else if (!(await form.isVisible())) await tab.click()
  await form.waitFor()
}

export async function fits(page, label) {
  const delta = await page.evaluate(() => {
    const nodes = [
      document.documentElement,
      document.querySelector('#study'),
      document.querySelector('dialog'),
      document.querySelector('.dock'),
    ].filter(Boolean)
    return Math.max(...nodes.map((n) => n.scrollWidth - n.clientWidth))
  })
  assert.ok(delta < 3, label + ' overflows by ' + delta + 'px')
}
