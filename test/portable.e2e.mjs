import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, sep, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { unzipSync } from 'fflate'
import { setTimeout as pause } from 'node:timers/promises'
import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

test('An extracted laptop build keeps the same study record after a restart without node_modules', async () => {
  const parent = resolve(tmpdir())
  const directory = mkdtempSync(join(parent, 'grademy-portable-'))
  const port = 44236
  const origin = 'http://127.0.0.1:' + port
  let child
  async function stop() {
    if (child?.exitCode === null && child?.signalCode === null) {
      const end = once(child, 'exit')
      child.kill()
      await end
    }
  }
  async function start(adaptive = true) {
    child = spawn(process.execPath, ['start.mjs'], {
      windowsHide: true,
      cwd: directory,
      stdio: 'inherit',
      env: {
        ...process.env,
        GRADEMY_PUSH_ENABLED: 'off',
        GRADEMY_CATALOGUE: 'off',
        GRADEMY_ADAPTIVE: adaptive ? 'on' : 'off',
        GRADEMY_DATABASE: join(directory, 'sample.sqlite'),
        GRADEMY_ORIGIN: origin,
        PORT: String(port),
        GRADEMY_BIND: '127.0.0.1',
      },
    })
    for (let i = 0; i < 140; i++) {
      if (child.exitCode !== null) throw Error('Laptop package failed to start')
      if ((await fetch(origin + '/api/health').catch(() => null))?.ok) return
      await pause(100)
    }
    throw Error('Laptop package failed readiness')
  }
  let cookie = ''
  async function api(path, body) {
    const r = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, 'X-Grademy': '1', 'Content-Type': 'application/json', cookie },
      body: body ? JSON.stringify(body) : undefined,
    })
    assert.equal(r.status, 200, path)
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    return r.json()
  }
  try {
    const data = unzipSync(readFileSync('build/grademy-local.zip'))
    for (const [name, file] of Object.entries(data)) {
      const out = resolve(directory, name)
      assert.ok(out.startsWith(directory + sep))
      mkdirSync(dirname(out), { recursive: true })
      writeFileSync(out, file)
    }
    await start()
    assert.equal((await api('/api/health')).oauth, false)
    const home = await (await fetch(origin + '/app')).text()
    assert.ok(home.includes('/assets/'))
    const { key } = await api('/api/auth/create', { name: 'Alex Sample', adult: true, timezone: 'UTC' })
    for (const path of ['/study-push.js', '/manifest.webmanifest']) {
      const response = await fetch(origin + path)
      assert.ok(response.ok)
      assert.doesNotMatch(await response.text(), /<html/i)
    }
    const { id, version } = await api('/api/study/save_course', {
      name: 'Geography',
      topics: ['Measuring change'],
      operationId: crypto.randomUUID(),
    })
    const topic = 'Compare two transects'
    const original = (await api('/api/workspace')).subjects[0].outline[0]
    const date = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
    const proposal = {
      subjectId: id,
      version,
      objectives: [{ id: original.id, label: topic }],
      sources: [
        {
          title: 'Field notes',
          origin: 'material',
          location: 'Row 5',
          excerpt: 'The starting markers differ.',
          topics: [topic],
        },
      ],
      tasks: [{ title: 'Evaluate the method', minutes: 25, date, topic }],
    }
    const { preview } = await api('/api/course/preview', { proposal })
    const change = { operationId: crypto.randomUUID(), confirm: true, preview, proposal }
    const receipt = await api('/api/course/apply', change)
    const state = await api('/api/workspace')
    const sourceId = state.subjects[0].materials[0].id
    const { id: workId } = await api('/api/study/record_study', {
      subjectId: id,
      topic: 'Measuring change',
      sourceId,
      operationId: crypto.randomUUID(),
      mode: 'practice',
      kind: 'check',
      title: 'Fair comparisons',
      prompt: 'Can we compare these sections?',
      answer: 'The markers describe different places.',
      help: 'independent',
    })
    const pin = { date, minutes: 10, commitmentId: state.commitments[0].id }
    await api('/api/schedule', {
      version: 0,
      confirm: true,
      operationId: crypto.randomUUID(),
      days: [{ date, minutes: 15 }],
      pins: [pin],
    })
    await api('/api/placement', {
      subjectId: id,
      version: 0,
      subjectVersion: state.subjects[0].version,
      confirm: true,
      operationId: crypto.randomUUID(),
      action: 'class',
      position: { label: 'Field methods · lesson 2' },
    })
    const proposalTime = {
      version: 0,
      change: {
        rules: [{ kind: 'class', subjectId: id, date, start: '09:00', end: '09:50', repeat: 'once' }],
      },
    }
    const times = await api('/api/academic/preview', proposalTime)
    assert.equal(times.canApply, true, JSON.stringify(times.issues))
    await api('/api/academic/apply', {
      ...proposalTime,
      confirm: true,
      previewId: times.previewId,
      operationId: crypto.randomUUID(),
    })
    await api('/api/effort', {
      version: 0,
      action: 'report',
      subjectId: id,
      minutes: 8,
      operationId: crypto.randomUUID(),
    })
    const reader = await api('/api/connections/key', { label: 'Laptop tutor', canWrite: false })
    for (const enabled of [false, true]) {
      await stop()
      cookie = ''
      await start(enabled)
      await api('/api/auth/key', { key })
      assert.deepEqual(await api('/api/course/apply', change), receipt)
      const reopened = await api('/api/workspace')
      assert.equal(reopened.subjects[0].name, 'Geography')
      assert.equal(reopened.subjects[0].outline[0].id, original.id)
      assert.equal(reopened.subjects[0].materials[0].excerpt, 'The starting markers differ.')
      assert.deepEqual(reopened.schedule.pins, [pin])
      assert.equal(reopened.placements[0].position.label, 'Field methods · lesson 2')
      assert.equal(reopened.academic.rules[0].kind, 'class')
      assert.equal(reopened.effort.entries[0].minutes, 8)
      const settings = await api('/api/checkins')
      assert.equal(settings.rule.mode, 'visit')
      assert.equal(settings.publicKey, undefined)
      assert.equal(settings.device, undefined)
      // This SDK lives with the test runner. The extracted service must be
      // able to answer a normal MCP client with no installed dependencies.
      const client = new Client({ name: 'Portable smoke test', version: '1.0.0' })
      try {
        await client.connect(
          new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
            requestInit: { headers: { Authorization: 'Bearer ' + reader.key } },
          }),
        )
        const remote = await client.callTool({
          name: 'get_study_context',
          arguments: { subjectId: id, start: 'direct' },
        })
        assert.ok(!remote.isError)
        assert.equal(remote.structuredContent.canSave, false)
        assert.equal(remote.structuredContent.opening.action, 'teach')
        const effort = await client.callTool({ name: 'get_effort', arguments: { subjectId: id } })
        assert.deepEqual(
          effort.structuredContent.entries.map((entry) => entry.minutes),
          [8],
        )
        const denied = await client.callTool({
          name: 'save_effort',
          arguments: {
            action: 'report',
            version: 1,
            subjectId: id,
            minutes: 10,
            operationId: crypto.randomUUID(),
          },
        })
        assert.equal(denied.isError, true)
      } finally {
        await client.close()
      }
      assert.equal(reopened.commitments.length, 1)
      assert.equal(reopened.work.length, 1)
      assert.equal(reopened.work[0].id, workId)
      assert.equal(reopened.work[0].topic, topic)
      assert.equal(reopened.work[0].details.sourceId, sourceId)
      assert.equal(reopened.work[0].correct, null)
      assert.equal(reopened.plan.reviews.length, enabled ? 1 : 0)
    }
    await api('/api/auth/delete', { confirm: 'DELETE' })
  } finally {
    await stop()
    assert.ok(directory.startsWith(parent + sep + 'grademy-portable-') && dirname(directory) === parent)
    rmSync(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
})
