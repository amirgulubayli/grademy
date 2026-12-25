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
console.log('Verified Worker and database target for ' + name)
