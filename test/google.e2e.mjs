import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { tsImport } from 'tsx/esm/api'
import { expect } from '@playwright/test'
import { openBrowser, visit, fits, origin, local } from './browser-kit.mjs'

// Only Google and the identity provider are simulated. The browser navigates away,
// returns via the real SPA, and talks to the actual account handlers on disposable SQLite.
async function setup(t, width = 390) {
  const { handle } = await tsImport('../src/server/app.ts', import.meta.url)
  const { openLocalDatabase } = await tsImport('../src/server/local-db.ts', import.meta.url)
  const db = openLocalDatabase(':memory:')
  const browser = await openBrowser(t)
  const kit = await visit(browser, width, 844)
  t.after(() => kit.context.close())
  const { page } = kit
  const google = {
    url: 'https://login.example.invalid',
    publishableKey: 'test-only',
    async request(url, init) {
      if (url.endsWith('/token?grant_type=pkce')) {
        const { code_verifier, auth_code } = JSON.parse(init.body)
        assert.equal(auth_code, 'test-auth-code')
        assert.equal(createHash('sha256').update(code_verifier).digest('base64url'), state.challenge)
        if (state.rejectOnce) {
          state.rejectOnce = false
          return new Response('private broker error', { status: 400 })
        }
        return Response.json({
          access_token: 'broker',
          provider_token: 'google',
          user: { identities: [{ provider: 'google', identity_data: { sub: 'sample-id' } }] },
        })
      }
      if (url.endsWith('/logout?scope=local')) return new Response(null, { status: 204 })
      assert.equal(url, 'https://openidconnect.googleapis.com/v1/userinfo')
      return Response.json({
        sub: 'sample-id',
        email: 'alex@example.test',
        email_verified: true,
        given_name: 'Alex Sample',
      })
    },
  }
  const state = { rejectOnce: false, cancel: false, challenge: '', preview: '' }
  await page.route(google.url + '/**', async (route) => {
    const target = new URL(route.request().url())
    assert.equal(target.pathname, '/auth/v1/authorize')
    assert.equal(target.searchParams.get('scopes'), 'openid')
    assert.equal(target.searchParams.get('redirect_to'), origin + '/auth/callback')
    assert.doesNotMatch(target.href, /invitation-secret|assistant-secret|code_verifier/)
    state.challenge = target.searchParams.get('code_challenge')
    await route.fulfill({
      status: 302,
      body: '',
      headers: {
        location:
          origin +
          '/auth/callback' +
          (state.cancel ? '?error=access_denied#error=access_denied' : '?code=test-auth-code'),
      },
    })
  })
  await page.route(origin + '/api/**', async (route) => {
    const req = route.request()
    if (req.url().endsWith('/api/connections/preview')) {
      state.preview = req.postDataJSON().search
      return route.fulfill({
        json: {
          clientName: 'Study demo',
          redirectHost: 'example.test',
          scope: ['study:read'],
          handle: 'test',
        },
      })
    }
    const response = await handle(
      new Request(req.url(), {
        method: req.method(),
        body: req.postData() || undefined,
        headers: await req.allHeaders(),
      }),
      { db, origin, google, ip: 'browser-tests', staticFile: () => new Response('') },
    )
    await route.fulfill({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    })
  })
  async function capture(name) {
    await fits(page, name)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/' + name + '.png', animations: 'disabled' })
  }
  return { ...kit, state, db, capture }
}

