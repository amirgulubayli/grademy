import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, sep, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { unzipSync } from 'fflate'
import { setTimeout as pause } from 'node:timers/promises'
import test from 'node:test'
import assert from 'node:assert/strict'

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
  async function start() {
    child = spawn(process.execPath, ['start.mjs'], {
      windowsHide: true,
      cwd: directory,
      stdio: 'inherit',
      env: {
        ...process.env,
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
    const { key } = await api('/api/auth/create', { name: 'Alex Sample', adult: true })
    await api('/api/study/save_course', { name: 'Geography', operationId: crypto.randomUUID() })
    await stop()
    cookie = ''
    await start()
    await api('/api/auth/key', { key })
    assert.equal((await api('/api/workspace')).subjects[0].name, 'Geography')
    await api('/api/auth/delete', { confirm: 'DELETE' })
  } finally {
    await stop()
    assert.ok(directory.startsWith(parent + sep + 'grademy-portable-') && dirname(directory) === parent)
    rmSync(directory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 })
  }
})
