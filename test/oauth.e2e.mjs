import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect } from '@playwright/test'
import { chooseKey, origin, visit, openBrowser, fits, local } from './browser-kit.mjs'

async function send(endpoint, body) {
  assert.equal(new URL(endpoint).origin, origin)
  const form = body instanceof URLSearchParams
  const r = await fetch(endpoint, {
    method: 'POST',
    body: form ? body : JSON.stringify(body),
    headers: form ? {} : { 'Content-Type': 'application/json' },
  })
  const data = await r.json()
  if (!r.ok)
    throw Error(new URL(endpoint).pathname + ' ' + r.status + ' ' + data.error + ' ' + data.error_description)
  return data
}

test('A learner approves a registered client, resumes, refreshes and revokes it', async (t) => {
  const health = await (await fetch(origin + '/api/health')).json()
  assert.ok(health.ready && health.oauth, 'Test requires the Workers OAuth deployment')
  const browser = await openBrowser(t)
  const { page, button, api, errors, cleanup } = await visit(browser, 390, 844)
  try {
    const info = await (await fetch(origin + '/.well-known/oauth-authorization-server')).json()
    assert.equal(info.issuer, origin)
    const uri = 'http://127.0.0.1:45678/callback'
    const resource = origin + '/mcp'
    const scope = 'study:read study:write offline_access'
    const client = await send(info.registration_endpoint, {
      client_name: 'Study handover test',
      redirect_uris: [uri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope,
    })
    const client_id = client.client_id
    assert.ok(client_id)
    const verifier = randomBytes(48).toString('base64url')
    const challenge = createHash('sha256').update(verifier).digest('base64url')
    const state = randomBytes(20).toString('base64url')
    const authorize = new URL(info.authorization_endpoint)
    assert.equal(authorize.origin, origin)
    authorize.search = new URLSearchParams({
      client_id,
      scope,
      redirect_uri: uri,
      response_type: 'code',
      resource,
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })
    await page.route(uri + '**', (r) =>
      r.fulfill({ status: 200, contentType: 'text/html', body: 'Received' }),
    )
    const decide = async (allow) => {
      await button(allow ? 'Allow access' : 'Deny').waitFor()
      await expect(page.getByRole('heading', { name: 'Connect your study record?' })).toBeVisible()
      await expect(page.getByText(/is an unverified name/)).toContainText('Study handover test')
      await expect(page.getByRole('list')).toContainText('Read subjects')
      await expect(page.getByRole('list')).toContainText('Save and edit')
      await expect(page.getByRole('list')).toContainText('Stay connected')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await fits(page, 'approval on a phone')
      const returning = page.waitForRequest((r) => r.url().startsWith(uri + '?'))
      await button(allow ? 'Allow access' : 'Deny').click()
      const result = new URL((await returning).url())
      assert.equal(result.searchParams.get('state'), state)
      return result.searchParams
    }
    await page.goto(authorize.href)
    await chooseKey(page)
    await page.locator('[name=name]').fill('Alex Sample')
    await page.locator('[name=terms]').check()
    await button('Create free account').click()
    await button('I’ve saved my key').click()
    assert.equal((await decide(false)).get('error'), 'access_denied')
    assert.equal((await api('/api/connections')).providers.length, 0)
    await page.goto(authorize.href)
    const code = (await decide(true)).get('code')
    assert.ok(code)
    const initial = await send(
      info.token_endpoint,
      new URLSearchParams({
        grant_type: 'authorization_code',
        client_id,
        redirect_uri: uri,
        code,
        resource,
        code_verifier: verifier,
      }),
    )
    assert.ok(initial.refresh_token && initial.access_token)
    const grants = await api('/api/connections')
    assert.equal(grants.providers.length, 1)
    assert.ok(grants.providers[0].hasStatus)
    assert.ok(!grants.providers[0].readAt && !grants.providers[0].savedAt)
    assert.ok(!('statusId' in grants.providers[0]))
    const use = async (token) => {
      const c = new Client({ name: 'Handover test', version: '1.0.0' })
      await c.connect(
        new StreamableHTTPClientTransport(new URL(resource), {
          requestInit: { headers: { Authorization: 'Bearer ' + token } },
        }),
      )
      return c
    }
    const x = await use(initial.access_token)
    const first = await x.callTool({ name: 'get_study_context', arguments: {} })
    assert.ok(!first.isError)
    assert.deepEqual(first.structuredContent?.subjects, [])
    const read = (await api('/api/connections')).providers[0]
    assert.ok(read.readAt && !read.savedAt)
    const saved = await x.callTool({
      name: 'save_course',
      arguments: { operationId: crypto.randomUUID(), name: 'Calculus', topics: ['Differentiation'] },
    })
    assert.ok(saved.structuredContent?.id)
    await x.close()
    const resumed = await send(
      info.token_endpoint,
      new URLSearchParams({
        client_id,
        resource,
        grant_type: 'refresh_token',
        refresh_token: initial.refresh_token,
      }),
    )
    const y = await use(resumed.access_token)
    const again = await y.callTool({ name: 'get_study_context', arguments: {} })
    assert.ok(!again.isError)
    assert.equal(again.structuredContent?.subjects[0]?.name, 'Calculus')
    const brief = await y.callTool({
      name: 'get_study_brief',
      arguments: { subjectId: saved.structuredContent.id },
    })
    assert.match(brief.structuredContent?.markdown, /Differentiation/)
    const course = await y.callTool({
      name: 'get_course',
      arguments: { subjectId: saved.structuredContent.id },
    })
    assert.ok(!course.isError && JSON.stringify(course.structuredContent).includes('Calculus'))
    const status = (await api('/api/connections')).providers[0]
    assert.equal(status.savedAt, saved.structuredContent.savedAt)
    assert.ok(status.readAt >= read.readAt)
    await page.goto('/app#connections')
    await page.getByText(/Connected · Can save · Checked .* · Saved /).waitFor()
    await y.close()
    await api('/api/connections/revoke', { type: 'oauth', id: grants.providers[0].id })
    assert.equal((await api('/api/connections')).providers.length, 0)
    const denied = await fetch(resource, { headers: { Authorization: 'Bearer ' + resumed.access_token } })
    assert.equal(denied.status, 401)
    assert.deepEqual(errors, [])
  } catch (e) {
    const alert = await page
      .getByRole('alert')
      .first()
      .textContent({ timeout: 500 })
      .catch(() => '')
    if (alert) t.diagnostic(alert)
    throw e
  } finally {
    await cleanup()
  }
})

test('Hosted prompt and permission states at phone and desktop widths', { skip: !local }, async (t) => {
  // The existing test above exercises real OAuth. Loopback addresses use the
  // desktop UI, so render the same Worker build at a local HTTPS fixture here.
  const browser = await openBrowser(t)
  const { page, button, link, errors, api, cleanup } = await visit(browser, 390, 844)
  const site = 'https://grademy.test'
  const grant = { id: 'fixture', host: 'Claude', createdAt: 10, scope: ['study:read', 'study:write'] }
  let providers = [],
    paused = false,
    offline = false
  const advice = page.locator('.setup-intro')
  const line = page.locator('.connection-line [role=status]')
  const refresh = () => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const capture = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await fits(page, name)
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/hosted-' + name + '.png', animations: 'disabled' })
  }
  try {
    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      if (url.origin !== site || request.method() !== 'GET') return route.abort()
      if (url.pathname === '/api/connections' && offline)
        return route.fulfill({ status: 503, json: { error: 'No status' } })
      if (url.pathname === '/api/connections')
        return route.fulfill({ json: { oauth: true, keys: [], passkeys: [], pass: null, providers } })
      if (url.pathname === '/api/auth/session') {
        const session = await api('/api/auth/session')
        if (session.profile) session.profile.preferences.pauseSaves = paused
        return route.fulfill({ json: session })
      }
      if (url.pathname.startsWith('/api/'))
        return route.fulfill({ json: await api(url.pathname + url.search) })
      const response = await page.request.get(origin + url.pathname + url.search)
      await route.fulfill({ response })
    })
    await page.goto(site + '/setup?ai=Claude&code=never-copy')
    await expect(button('Claude')).toHaveAttribute('aria-pressed', 'true')
    await expect(link('Open Claude')).toHaveAttribute('href', 'https://claude.ai/new')
    await expect(advice).toContainText('Paste this prompt into Claude')
    await capture('setup-390')
    await button('Copy this prompt').click()
    await button('Copied').waitFor()
    await expect(link('Open Claude')).toBeVisible()
    const prompt = await page.evaluate(() => navigator.clipboard.readText())
    assert.ok(prompt.includes(site + '/setup?ai=Claude&step=connect'))
    assert.doesNotMatch(prompt, /OAuth|Streamable HTTP|\/mcp|canSave|receipt/i)
    assert.ok(!prompt.includes('never-copy'))
    await api('/api/auth/create', { name: 'Alex Sample', adult: true })
    await refresh()
    await expect(line).toHaveText('Waiting for access')
    providers = [{ ...grant, host: 'ChatGPT', readAt: 15 }]
    await button('Check connection').click()
    await expect(line).toHaveText('Waiting for access')
    providers = [grant]
    await refresh()
    await expect(line).toHaveText('Claude · Access approved')
    await expect(advice).toContainText('Which subjects can you see')
    providers = [{ ...grant, readAt: 20, scope: ['study:read'] }]
    await refresh()
    await expect(line).toHaveText('Claude · Connected · Read only')
    await expect(advice).toContainText('paste it into History')
    providers = [{ ...grant, readAt: 20, savedAt: Date.now() }]
    paused = true
    await refresh()
    await expect(line).toContainText('AI saves paused')
    await expect(advice).toContainText('Teaching preferences')
    paused = false
    await refresh()
    await expect(line).toHaveText(/^Claude · Saved [^·]+$/)
    await expect(link('View progress')).toHaveAttribute('href', '/app#progress')
    await expect(advice).toContainText('what to practise next')
    await capture('saved-390')
    offline = true
    await refresh()
    await expect(line).toHaveText('Couldn’t check access')
    await expect(advice).toContainText('Check your connection again')
    offline = false
    providers = [...providers, { ...grant, id: 'second', createdAt: 40 }]
    await refresh()
    await expect(line).toHaveText('Claude · Access approved')
    providers = []
    await refresh()
    await expect(line).toHaveText('Waiting for access')
    await button('ChatGPT').click()
    await expect(line).toHaveCount(0)
    await expect(link('Open ChatGPT')).toHaveAttribute('href', 'https://chatgpt.com/')
    await page.setViewportSize({ width: 1280, height: 840 })
    await capture('setup-1280')
    await expect(page.locator('.server-url code')).toHaveText(site + '/mcp')
    await expect(link('Open ChatGPT Plugins')).toHaveAttribute('href', 'https://chatgpt.com/plugins')
    await expect(page.locator('.connection-steps li')).toHaveCount(3)
    await expect(page.locator('.connection-steps')).toContainText('Add custom MCP server')
    await expect(page.locator('.connection-steps')).toContainText('Type @ and select Grademy')
    await expect(button('Copy this prompt')).toBeVisible()
    await expect(page.locator('.setup-intro')).toContainText('connect Grademy once')
    await expect(button('Setup help')).toHaveCount(0)
    await capture('manual-1280')
    await button('Copy address').click()
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(site + '/mcp')
    await page.setViewportSize({ width: 390, height: 844 })
    const guide = prompt.match(/\[Connect Grademy to Claude\]\(([^)]+)\)/)?.[1]
    assert.equal(guide, site + '/setup?ai=Claude&step=connect')
    await page.goto(guide)
    await expect(advice).toContainText('Already sent the prompt in Claude?')
    await expect(button('Back to setup')).toHaveCount(0)
    await expect(page.locator('.server-url code')).toHaveText(site + '/mcp')
    await expect(link('Open Claude Connectors')).toHaveAttribute(
      'href',
      'https://claude.ai/customize/connectors',
    )
    await expect(page.locator('.connection-steps')).toContainText('Automatic registration')
    await expect(button('Copy this prompt')).toBeVisible()
    await page.goto(site + '/setup?ai=ChatGPT&method=draw&step=connect&code=never-copy')
    await expect(page.locator('.connection-steps')).toContainText('Sketch a labelled diagram')
    await expect(page.locator('.connection-steps')).not.toContainText('never-copy')
    await expect(link('Start a new chat')).toHaveAttribute('href', 'https://chatgpt.com/')
    await capture('manual-390')
    await expect(button('Setup help')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /Clear lesson choice/ })).toBeVisible()
    await button('View prompt').click()
    await expect(page.getByLabel('Suggested prompt')).toHaveValue(/ai=ChatGPT&method=draw&step=connect/)
    await page.reload()
    await expect(page.locator('.connection-steps')).toBeVisible()
    await button('Gemini').click()
    providers = [{ ...grant, host: 'Google Connected Apps', readAt: 20 }]
    await refresh()
    await expect(line).toHaveText('Google Connected Apps · Connected')
    await page.setViewportSize({ width: 320, height: 660 })
    await fits(page, 'Gemini on a small phone')
    await expect(link('Open Gemini')).toHaveAttribute('href', 'https://gemini.google.com/app')
    await expect(page.locator('.connection-steps')).toBeHidden()
    await page.getByText('Set up again', { exact: true }).click()
    await expect(page.locator('.connection-steps')).toBeVisible()
    providers = []
    await refresh()
    await expect(link('Open Gemini Connected Apps')).toHaveAttribute('href', 'https://gemini.google.com/apps')
    await fits(page, 'Gemini setup instructions on a small phone')
    await button('Use without connecting').click()
    await expect(line).toHaveCount(0)
    await expect(page.getByText(/study without connecting/)).toBeVisible()

    // The same account can return through login-first setup. An unrelated
    // Google connection must not count as a ChatGPT connection.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto(site + '/app?setup=1&ai=ChatGPT')
    const setup = page.getByRole('dialog', { name: 'Connect your AI' })
    await expect(setup).toBeVisible()
    await expect(button('ChatGPT')).toHaveAttribute('aria-pressed', 'true')
    await expect(setup.getByLabel('Suggested prompt')).toHaveCount(0)
    await expect(line).toHaveCount(0)
    await capture('account-390')
    await button('Copy this prompt').click()
    await expect(line).toHaveText('Waiting for access')
    providers = [{ ...grant, host: 'ChatGPT' }]
    await refresh()
    await expect(line).toHaveText('ChatGPT · Access approved')
    await expect(advice).toContainText('type @ and select Grademy')
    providers = [{ ...grant, host: 'ChatGPT', readAt: 40 }]
    await refresh()
    await expect(line).toHaveText('ChatGPT · Connected')
    await expect(advice).toContainText('what you’re studying')
    await capture('connected-390')
    await button('View progress').click()
    await expect(setup).toHaveCount(0)
    await expect(link('Open ChatGPT')).toBeVisible()
    await button('Copy first lesson prompt').click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('Ask before saving')
    providers = [{ ...grant, host: 'ChatGPT', readAt: 40, scope: ['study:read'] }]
    await refresh()
    await expect(page.getByText(/ChatGPT · Connected · Read only/)).toBeVisible()
    await capture('first-lesson-390')
    await page.reload()
    await button('Copy first lesson prompt').click()
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('Keep this lesson in chat')
    providers = []
    await refresh()
    await expect(link('Open ChatGPT')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Progress')
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Progress')
    await expect(setup).toHaveCount(0)
    assert.deepEqual(errors, [])
  } finally {
    await cleanup()
  }
})
