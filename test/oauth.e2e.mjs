import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash, randomBytes } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { origin, visit, openBrowser } from './browser-kit.mjs'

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
      const returning = page.waitForRequest((r) => r.url().startsWith(uri + '?'))
      await button(allow ? 'Allow access' : 'Deny').click()
      const result = new URL((await returning).url())
      assert.equal(result.searchParams.get('state'), state)
      return result.searchParams
    }
    await page.goto(authorize.href)
    await button('New account').click()
    await page.locator('[name=name]').fill('Alex Sample')
    await page.locator('[name=adult]').check()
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
