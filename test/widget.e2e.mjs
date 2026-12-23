import { build } from 'esbuild'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { expect } from '@playwright/test'
import assert from 'node:assert/strict'
import test from 'node:test'
import { origin, openBrowser, visit } from './browser-kit.mjs'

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
    const result = await client.callTool({
      name: 'start_practice',
      arguments: { subjectId, topic: 'Differentiation', operationId: crypto.randomUUID() },
    })
    assert.ok(!result.isError && result.structuredContent?.activity?.visual)
    const tools = await client.listTools()
    const uri = tools.tools.find((t) => t.name === 'start_practice')._meta.ui.resourceUri
    const resource = await client.readResource({ uri })
    const html = resource.contents[0].text
    const host = await build({
      stdin: {
        contents: `import {AppBridge,PostMessageTransport} from '@modelcontextprotocol/ext-apps/app-bridge'
      window.mount=async({html,result})=>{
        const bridge=new AppBridge(null,{name:'Isolated test host',version:'1.0.0'},{serverTools:{},logging:{},updateModelContext:{}})
        const frame=document.querySelector("iframe")
        bridge.oncalltool=async params=>window.studyCall({name:params.name,arguments:params.arguments})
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
    assert.deepEqual(errors, [])
  } catch (e) {
    if (errors.length) t.diagnostic(errors.join(', '))
    throw e
  } finally {
    await client.close()
    await cleanup()
  }
})
