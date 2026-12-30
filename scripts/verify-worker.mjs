import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const worker = JSON.parse(readFileSync('.cloudflare/output/v1/workers/default/worker.config.json', 'utf8'))
const name = process.env.GRADEMY_WORKER || 'grademy-study'
const id = process.env.GRADEMY_DB_ID
const database = process.env.GRADEMY_DB_NAME || 'grademy-study-live'
assert.equal(worker.name, name, 'Unexpected deployment target. Do not deploy this build.')
assert.equal(worker.env?.DB?.type, 'd1', 'Missing D1 binding')
assert.equal(
  id ? worker.env.DB.id : worker.env.DB.name,
  id || database,
  'Unexpected D1 database. Do not deploy this build.',
)
assert.ok(worker.env?.ASSETS, 'Missing static assets')
const push = process.env.GRADEMY_PUSH_ENABLED === 'on'
assert.deepEqual(
  worker.triggers ?? [],
  push || process.env.GRADEMY_FEED_HOSTS ? [{ type: 'scheduled', schedule: '* * * * *' }] : [],
  'The schedule differs from enabled reminders or feed sync. Rebuild before deploying.',
)
assert.deepEqual(
  worker.env.GRADEMY_PUSH_ENABLED,
  push ? { type: 'text', value: 'on' } : undefined,
  'Unexpected reminder switch. Rebuild before deploying.',
)
for (const key of ['VAPID_SUBJECT', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) {
  assert.equal(worker.env[key]?.type, push ? 'secret' : undefined, 'Unexpected reminder binding ' + key)
  assert.ok(
    !worker.env[key] || !Object.hasOwn(worker.env[key], 'value'),
    'VAPID configuration must use secret references',
  )
}
console.log('Verified Worker and database target for ' + name)
