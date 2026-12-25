import { syncStatus } from '../src/server/sync'
import { inspectInvitation } from '../src/server/sharing'
import type { FamilyWeek } from '../src/domain/sharing'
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
      user: { id: user, name: user === 'a' ? 'Alice' : 'Teacher', role: 'teacher' } as Profile,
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
    const claimant = (await view(owner)).links.find((g) => g.id === id)!.claimant
    await send(owner, { action: 'approve', id, claimant })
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
  const request = (await view('a')).links[0]
  const guest = race[0].status === 'fulfilled' ? 'b' : 'c'
  assert.notEqual(request.claimant, guest)
  assert.equal(request.reference, (await view(guest)).links[0].reference)
  const other = guest === 'b' ? 'c' : 'b'
  assert.doesNotMatch(JSON.stringify(await view(guest)), /Alice|Math/)
  const approval = { action: 'approve', id, claimant: request.claimant }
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
  const review = {
    action: 'feedback',
    id: (await view('a')).submissions[0].id,
    text: 'Try again',
    criterion: 'Use the correct angle',
    decision: 'revise',
  }
  await assert.rejects(send('d', review), ApiError)
  await send('a', review)
  assert.equal((await view('b')).submissions[0].feedback, 'Try again')
  assert.deepEqual((await view('b')).submissions[0].assessment, {
    criterion: 'Use the correct angle',
    decision: 'revise',
    reviewer: 'Alice',
    at: 1,
  })
  await assert.rejects(send('a', review), ApiError)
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
test('A family week is optional, private until approval, live and bound to an exact recipient preview', async () => {
  const { db, send, view, connect } = await setup()
  const day = 86400000
  const now = Date.parse('2026-03-14T18:00:00Z')
  const status = (user: string, at = now) =>
    syncStatus({ db, origin: 'https://example.org', now: at, user: { id: user, version: 1 } as Profile })
  const second = now - day
  await db.exec(`UPDATE work SET updated_at=${now},time_kind='reported',minutes=12 WHERE id='one';
    UPDATE work SET updated_at=${now},time_kind='estimated',minutes=100 WHERE id='two';
    INSERT INTO work(id,owner,subject_id,topic,title,kind,status,minutes,updated_at,time_kind)
    VALUES('lesson','a','math','Hidden','Secret lesson','lesson','completed',8,${second},'estimated'),
    ('note','a','math','Hidden','Secret note','note','completed',90,${now},'reported'),
    ('past','a','math','Hidden','Past lesson','lesson','completed',70,${now - 7 * day},'reported'),
    ('other','a','geo','Hidden','Other subject','lesson','completed',60,${now},'reported');
    INSERT INTO commitments(id,owner,subject_id,title,date,minutes,done) VALUES
    ('task','a','math','Secret task','2026-03-14',30,0),('later','a','math','Hidden','2026-03-21',30,0),
    ('done','a','math','Done','2026-03-15',30,1),('other-task','a','geo','Private','2026-03-16',30,0);`)
  const selection = { scope: 'family', target: 'math', weekly: true }
  const preview = () =>
    send<{ week: FamilyWeek; detail: string }>('a', { action: 'preview', ...selection }, now)
  const details = await preview()
  assert.deepEqual(details.week, { activeDays: 2, checks: 1, reported: 12, estimated: 8, due: 1 })
  await assert.rejects(send('a', { action: 'preview', ...selection, scope: 'friend' }, now), ApiError)
  const invite = { action: 'invite', ...selection, ...details, days: 7 }
  await assert.rejects(send('a', { ...invite, week: undefined }, now), ApiError)
  await db.exec("UPDATE commitments SET done=1 WHERE id='task'")
  await assert.rejects(send('a', invite, now), ApiError)
  const { token, id } = await send<{ token: string; id: string }>(
    'a',
    { ...invite, ...(await preview()) },
    now,
  )
  const info = await inspectInvitation(db, { token }, now)
  assert.deepEqual(await info.json(), {
    scope: 'family',
    weekly: true,
    expires: now + 7 * day,
    claimUntil: now + day,
  })
  assert.equal((await status('a')).awaitingApproval, 0)
  await send('b', { action: 'claim', token }, now)
  await assert.rejects(inspectInvitation(db, { token }, now), ApiError)
  assert.equal((await status('a')).awaitingApproval, 1)
  assert.equal((await status('a', now + day)).awaitingApproval, 0)
  assert.equal((await status('b')).awaitingApproval, 0)
  const request = (await view('b', now)).links[0]
  assert.equal(request.week, null)
  assert.equal(request.detail, null)
  assert.equal(request.person, null)
  assert.equal(request.familyGroup, undefined)
  const { claimant, reference } = (await view('a', now)).links[0]
  assert.ok(reference && reference === request.reference)
  assert.notEqual(claimant, 'b')
  await assert.rejects(send('a', { action: 'approve', id, claimant: reference }, now), ApiError)
  await send('a', { action: 'approve', id, claimant }, now)
  assert.equal((await status('a')).awaitingApproval, 0)
  const family = await view('b', now)
  assert.deepEqual(family.links[0].week, { ...details.week, due: 0 })
  assert.doesNotMatch(JSON.stringify(family), /Secret|Hidden|1\/2|Half|Other|Private|familyOwner|"task"/)
  assert.equal(family.links[0].familyGroup, id)
  await db.exec("UPDATE work SET minutes=27 WHERE id='one'")
  assert.equal((await view('b', now)).links[0].week?.reported, 27)
  assert.equal((await view('b', now + 6 * day)).links[0].week?.estimated, 0)
  await send('a', { action: 'revoke', id }, now)
  assert.deepEqual((await view('b', now)).links, [])
  await connect('family', 'math')
  assert.equal((await view('b')).links[0].week, null)
})

test('A family can distinguish two learners with the same name without an account ID', async () => {
  const { db, view, connect } = await setup()
  await db.exec("UPDATE users SET name='Alex' WHERE id IN ('a','d')")
  await connect('family', 'math')
  await connect('family', 'geo')
  await connect('family', 'art', 'b', 'd')
  const [art, geo, math] = (await view('b')).links
  assert.equal(art.person, geo.person)
  assert.equal(geo.familyGroup, math.familyGroup)
  assert.notEqual(art.familyGroup, geo.familyGroup)
  assert.equal(art.familyGroup, art.id)
  assert.equal(geo.familyGroup, geo.id)
})
