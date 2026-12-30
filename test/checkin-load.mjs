// Run with node --import tsx test/checkin-load.mjs. No account, browser, secrets or live sends.
// Same scheduler, synthetic cohort and collector on Node + SQLite and workerd + local D1.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { Miniflare } from 'miniflare'
import { openLocalDatabase } from '../src/server/local-db.ts'
import { defaultRule } from '../src/domain/checkins.ts'
import { runCheckIns } from '../src/server/checkin-dispatch.ts'

const now = Date.parse('2027-01-11T12:01:00Z')
const hour = 3600000
const size = 8
const rule = JSON.stringify({ ...defaultRule, mode: 'daily', time: '12:01' })
const key = async (kind, usage) => crypto.subtle.generateKey({ name: kind, namedCurve: 'P-256' }, true, usage)
const publicKey = async (key) =>
  Buffer.from(await crypto.subtle.exportKey('raw', key.publicKey)).toString('base64url')
const server = await key('ECDSA', ['sign', 'verify'])
const vapid = {
  publicKey: await publicKey(server),
  privateKey: (await crypto.subtle.exportKey('jwk', server.privateKey)).d,
  subject: 'mailto:operator@example.test',
}
const recipient = await publicKey(await key('ECDH', ['deriveBits']))

async function seed(db) {
  for (let n = 0; n < size; n++) {
    const owner = 'learner-' + n
    const device = 'browser-' + n
    const subscription = JSON.stringify({
      endpoint: 'https://fcm.googleapis.com/wp/' + crypto.randomUUID(),
      expirationTime: null,
      keys: {
        p256dh: recipient,
        auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
      },
    })
    await db.batch([
      db.prepare("INSERT INTO users(id,timezone) VALUES(?,'Europe/London')").bind(owner),
      db
        .prepare('INSERT INTO subjects(id,owner,name,topics) VALUES(?,?,?,?)')
        .bind(
          'subject-' + n,
          owner,
          'Fictional geography',
          JSON.stringify(['Rivers', 'Coasts', 'Mountains']),
        ),
      db
        .prepare('INSERT INTO sessions(token_hash,owner,created_at,expires_at) VALUES(?,?,?,?)')
        .bind(device, owner, now - hour, now + hour),
      db
        .prepare("INSERT INTO checkin_settings(owner,rule,timezone,refill_at) VALUES(?,?,'Europe/London',?)")
        .bind(owner, rule, now + hour),
      db
        .prepare(
          "INSERT INTO checkin_devices(owner,installation,session_hash,endpoint_hash,subscription,origin,label,created_at) VALUES(?,?,?,?,?,'https://example.test','Fixture',?)",
        )
        .bind(owner, device, device, device, subscription, now - hour),
      db
        .prepare(
          "INSERT INTO checkin_dispatch(id,owner,installation,schedule_version,local_day,occurrence,generation,due_at,expires_at,ready_at) VALUES(?,?,?,0,'2027-01-11','daily/2027-01-11',0,?,?,?)",
        )
        .bind('ready-' + n, owner, device, now, now + 900000, now),
    ])
  }
  await db
    .prepare(
      "WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<2500) INSERT INTO checkin_dispatch(id,owner,installation,schedule_version,local_day,occurrence,generation,due_at,expires_at,ready_at) SELECT 'future'||x,'learner-0','future',0,'2027-01-11','future/'||x,0,?+x,?+x,?+x FROM n",
    )
    .bind(now + hour, now + 2 * hour, now + hour)
    .run()
}

// Include SQL counts and D1 metadata when the runtime reports them. Adapt first()
// to all() in this fixture only, so row metrics include single-result reads.
async function measure(db, now, vapid, run) {
  const cost = { calls: 0, statements: 0, affected: 0, rowsRead: null, rowsWritten: null, payloadBytes: 0 }
  function capture(result) {
    cost.statements++
    const { changes, rows_read, rows_written } = result.meta
    cost.affected += changes
    if (typeof rows_read === 'number') cost.rowsRead = (cost.rowsRead ?? 0) + rows_read
    if (typeof rows_written === 'number') cost.rowsWritten = (cost.rowsWritten ?? 0) + rows_written
    return result
  }
  function wrap(statement) {
    const all = async () => {
      cost.calls++
      return capture(await statement.all())
    }
    return {
      statement,
      all,
      bind: (...args) => wrap(statement.bind(...args)),
      run: async () => {
        cost.calls++
        return capture(await statement.run())
      },
      first: async (column) => {
        const row = (await all()).results[0] ?? null
        return column === undefined ? row : (row?.[column] ?? null)
      },
    }
  }
  const measured = {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (list) => {
      cost.calls++
      return (await db.batch(list.map((w) => w.statement))).map(capture)
    },
  }
  const collector = async (_url, packet) => {
    cost.payloadBytes += packet.body.byteLength
    return new Response(null, { status: 201 })
  }
  const counts = await run(measured, { vapid, request: collector }, { now })
  return { counts, cost }
}
async function report(runtime, execute) {
  for (const load of ['eight due', 'idle']) {
    const start = performance.now()
    const result = await execute()
    const elapsedMs = Math.round(performance.now() - start)
    console.log(JSON.stringify({ runtime, load, elapsedMs, ...result }))
    assert.equal(result.counts.errors, 0)
    assert.equal(result.counts.accepted, load === 'idle' ? 0 : size)
    assert.equal(result.cost.payloadBytes, result.counts.accepted * 4096)
    if (result.cost.rowsRead !== null)
      assert.ok(result.cost.rowsRead < 1000, 'The future backlog must not be scanned')
  }
}
const local = openLocalDatabase(':memory:')
await seed(local)
await report('Node with SQLite', () => measure(local, now, vapid, runCheckIns))

// Bundle only this public decision path, never the deployed Worker or its bindings.
const entry = [
  "import {runCheckIns} from './src/server/checkin-dispatch.ts'",
  measure.toString(),
  'export default {async fetch(req,env){',
  'const {now,vapid}=await req.json()',
  'return Response.json(await measure(env.DB,now,vapid,runCheckIns))',
  '}}',
].join('\n')
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: 'js' },
  bundle: true,
  write: false,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  external: ['node:*'],
})
const config = {
  name: 'grademy-reminder-cost',
  compatibilityDate: '2026-12-10',
  compatibilityFlags: ['nodejs_compat', 'global_fetch_strictly_public'],
  env: { DB: { type: 'd1', name: 'synthetic-checkins' } },
  manifest: {
    mainModule: 'index.js',
    modules: { 'index.js': { type: 'esm', contents: bundle.outputFiles[0].text } },
  },
}
const instance = new Miniflare({
  host: '127.0.0.1',
  port: 0,
  cf: false,
  workers: [{ config, dev: { rootPath: process.cwd() } }],
})
try {
  const url = await instance.ready
  assert.equal(url.hostname, '127.0.0.1')
  const db = await instance.getD1Database('DB')
  for (const file of readdirSync('migrations')
    .filter((s) => s.endsWith('.sql'))
    .sort()) {
    const sql = readFileSync('migrations/' + file, 'utf8').replace(/^--.*$/gm, '')
    await db.batch(
      sql
        .split(/;(?!\s*END;)/i)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => db.prepare(s)),
    )
  }
  await seed(db)
  await report('workerd with local D1', async () => {
    const res = await instance.dispatchFetch(url.href, {
      method: 'POST',
      body: JSON.stringify({ vapid, now }),
    })
    if (!res.ok) throw Error((await res.text()).slice(0, 500))
    return res.json()
  })
} finally {
  await instance.dispose()
}