test(
  'Google signup keeps assistant choice, requires terms once, and can resume at Progress',
  { skip: !local },
  async (t) => {
    const { page, button, link, capture, errors, db } = await setup(t)
    await page.goto('/app?intent=create&setup=1&ai=Claude&method=recall')
    await expect(link('Back to setup')).toHaveAttribute('href', '/setup?ai=Claude&method=recall')
    await expect(page.locator('.auth-intro')).toContainText('Claude')
    const login = button('Continue with Google')
    await expect(button('New account')).toHaveCount(0)
    await expect(button('Use a saved passkey')).toHaveCount(0)
    await expect(login).toBeVisible()
    await capture('google-start-phone')
    await login.click()
    await expect(page.getByText('alex@example.test')).toBeVisible()
    assert.equal(new URL(page.url()).search, '?intent=create&setup=1&ai=Claude&method=recall')
    await expect(page.getByLabel('First name or nickname')).toHaveValue('Alex Sample')
    await expect(page.locator('main')).not.toContainText(/18|19|over|older/i)
    await capture('google-terms-phone')
    await button('Create free account').click()
    assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 0)
    await page.getByRole('checkbox', { name: /I agree to the beta terms/ }).check()
    await button('Create free account').click()
    const dialog = page.getByRole('dialog', { name: 'Connect your AI' })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Claude', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await expect(dialog.getByRole('button', { name: 'Clear lesson choice, Active recall' })).toBeVisible()
    await button('View prompt').click()
    await expect(dialog.getByLabel('Suggested prompt')).toHaveValue(/closed-book question/)
    await button('Hide prompt').click()
    await expect(page.getByText('Save your sign-in key')).toHaveCount(0)
    await capture('google-connected-phone')
    await button('View progress').click()
    await page.goto('/app?setup=1&ai=NotebookLM&format=Slide+Deck')
    const notebook = page.getByRole('dialog', { name: 'Set up NotebookLM' })
    await expect(notebook.getByLabel('NotebookLM format')).toHaveValue('Slide Deck')
    await button('View prompt').click()
    await expect(notebook.getByLabel('Suggested prompt')).toHaveValue(/Slide Deck/)
    await expect(page).toHaveURL(/\/app$/)
    await button('View progress').click()
    await button('Account and settings').click()
    await button('Sign-in and security').click()
    await expect(page.getByText('Google · Connected')).toBeVisible()
    await expect(button('Remove Google')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await button('Account and settings').click()
    await button('Sign out').click()
    await link('Sign in').click()
    await expect(button('Continue with Google')).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/passkey|New account/i)
    await capture('google-login-phone')
    await button('Continue with Google').click()
    await expect(page.getByRole('heading', { name: 'Progress', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 1)
    assert.deepEqual(errors, [])
  },
)

test(
  'Google cancellation keeps the invitation and key signup can link, unlink and return to approval',
  { skip: !local },
  async (t) => {
    const { page, button, capture, state, db, errors } = await setup(t, 1280)
    state.cancel = true
    await page.goto('/app#invite=invitation-secret')
    await button('Continue with Google').click()
    await expect(page.getByText('Google sign-in was cancelled.')).toBeVisible()
    assert.equal(new URL(page.url()).hash, '#invite=invitation-secret')
    assert.equal(new URL(page.url()).search, '')
    state.cancel = false
    await page.goto('/app')
    await capture('google-login-desktop')
    await button('Create an account without Google').click()
    await page.getByLabel('First name or nickname').fill('Alex Sample')
    await page.locator('[name=terms]').check()
    await button('Create free account').click()
    await expect(page.locator('.auth-key')).toBeVisible()
    await button('I’ve saved my key').click()
    await button('View progress').click()
    await button('Account and settings').click()
    await button('Sign-in and security').click()
    await button('Link Google').click()
    await expect(page.getByText('alex@example.test')).toBeVisible()
    assert.equal(await db.prepare('SELECT count(*) AS n FROM google_signins').first('n'), 0)
    await button('Link Google').click()
    await expect(page.getByText('Google · Connected')).toBeVisible()
    await button('Remove Google').click()
    await button('Remove and sign out other devices').click()
    await expect(button('Link Google')).toBeVisible()
    await button('Link Google').click()
    await expect(page.getByText('alex@example.test')).toBeVisible()
    await button('Link Google').click()
    await expect(page.getByText('Google · Connected')).toBeVisible()
    await page.keyboard.press('Escape')
    await button('Account and settings').click()
    await button('Sign out').click()
    await page.waitForURL('**/')
    await page.goto('/authorize?state=assistant-secret&client_id=test')
    await button('Continue with Google').click()
    await expect(page.getByText('Study demo')).toBeVisible()
    assert.equal(state.preview, '?state=assistant-secret&client_id=test')
    await expect(page.getByRole('heading', { name: 'Connect your study record?' })).toBeVisible()
    assert.deepEqual(errors, [])
  },
)

test(
  'A stray or tampered callback stays on this site and never exposes a code',
  { skip: !local },
  async (t) => {
    const { page, button, capture, errors } = await setup(t, 320)
    await page.goto('/app')
    await button('Continue with Google').waitFor()
    await capture('google-login-320')
    await page.evaluate(() =>
      sessionStorage.setItem(
        'grademy-google-flow',
        JSON.stringify({
          flow: 'invalid',
          until: Date.now() + 10000,
          destination: 'https://example.invalid/app',
        }),
      ),
    )
    await page.goto('/auth/callback?code=untrusted')
    await expect(button('Continue with Google')).toBeVisible()
    assert.equal(page.url(), origin + '/app')
    await button('Use a saved key').click()
    await button('Back to sign-in').click()
    await expect(button('Continue with Google')).toBeVisible()
    await button('Use a saved key').click()
    await expect(page.locator('input[name=key]')).toBeVisible()
    await page.getByText('Lost your sign-in key?').click()
    await expect(page.getByText(/Within 15 minutes/)).toContainText('download a backup')
    await fits(page, 'Account recovery')
    assert.deepEqual(errors, [])
  },
)

test(
  'A failed Google exchange can be retried without losing the assistant request or creating a duplicate account',
  { skip: !local },
  async (t) => {
    const { page, button, state, db, capture } = await setup(t, 390)
    state.rejectOnce = true
    await page.goto('/authorize?state=assistant-secret&client_id=test')
    await button('Continue with Google').click()
    await expect(page.getByText(/We couldn’t confirm this sign-in/)).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/private broker error|GM-|New account|passkey/)
    await expect(page.locator('.auth-intro')).toHaveCount(1)
    await capture('google-retry-phone')
    await button('Create an account without Google').click()
    await expect(page.locator('input[name=name]')).toBeVisible()
    await expect(page.locator('input[name=key]')).toHaveCount(0)
    await button('Back to sign-in').click()
    await button('Continue with Google').click()
    await expect(page.getByText('alex@example.test')).toBeVisible()
    assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 0)
    await page.locator('input[name=terms]').check()
    await button('Create free account').click()
    await expect(page.getByText('Study demo')).toBeVisible()
    assert.equal(state.preview, '?state=assistant-secret&client_id=test')
    assert.equal(await db.prepare('SELECT count(*) AS n FROM users').first('n'), 1)
  },
)
