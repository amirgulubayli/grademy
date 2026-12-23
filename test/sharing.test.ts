import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openLocalDatabase } from '../src/server/local-db'
import { sharingRoute } from '../src/server/sharing'
import { ApiError } from '../src/server/http'
import type { Profile } from '../src/domain/types'
import type { Scope, SharingData } from '../src/domain/sharing'

async function setup() {
  const db = openLocalDatabase(':memory:')
  await db.exec(`INSERT INTO users(id,name) VALUES ('a','Alice'),('b','Bea'),('c','Cam'),('d','Dan');
    INSERT INTO subjects(id,owner,name) VALUES ('math','a','Math'),('geo','a','Secret subject'),('art','d','Art');
    INSERT INTO work(id,owner,subject_id,topic,title,kind,status,prompt,answer,feedback) VALUES
      ('one','a','math','Fractions','Secret title','check','completed','Half?','1/2','Secret feedback'),
      ('two','a','math','Secret topic','Draft','check','open','Secret','Secret','Secret');`)
  async function send<T = unknown>(user: string, body?: unknown, now = 1) {
    const origin = 'https://example.org'
    const request = new Request(
      origin + '/api/sharing',
      body ? { method: 'POST', body: JSON.stringify(body) } : undefined,
    )
    const response = await sharingRoute(request, {
      db,
      origin,
      now,
      user: { id: user, role: 'teacher' } as Profile,
    })
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return (await response.json()) as T
  }
  const view = (user: string, now?: number) => send<SharingData>(user, undefined, now)
  async function invite(scope: Scope, target: string, owner = 'a') {
    const { detail } = await send<{ detail: string }>(owner, { action: 'preview', scope, target })
    return send<{ id: string; token: string }>(owner, { action: 'invite', scope, target, detail, days: 7 })
  }
  async function connect(scope: Scope, target: string, guest = 'b', owner = 'a') {
    const { id, token } = await invite(scope, target, owner)
    await send(guest, { action: 'claim', token })
    await send(owner, { action: 'approve', id, claimant: guest })
    return id
  }
  return { db, send, view, invite, connect }
}

test('GET is passive, only one claimant wins and the owner must confirm that account', async () => {
  const { db, send, view, invite } = await setup()
  const { id, token } = await invite('family', 'math')
  assert.ok(!JSON.stringify(await db.prepare('SELECT * FROM shares').all()).includes(token))
  const claim = { action: 'claim', token }
  await view('b')
  await assert.rejects(send('a', claim), ApiError)
  const race = await Promise.allSettled([send('b', claim), send('c', claim)])
  assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1)
  const guest = (await view('a')).links[0].claimant!
  const other = guest === 'b' ? 'c' : 'b'
  assert.doesNotMatch(JSON.stringify(await view(guest)), /Alice|Math/)
  const approval = { action: 'approve', id, claimant: guest }
  await assert.rejects(send(other, approval), ApiError)
  await assert.rejects(send('a', { ...approval, claimant: other }), ApiError)
  await send('a', approval)
  await assert.rejects(send(other, claim), ApiError)
  assert.deepEqual((await view(other)).links, [])
  assert.deepEqual((await view(guest, 7 * 86400000 + 1)).links, [])
  const expired = await invite('friend', 'math')
  await assert.rejects(send('b', { action: 'claim', token: expired.token }, 86400001), ApiError)
})

