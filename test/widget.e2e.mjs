import { build } from 'esbuild'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import test from 'node:test'
import { origin, openBrowser, visit, fits } from './browser-kit.mjs'

test('An SDK host opens the served widget and records a draft, help and an answer', async (t) => {
  const browser = await openBrowser(t)
  const { page, api, errors, cleanup } = await visit(browser, 390, 900)
  const client = new Client({ name: 'Widget test', version: '1.0.0' })
  try {
    await api('/api/auth/create', { name: 'Alex Sample', adult: true })
    const { key } = await api('/api/connections/key', { label: 'Widget', canWrite: true })
    const { id: subjectId } = await api('/api/study/save_course', {
      name: 'Maths',
      topics: ['Differentiation'],
      operationId: crypto.randomUUID(),
    })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        requestInit: { headers: { Authorization: 'Bearer ' + key } },
      }),
    )
    // Use an actual SDK write while a separate dashboard surface stays open.
    // No reload, shared JS store or manual focus change may be needed.
    await page.goto('/app#overview')
    await expect(page.locator('.routine')).toContainText('Nothing due in the next 7 days')
    const changed = await client.callTool({
      name: 'save_commitment',
      arguments: {
        operationId: crypto.randomUUID(),
        subjectId,
        topic: 'Differentiation',
        title: 'Practice for a quiz',
        date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
        minutes: 18,
      },
    })
    assert.ok(!changed.isError)
    await expect(page.locator('.routine')).toContainText('1 task due in the next 7 days · 18m planned', {
      timeout: 30000,
    })
    await page.getByRole('button', { name: 'Sync status' }).click()
    await expect(page.getByRole('dialog')).toContainText('Task · Connected assistant')
    await fits(page, 'sync panel')
    if (process.env.GRADEMY_CAPTURE === '1')
      await page.screenshot({ path: 'test-results/sync-panel.png', animations: 'disabled' })
    await page.getByRole('button', { name: 'Copy end-of-session prompt' }).click()
    const prompt = await page.evaluate(() => navigator.clipboard.readText())
    assert.match(prompt, /approval/)
    assert.ok(!prompt.includes(key) && !prompt.includes(subjectId))
    await page.getByRole('button', { name: 'Check now' }).click()
    await expect(page.getByRole('button', { name: 'Check now' })).toBeEnabled()
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    const interrupted = origin + '/api/sync'
    await page.route(interrupted, (r) => r.abort('internetdisconnected'))
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await expect(page.getByRole('alert')).toContainText('couldn’t check for updates')
    await expect(page.locator('.routine')).toContainText('1 task due')
    await page.unroute(interrupted)
    await page.evaluate(() => window.dispatchEvent(new Event('online')))
    await expect(page.getByRole('alert')).toHaveCount(0)
    const result = await client.callTool({
      name: 'start_practice',
      arguments: { subjectId, topic: 'Differentiation', operationId: crypto.randomUUID() },
    })
    assert.ok(!result.isError && result.structuredContent?.activity?.visual)
    const tools = await client.listTools()
    const uri = tools.tools.find((t) => t.name === 'start_practice')._meta.ui.resourceUri
    const resource = await client.readResource({ uri })
    const html = resource.contents[0].text
    const previous = await client.readResource({ uri: 'ui://grademy/practice-v1.html' })
    assert.equal(previous.contents[0].text, html)
    const host = await build({
      stdin: {
        contents: `import {AppBridge,PostMessageTransport} from '@modelcontextprotocol/ext-apps/app-bridge'
      window.mount=async({html,result})=>{
        const bridge=new AppBridge(null,{name:'Isolated test host',version:'1.0.0'},{serverTools:{},logging:{},updateModelContext:{},message:{text:{}}})
        const frame=document.querySelector("iframe")
        bridge.oncalltool=async params=>window.studyCall({name:params.name,arguments:params.arguments})
        bridge.onmessage=async ({content})=>{window.reply=content[0].text;return {isError:!!window.rejectReply}}
        bridge.onupdatemodelcontext=async()=>({})
        bridge.oninitialized=async()=>{await bridge.sendToolResult(result)}
        const transport=new PostMessageTransport(frame.contentWindow,frame.contentWindow)
        window.bridge=bridge
        await bridge.connect(transport)
        frame.srcdoc=html
      }`,
        resolveDir: process.cwd(),
      },
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      minify: true,
    })
    await page.route(origin + '/__fixture', (r) =>
      r.fulfill({
        contentType: 'text/html',
        body: '<iframe sandbox="allow-scripts" width="360" height="830"></iframe>',
      }),
    )
    await page.goto(origin + '/__fixture')
    await page.exposeFunction('studyCall', async (args) => {
      assert.ok(['submit_attempt', 'save_checkpoint', 'request_hint'].includes(args.name))
      return client.callTool(args)
    })
    await page.addScriptTag({ content: host.outputFiles[0].text })
    await page.evaluate((props) => window.mount(props), { html, result })
    const frame = page.frameLocator('iframe')
    await frame.getByRole('slider').first().waitFor()
    await frame.getByLabel('Your answer').fill('2x')
    await frame.getByText('Save draft').click()
    await expect(frame.getByText(/Draft saved/)).toBeVisible()
    const handover = await api('/api/workspace')
    assert.equal(handover.work[0].answer, '2x')
    await frame.getByText('Get a hint').click()
    await expect(frame.getByLabel('I used help')).toBeChecked()
    await frame.getByLabel('Your answer').fill('6')
    await frame.getByText('Submit answer').click()
    await expect(frame.getByText(/stored (answer|key)/)).toBeVisible()
    const work = (await api('/api/workspace')).work[0]
    assert.equal(work.status, 'completed')
    assert.equal(work.help, 'assisted')
    assert.equal(work.version, 4)
    assert.equal(work.firstAnswer, '2x')
    assert.equal(work.answer, '6')
    assert.equal(work.keyOrigin, 'built-in')
    assert.equal(work.keyMatch, work.correct)
    // Mount an original item using the same served widget. The bridge can
    // save approved state, but has no direct access to the owner's cookies.
    const custom = await client.callTool({
      name: 'issue_activity',
      arguments: {
        operationId: crypto.randomUUID(),
        subjectId,
        topic: 'Differentiation',
        mode: 'visual',
        title: 'Compare slopes',
        prompt: 'Which interval changed more?',
        steps: ['Predict the next slope', 'Explain your choice'],
        criteria: ['Compare rates'],
        visual: {
          kind: 'series',
          axis: 'Interval',
          measure: 'Slope',
          points: [
            { label: 'Early', value: -4 },
            { label: 'Late', value: 3 },
          ],
          selected: 0,
        },
      },
    })
    assert.ok(!custom.isError)
    await page.reload()
    await page.addScriptTag({ content: host.outputFiles[0].text })
    await page.evaluate((props) => window.mount(props), { html, result: custom })
    const part = page.frameLocator('iframe')
    await part.getByRole('slider', { name: 'Selected point' }).press('End')
    await part.getByLabel(/Predict the next slope/).fill('Positive')
    await part.getByText('Save draft').click()
    await expect(part.getByText(/Draft saved/)).toBeVisible()
    const current = (await api('/api/workspace')).work.find(
      (w) => w.id === custom.structuredContent.activity.id,
    )
    assert.equal(current.visual.selected, 1)
    assert.equal(current.firstAnswer, 'Positive')
    assert.deepEqual(current.details.responses, ['Positive', ''])
    assert.equal(current.status, 'open')
    await expect(part.getByText('Submit answer')).toBeDisabled()
    await part.getByLabel(/Explain your choice/).fill('The later slope is above zero.')
    await part.getByText('Submit answer').click()
    await expect(part.getByText('Waiting for feedback.')).toBeVisible()
    const finished = (await api('/api/workspace')).work.find((w) => w.id === current.id)
    assert.equal(finished.answer, 'Positive\nThe later slope is above zero.')
    assert.equal(finished.firstAnswer, 'Positive')
    assert.equal(finished.status, 'review')
    assert.equal(finished.correct, null)
    await part.getByText('Review with my tutor').click()
    await expect.poll(() => page.evaluate(() => window.reply)).toContain(finished.id)
    const card = await client.callTool({
      name: 'present_question',
      arguments: {
        topic: 'Methods 3 · Fourier series',
        prompt: 'How does each function change when you replace x with −x?',
        items: ['x²', 'x³', 'sin x'],
        choices: ['Even', 'Odd', 'Neither'],
        reasoning: 'What rule did you use?',
        hint: 'Compare f(−x) with f(x) and −f(x).',
      },
    })
    assert(!card.isError)
    assert.equal(card.structuredContent.question.hint, undefined)
    assert.equal(tools.tools.find((t) => t.name === 'present_question')._meta.ui.resourceUri, uri)
    await page.reload()
    await page.addScriptTag({ content: host.outputFiles[0].text })
    await page.evaluate((props) => window.mount(props), { html, result: card })
    const quick = page.frameLocator('iframe')
    const send = quick.getByRole('button', { name: 'Send answer to tutor' })
    await expect(send).toBeDisabled()
    await quick.getByRole('group', { name: 'x²' }).getByText('Even').click()
    await quick.getByRole('group', { name: 'x³' }).getByText('Odd').click()
    await expect(send).toBeDisabled()
    await quick.getByRole('group', { name: 'sin x' }).getByText('Odd').click()
    await quick.getByText('Get a hint').click()
    await expect(quick.getByText(/Compare f/)).toBeVisible()
    await quick.getByLabel('What rule did you use?').fill('I substituted −x.')
    await page.evaluate(() => (window.rejectReply = true))
    await send.click()
    await expect(quick.getByLabel('Reply for chat')).toHaveValue(/x² → Even/)
    await page.evaluate(() => (window.rejectReply = false))
    await send.click()
    await expect(quick.getByText('Sent to chat')).toBeVisible()
    const answer = await page.evaluate(() => window.reply)
    assert.match(answer, /sin x → Odd/)
    assert.match(answer, /I used a hint/)
    assert.match(answer, /I substituted/)
    assert.equal((await api('/api/workspace')).work.length, 2)
    const ordered = await client.callTool({
      name: 'present_question',
      arguments: {
        subjectId,
        topic: 'Differentiation',
        skill: 'Chain rule',
        prompt: 'Place these steps in order to find the slope at a point.',
        order: ['Evaluate', 'Differentiate', 'Simplify'],
        hints: ['Which operation gives a slope function?', 'First find the derivative.'],
      },
    })
    assert(!ordered.isError)
    assert.equal(ordered.structuredContent.question.hints, undefined)
    assert.equal(ordered._meta.hints.length, 2)
    await page.reload()
    await page.addScriptTag({ content: host.outputFiles[0].text })
    await page.evaluate((props) => window.mount(props), { html, result: ordered })
    const press = (name) => quick.getByRole('button', { name, exact: true }).click()
    await expect(send).toBeDisabled()
    await press('Evaluate')
    await press('Remove step 1')
    await press('Simplify')
    await press('Start over')
    await press('Differentiate')
    await press('Simplify')
    await expect(send).toBeDisabled()
    await press('Evaluate')
    await press('Get a hint')
    await expect(quick.getByText(/Which operation/)).toBeVisible()
    await expect(quick.getByText(/First find/)).toHaveCount(0)
    await press('Next hint')
    await expect(quick.getByText(/First find/)).toBeVisible()
    await press('Explain first')
    await expect.poll(() => page.evaluate(() => window.reply)).toContain('simpler worked example')
    await send.click()
    await expect.poll(() => page.evaluate(() => window.reply)).toContain('1. Differentiate')
    const response = await page.evaluate(() => window.reply)
    assert.ok(!response.includes(subjectId))
    assert.match(response, /used 2 hints/)
    assert.match(response, /asked for an explanation/)
    assert.match(response, /2. Simplify\n3. Evaluate/)
    await press('Harder')
    await expect.poll(() => page.evaluate(() => window.reply)).toContain('more challenging')
    await press('Easier')
    await expect.poll(() => page.evaluate(() => window.reply)).toContain('simpler question')
    assert.equal((await api('/api/workspace')).work.length, 2)
    assert.deepEqual(errors, [])
  } catch (e) {
    if (errors.length) t.diagnostic(errors.join(', '))
    throw e
  } finally {
    await client.close()
    await cleanup()
  }
})
