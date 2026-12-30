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
  upgrade: [],
  sdk: ['--import', 'tsx', '--test', 'test/journey.test.ts'],
  oauth: ['--test', 'test/oauth.e2e.mjs'],
  onboarding: ['scripts/test-browser.mjs', 'test/session-consent.e2e.mjs', 'test/recovery.e2e.mjs'],
  browser: ['scripts/test-browser.mjs'],
}
// Rehearse the previous release in the same local D1 engine as the Worker.
// Synthetic content only. The instance has no route to a hosted database.
async function previousRelease(db) {
  const subject = crypto.randomUUID(),
    owner = crypto.randomUUID(),
    work = crypto.randomUUID(),
    paper = crypto.randomUUID()
  const date = Date.parse('2026-11-04T14:30:00Z')
  const spec = {
    subjectId: subject,
    title: 'A practice exercise',
    source: 'Synthetic',
    minutes: 5,
    notesAllowed: false,
    questions: [
      {
        kind: 'written',
        prompt: 'Explain your choice.',
        topic: 'Sampling',
        marks: 2,
        explanation: 'Name the sampling method.',
      },
    ],
  }
  const draft = JSON.stringify({ answers: ['Select every fourth row.'], flags: [true], current: 0 })
  await db.batch([
    db.prepare('INSERT INTO users(id,name,created_at) VALUES(?,?,?)').bind(owner, 'Sample learner', date),
    db
      .prepare('INSERT INTO subjects(id,owner,name,topics,deadline,version) VALUES(?,?,?,?,?,3)')
      .bind(subject, owner, 'Methods', '["Sampling"]', '2027-02-03'),
    db
      .prepare(
        "INSERT INTO work(id,owner,subject_id,topic,title,kind,status,prompt,answer,version,updated_at) VALUES(?,?,?,'Sampling','Selection','lesson','completed','Why sample?','Cost',2,?)",
      )
      .bind(work, owner, subject, date),
    db
      .prepare(
        'INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,started,deadline,sealed,draft) VALUES(?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        paper,
        owner,
        subject,
        crypto.randomUUID(),
        JSON.stringify(spec),
        date,
        date,
        date + 300000,
        date + 60000,
        draft,
      ),
  ])
  return async () => {
    const row = await db
      .prepare(
        'SELECT w.answer,w.updated_at,s.deadline,p.sealed,p.draft,p.reviews FROM work w JOIN subjects s ON s.id=w.subject_id JOIN papers p ON p.subject_id=s.id WHERE s.owner=? AND w.id=? AND p.id=? AND w.version=2 AND s.version=3',
      )
      .bind(owner, work, paper)
      .first()
    assert.deepEqual(row, {
      answer: 'Cost',
      updated_at: date,
      deadline: '2027-02-03',
      sealed: date + 60000,
      draft,
      reviews: '{}',
    })
    for (const table of [
      'study_placements',
      'academic_plans',
      'effort_state',
      'effort_entries',
      'classroom_goals',
      'checkin_settings',
      'checkin_devices',
      'checkin_responses',
      'checkin_dispatch',
      'google_signins',
      'routine_permissions',
      'calendar_feeds',
    ])
      assert.equal(await db.prepare('SELECT count(*) AS n FROM ' + table).first('n'), 0, table)
    assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, [])
    await db.prepare('DELETE FROM users WHERE id=?').bind(owner).run()
    assert.equal(await db.prepare('SELECT count(*) AS n FROM papers').first('n'), 0)
  }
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
    let verifyUpgrade
    for (const file of readdirSync('migrations')
      .filter((s) => s.endsWith('.sql'))
      .sort()) {
      // Each migration in this repository consists of ordinary SQL statements.
      const sql = readFileSync('migrations/' + file, 'utf8').replace(/^--.*$/gm, '')
      const statements = sql
        .split(/;(?!\s*END;)/i)
        .map((x) => x.trim())
        .filter(Boolean)
      await db.batch(statements.map((s) => db.prepare(s)))
      if (name === 'upgrade' && file.startsWith('0015_')) {
        const incomplete = await fetch(url.origin + '/api/health')
        assert.equal(incomplete.status, 503, 'Google sign-in table is required by this release')
      }
      if (name === 'upgrade' && file.startsWith('0009_')) {
        verifyUpgrade = await previousRelease(db)
        const incomplete = await fetch(url.origin + '/api/health')
        assert.equal(incomplete.status, 503)
        assert.equal((await incomplete.json()).ready, false)
      }
    }
    const response = await fetch(url.origin + '/api/health')
    assert.ok(response.ok, 'Worker failed readiness after migrations')
    const health = await response.json()
    assert.ok(health.ready && health.oauth)
    assert.equal(health.version, pkg.version, 'Build the current Worker with npm run worker:build')
    console.log('Isolated Worker · ' + name + ' · ' + health.version)
    if (name === 'upgrade') {
      assert.ok(verifyUpgrade)
      await verifyUpgrade()
      console.log('D1 migration verified from populated 0009 · earlier answers and dates preserved')
      return
    }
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
  if (!Object.hasOwn(suites, name)) throw Error('Choose upgrade, sdk, oauth, onboarding or browser')
  await run(name)
}