test('family counts update independently while friend and tutor snapshots stay frozen', async () => {
  const { db, send, view, connect } = await setup()
  await db
    .prepare("UPDATE work SET reflection=? WHERE id='one'")
    .bind(JSON.stringify({ signal: 'start', via: 'learner', at: 1, step: 'Secret step' }))
    .run()
  const first = await connect('family', 'math')
  await connect('family', 'art', 'b', 'd')
  await connect('friend', 'math', 'c')
  const tutor = await connect('tutor', 'one', 'd')
  await assert.rejects(send('c', { action: 'preview', scope: 'tutor', target: 'one' }), ApiError)
  await assert.rejects(send('a', { action: 'preview', scope: 'tutor', target: 'two' }), ApiError)
  await db.exec("UPDATE work SET status='completed',answer='Secret revision'")
  const family = JSON.stringify(await view('b'))
  assert.match(family, /2 completed/)
  assert.doesNotMatch(family, /Secret|1\/2/)
  assert.match(JSON.stringify(await view('c')), /1 completed/)
  assert.doesNotMatch(JSON.stringify(await view('c')), /Secret|reflection/)
  const brief = JSON.stringify(await view('d'))
  assert.match(brief, /1\/2/)
  assert.doesNotMatch(brief, /Secret/)
  const suggest = { action: 'suggest', id: tutor, text: 'Try thirds' }
  await assert.rejects(send('b', suggest), ApiError)
  await send('d', suggest)
  assert.match(JSON.stringify(await view('a')), /Try thirds/)
  await send('a', { action: 'revoke', id: first })
  assert.deepEqual(
    (await view('b')).links.map((l) => l.person),
    ['Dan'],
  )
  await send('d', { action: 'revoke', id: tutor })
  await assert.rejects(send('d', suggest), ApiError)
})

test('changed previews, stale sessions and deleted records cannot release private work', async () => {
  const { db, send, view, connect, invite } = await setup()
  const selection = { scope: 'tutor', target: 'one' }
  const { detail } = await send<{ detail: string }>('a', { action: 'preview', ...selection })
  await db.exec("UPDATE work SET answer='New' WHERE id='one'")
  await assert.rejects(send('a', { action: 'invite', ...selection, detail, days: 1 }), ApiError)
  const { token, id } = await invite('friend', 'math')
  await assert.rejects(send('c', { action: 'claim', token, actor: 'b' }), ApiError)
  await send('a', { action: 'revoke', id })
  await assert.rejects(send('b', { action: 'claim', token }), ApiError)
  await connect('tutor', 'one')
  await db.exec("DELETE FROM work WHERE id='one'")
  assert.deepEqual((await view('b')).links, [])
  await connect('family', 'math')
  await db.exec("DELETE FROM users WHERE id='b'")
  assert.deepEqual((await view('a')).links, [])
})

test('class isolation, deliberate submissions, reviewed revisions, withdrawal and archive', async () => {
  const { send, view, connect } = await setup()
  for (const owner of ['a', 'd']) await send(owner, { action: 'create', name: 'Group ' + owner })
  const room = (await view('a')).rooms[0].id
  const membership = await connect('class', room)
  await connect('class', room, 'c')
  const assign = { action: 'assign', id: room, topic: 'Angles', question: 'Right angle?', due: '2027-01-02' }
  await assert.rejects(send('d', assign), ApiError)
  await send('a', assign)
  const task = (await view('b')).tasks[0]
  const submit = { action: 'submit', id: task.id, membership, answer: '80', revision: 1 }
  await assert.rejects(send('c', submit), ApiError)
  await send('b', submit)
  await assert.rejects(send('b', submit), ApiError)
  const review = { action: 'feedback', id: (await view('a')).submissions[0].id, text: 'Try again' }
  await assert.rejects(send('d', review), ApiError)
  await send('a', review)
  assert.equal((await view('b')).submissions[0].feedback, 'Try again')
  await send('b', { ...submit, revision: 2, answer: '90' })
  assert.equal((await view('a')).submissions.length, 2)
  assert.deepEqual((await view('c')).submissions, [])
  assert.deepEqual((await view('d')).tasks, [])
  assert.doesNotMatch(JSON.stringify(await view('b')), /Secret|Math/)
  await send('b', { action: 'revoke', id: membership })
  assert.deepEqual((await view('a')).submissions, [])
  assert.deepEqual((await view('b')).tasks, [])
  await send('a', { action: 'archive', id: room })
  assert.deepEqual((await view('c')).links, [])
  assert.deepEqual((await view('c')).tasks, [])
})
