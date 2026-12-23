import { Miniflare } from 'miniflare'
import { resolve } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import assert from 'node:assert/strict'

// Run the Worker artifact on loopback, with the built assets and an isolated D1.
// A fresh instance per suite keeps rate counters separate. No cloud credentials,
// remote D1 binding or previously configured test origin are needed.
const root = resolve('.cloudflare/output/v1/workers/default')
const configPath = resolve(root, 'worker.config.json')
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const suites = {
  sdk: ['--import', 'tsx', '--test', 'test/journey.test.ts'],
  oauth: ['--test', 'test/oauth.e2e.mjs'],
  browser: ['scripts/test-browser.mjs'],
}
async function run(name) {
  const config = JSON.parse(readFileSync(configPath, 'utf8'))
  config.name = 'grademy-check'
  config.env = { ASSETS: config.env.ASSETS, DB: { type: 'd1', name: 'disposable-grademy' } }
  config.assets = { ...config.assets, directory: resolve(root, 'assets'), hasUserWorker: true }
  config.manifest = {
    mainModule: 'index.js',
    modules: {
      'index.js': { type: 'esm', contents: readFileSync(resolve(root, 'bundle/index.js'), 'utf8') },
    },
  }
  const instance = new Miniflare({
    host: '127.0.0.1',
    port: 0,
    cf: false,
    workers: [{ config, dev: { rootPath: root } }],
  })
  try {
    const url = await instance.ready
    assert.equal(url.hostname, '127.0.0.1')
    const db = await instance.getD1Database('DB')
    for (const file of readdirSync('migrations')
      .filter((s) => s.endsWith('.sql'))
      .sort()) {
      // Each migration in this repository consists of ordinary SQL statements.
      const sql = readFileSync('migrations/' + file, 'utf8').replace(/^--.*$/gm, '')
      const statements = sql
        .split(';')
        .map((x) => x.trim())
        .filter(Boolean)
      await db.batch(statements.map((s) => db.prepare(s)))
    }
    const response = await fetch(url.origin + '/api/health')
    assert.ok(response.ok, 'Worker failed readiness after migrations')
    const health = await response.json()
    assert.ok(health.ready && health.oauth)
    assert.equal(health.version, pkg.version, 'Build the current Worker with npm run worker:build')
    console.log('Isolated Worker · ' + name + ' · ' + health.version)
    const child = spawn(process.execPath, suites[name], {
      stdio: 'inherit',
      windowsHide: true,
      env: { ...process.env, GRADEMY_TEST_ORIGIN: url.origin },
    })
    const [code] = await once(child, 'exit')
    assert.equal(code, 0, name + ' checks failed')
  } finally {
    await instance.dispose()
  }
}
const args = process.argv.slice(2)
for (const name of args.length ? args : Object.keys(suites)) {
  if (!Object.hasOwn(suites, name)) throw Error('Choose sdk, oauth or browser')
  await run(name)
}
