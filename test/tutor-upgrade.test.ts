import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { openLocalDatabase } from '../src/server/local-db'
import { competence } from '../src/domain/placement'
import { aggregate } from '../src/domain/stats'
import { timeRows } from '../src/domain/effort'
import { defaultRule, type CheckInSettings } from '../src/domain/checkins'
import type { SharingData } from '../src/domain/sharing'
import type { Work } from '../src/domain/types'
import { localStudy, op } from './study-driver'

const minute = 60_000
const topic = 'Compare averages'
const emptyTables = [
  'study_placements',
  'academic_plans',
  'checkin_settings',
  'checkin_devices',
  'checkin_responses',
  'checkin_dispatch',
  'effort_state',
  'effort_entries',
  'classroom_goals',
]

// Exercise the real SQL on a populated predecessor. A separate fresh install
// using the local runner must yield the same tables and indexes.
test('G16.1 · upgrading a populated 0009 record preserves IDs, work, class returns and dates without inventing new activity', async (t) => {
  const raw = new DatabaseSync(':memory:')
  t.after(() => raw.close())
  raw.exec('PRAGMA foreign_keys=ON')
  const folder = new URL('../migrations/', import.meta.url)
  const migrations = readdirSync(folder)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  const migrate = (first: number, last: number) => {
    for (const file of migrations) {
      const n = Number(file.slice(0, 4))
      if (n >= first && n <= last)
        raw.exec('BEGIN IMMEDIATE;\n' + readFileSync(new URL(file, folder), 'utf8') + '\nCOMMIT;')
    }
  }
  const student = op(),
    teacher = op(),
    subject = op(),
    task = op(),
    item = op(),
    paper = op(),
    room = op(),
    member = op(),
    assignment = op(),
    submission = op()
  const old = Date.parse('2026-11-14T10:00:00Z')
  migrate(1, 8)
  raw
    .prepare('INSERT INTO users(id,name,created_at) VALUES(?,?,?),(?,?,?)')
    .run(student, 'Sample learner', old, teacher, 'Sample reviewer', old)
  raw
    .prepare(
      'INSERT INTO subjects(id,owner,name,topics,deadline,created_at,updated_at,version) VALUES(?,?,?,?,?,?,?,4)',
    )
    .run(subject, student, 'Data analysis', JSON.stringify([topic]), '2027-02-03', old, old)
  raw
    .prepare(
      "INSERT INTO commitments(id,owner,subject_id,title,date,topic,minutes) VALUES(?,?,?,'Show reasoning','2027-01-12',?,20)",
    )
    .run(task, student, subject, topic)
  raw
    .prepare(
      `INSERT INTO work(id,owner,subject_id,topic,title,kind,status,prompt,answer,first_answer,first_help,first_at,minutes,time_kind,created_at,updated_at,help,marker,correct,key_origin,version)
 VALUES(?,?,?,?,'Check a mean','check','completed','Mean of 6 and 8?','7','Add the values','independent',?,8,'reported',?,?,'independent','key',1,'built-in',3)`,
    )
    .run(item, student, subject, topic, old, old, old + 8 * minute)
  raw
    .prepare(
      'INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,started,deadline,sealed,draft,version) VALUES(?,?,?,?,?,?,?,?,?,?,3)',
    )
    .run(
      paper,
      student,
      subject,
      op(),
      JSON.stringify({
        subjectId: subject,
        title: 'Arithmetic',
        source: 'Original exercise',
        minutes: 10,
        notesAllowed: false,
        questions: [
          {
            kind: 'number',
            topic,
            prompt: 'Mean of 10 and 12?',
            key: '11',
            marks: 1,
            explanation: '22 divided by 2',
          },
        ],
      }),
      old,
      old + 10 * minute,
      old + 20 * minute,
      old + 13 * minute,
      JSON.stringify({ answers: ['11'], flags: [false], current: 0 }),
    )
  raw.prepare("INSERT INTO classrooms(id,owner,name) VALUES(?,?,'Class A')").run(room, teacher)
  raw
    .prepare(
      "INSERT INTO shares(id,owner,guest,room,scope,approved,claim_until,expires,snapshot) VALUES(?,?,?,?,'class',1,?,?,'Class A')",
    )
    .run(member, teacher, student, room, old + 86400000, old + 30 * 86400000)
  raw
    .prepare(
      "INSERT INTO assignments(id,room,topic,question,due) VALUES(?,?,?,'Explain your choice','2026-11-20')",
    )
    .run(assignment, room, topic)
  migrate(9, 9)
  const objective = raw.prepare("SELECT json_extract(outline,'$[0].id') id FROM subjects").get()!.id
  assert.ok(objective)
  raw.prepare('UPDATE work SET details=? WHERE id=?').run(JSON.stringify({ objectiveRef: objective }), item)
  raw
    .prepare(
      "INSERT INTO submissions(id,assignment,membership,revision,answer,feedback,assessment) VALUES(?,?,?,1,'It uses both values','Name the quantity',?)",
    )
    .run(
      submission,
      assignment,
      member,
      JSON.stringify({
        criterion: 'Justify a statistic',
        decision: 'revise',
        reviewer: 'Sample reviewer',
        at: old,
      }),
    )
  raw
    .prepare('INSERT INTO study_schedule(owner,settings) VALUES(?,?)')
    .run(student, JSON.stringify({ days: [{ date: '2027-01-11', minutes: 30 }], pins: [], reviews: [] }))
  const legacy = [
    'users',
    'subjects',
    'commitments',
    'work',
    'papers',
    'classrooms',
    'shares',
    'assignments',
    'submissions',
    'study_schedule',
  ]
  const saved = legacy.map((table) => {
    const fields = raw
      .prepare('PRAGMA table_info(' + table + ')')
      .all()
      .map((v) => v.name)
      .join(',')
    const query = 'SELECT ' + fields + ' FROM ' + table + ' ORDER BY rowid'
    return { query, rows: raw.prepare(query).all() }
  })
  assert.equal(raw.prepare("SELECT name FROM sqlite_master WHERE name='study_placements'").get(), undefined)
  migrate(10, 15)
  for (const { query, rows } of saved) assert.deepEqual(raw.prepare(query).all(), rows, query)
  assert.equal(raw.prepare('SELECT reviews FROM papers').get()!.reviews, '{}')
  assert.equal(raw.prepare('SELECT returned_at FROM submissions').get()!.returned_at, null)
  assert.equal(raw.prepare('SELECT returned_by FROM submissions').get()!.returned_by, null)
  assert.deepEqual(raw.prepare('PRAGMA foreign_key_check').all(), [])
  assert.equal(raw.prepare('PRAGMA integrity_check').get()!.integrity_check, 'ok')
  const clean = openLocalDatabase(':memory:')
  for (const table of emptyTables) {
    const sql = 'SELECT count(*) n FROM ' + table
    assert.equal(raw.prepare(sql).get()!.n, 0, table)
    assert.equal(await clean.prepare(sql).first('n'), 0, table)
  }
  const schema =
    "SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' AND name<>'grademy_migrations' ORDER BY type,name"
  // Compare with the full clean installation even when future migrations arrive.
  migrate(16, Infinity)
  assert.deepEqual(
    raw
      .prepare(schema)
      .all()
      .map((row) => ({ ...row })),
    (await clean.prepare(schema).all()).results,
  )
})

test('G16.2 · restoring twice preserves linked study history without reactivating permissions, delivery or credit', async (t) => {
  const { learner, db, advance, now } = localStudy(t)
  const source = await learner('Sample author')
  const teacher = await learner('Private reviewer')
  const copy = await learner('Restored')
  const { api, web, account } = source
  const count = async (table: string, owner = account) =>
    db
      .prepare('SELECT count(*) n FROM ' + table + ' WHERE owner=?')
      .bind(owner)
      .first<number>('n')
  const topic = 'Area'
  const subjectId = (
    await api<{ id: string }>('study/save_course', {
      name: 'Maths',
      topics: [topic, 'Sampling'],
      operationId: op(),
    })
  ).id
  const common = { subjectId, subjectVersion: 1, confirm: true }
  await api('placement', {
    ...common,
    action: 'class',
    position: { label: 'Section four', date: '2027-01-11' },
    version: 0,
    operationId: op(),
  })
  await api('placement', {
    ...common,
    action: 'start',
    session: { topic, step: 'Section three', route: 'check' },
    version: 1,
    operationId: op(),
  })
  const question = await api<{ id: string }>('study/start_practice', {
    subjectId,
    topic,
    operationId: op(),
    placementVersion: 2,
  })
  const prompt = (await web()).work.find((w) => w.id === question.id)!.prompt
  const side = prompt.match(/sides of (\d+) cm/)
  assert.ok(side, prompt)
  const area = String(Number(side[1]) ** 2)
  const submitted = await api('study/submit_attempt', {
    id: question.id,
    version: 1,
    operationId: op(),
    answer: area,
    help: 'independent',
  })
  assert.equal(submitted.verified, true)
  const permission = 'sharing'
  await teacher.api(permission, { action: 'create', name: 'Private cohort' })
  const classroom = (await teacher.api<SharingData>(permission)).rooms[0].id
  const params = { scope: 'class', target: classroom }
  const preview = await teacher.api(permission, { ...params, action: 'preview' })
  const invite = await teacher.api<{ id: string; token: string }>(permission, {
    ...params,
    ...preview,
    action: 'invite',
    days: 7,
  })
  await api(permission, { action: 'claim', token: invite.token })
  const claimant = (await teacher.api<SharingData>(permission)).links[0].claimant
  await teacher.api(permission, { action: 'approve', id: invite.id, claimant })
  await teacher.api(permission, {
    action: 'assign',
    id: classroom,
    topic,
    question: 'Private classroom question',
    due: '2027-01-15',
  })
  const assignmentId = (await api<SharingData>(permission)).tasks[0].id
  const plan = {
    version: 0,
    change: {
      rules: [
        {
          kind: 'free',
          date: '2027-01-11',
          start: '16:00',
          end: '16:30',
          repeat: 'daily',
          until: '2027-01-14',
        },
      ],
      assessment: {
        assignmentId,
        type: 'homework',
        title: 'Explain a measure',
        subjectId,
        dueDate: '2027-01-15',
        minutes: 25,
        topics: [topic],
      },
    },
  }
  const proposed = await api('academic/preview', plan)
  assert.equal(proposed.canApply, true, JSON.stringify(proposed.issues))
  await api('academic/apply', { ...plan, confirm: true, operationId: op(), previewId: proposed.previewId })
  const academic = (await web()).academic!
  const target = academic.assessments[0]
  assert.equal(target.assignmentId, assignmentId)
  assert.ok(target.commitmentId)
  assert.ok(academic.blocks.length)
  const effort = await api('effort', {
    action: 'report',
    operationId: op(),
    version: 0,
    subjectId,
    workId: question.id,
    assessmentId: target.id,
    blockId: academic.blocks[0].id,
    commitmentId: target.commitmentId,
    minutes: 9,
  })
  await api(permission, {
    action: 'submit',
    membership: invite.id,
    id: assignmentId,
    revision: 1,
    answer: 'Private class answer',
  })
  const submission = (await teacher.api<SharingData>(permission)).submissions[0].id
  await teacher.api(permission, {
    action: 'feedback',
    id: submission,
    text: 'Private return',
    criterion: 'Private criterion',
    decision: 'revise',
  })
  await api(permission, {
    ...common,
    action: 'use_return',
    actor: account,
    submission,
    operationId: op(),
    topic,
    step: 'Private goal',
  })
  const criterion = 'Assess sample coverage'
  const paper = await api<{ id: string }>('papers', {
    subjectId,
    title: 'Mini paper',
    operationId: op(),
    source: 'Original',
    minutes: 10,
    notesAllowed: false,
    questions: [
      {
        kind: 'written',
        topic: 'Sampling',
        prompt: 'What makes a sample representative?',
        criterion,
        marks: 2,
        explanation: 'Internal marking note',
      },
    ],
  })
  const path = 'papers/' + paper.id
  const start = await api(path + '/start', {})
  advance(3 * minute)
  const response = 'It should include all relevant groups.'
  const end = await api(path + '/submit', {
    version: start.version,
    answers: [response],
    flags: [false],
    current: 0,
  })
  assert.equal(end.sealed, now())
  const released = (await web()).work.find((w) => w.paperId === paper.id)!
  assert.equal(released.minutes, 3)
  assert.equal(released.answer, response)
  await api('paper-review', {
    id: released.id,
    version: released.version,
    operationId: op(),
    criterion,
    result: 'revise',
    evidence: 'Groups are named but proportions are missing.',
    next: 'Compare proportions.',
  })
  const rule = { ...defaultRule, mode: 'daily' }
  const setting = await api('checkins', { action: 'preview', rule })
  await api('checkins', {
    action: 'save',
    rule,
    seal: setting.seal,
    revision: setting.revision,
    operationId: op(),
  })
  // Seed an inert device and a pending delivery. No push service, credentials or
  // network are configured. Neither record should survive deletion or restore.
  const installation = op()
  await db
    .prepare(
      `INSERT INTO checkin_devices(owner,installation,session_hash,endpoint_hash,subscription,origin,label,created_at)
   SELECT owner,?,token_hash,?,'{}','https://local.invalid','Offline fixture',? FROM sessions WHERE owner=?`,
    )
    .bind(installation, op(), now(), account)
    .run()
  await db
    .prepare(
      `INSERT INTO checkin_dispatch(id,owner,installation,schedule_version,local_day,occurrence,generation,due_at,expires_at,ready_at)
   SELECT ?,owner,?,schedule_version,'2027-01-11','sample-occurrence',0,?,?,? FROM checkin_settings WHERE owner=?`,
    )
    .bind(op(), installation, now() + minute, now() + 4 * minute, now() + minute, account)
    .run()
  assert.equal(await count('checkin_dispatch'), 1)
  const before = await web()
  assert.equal(competence(before, before.subjects[0]).independent, 1)
  assert.equal(aggregate(timeRows(before)).time, 12)
  const backup = await api<{ papers: Work[]; reminder: unknown }>('export')
  assert.deepEqual(backup.reminder, rule)
  assert.equal(backup.papers[0].answer, response)
  assert.equal(backup.papers[0].marker, 'self')
  assert.equal(backup.papers[0].details?.evaluation?.[0].criterion, criterion)
  const contents = JSON.stringify(backup)
  for (const sensitive of [
    installation,
    invite.id,
    invite.token,
    submission,
    teacher.account,
    assignmentId,
    classroom,
    'Private reviewer',
    'Private cohort',
    'Private class answer',
    'Private return',
    'Private criterion',
    'Private goal',
    'Private classroom question',
    'Internal marking note',
    'sample-occurrence',
    'Offline fixture',
  ])
    assert.equal(contents.includes(sensitive), false, 'Unexpected private field in export: ' + sensitive)
  const previewImport = await copy.api('import', { backup, confirm: false })
  assert.equal(previewImport.positions, 1)
  assert.equal(previewImport.effort, 1)
  assert.equal(previewImport.assessments, 1)
  assert.equal(previewImport.rules, 1)
  assert.equal(previewImport.reminder, true)
  assert.equal(previewImport.notes, 2)
  assert.equal((await copy.web()).subjects.length, 0)
  const restore = () => copy.api('import', { backup, confirm: true })
  const first = await restore()
  assert.deepEqual(first, { ...previewImport, confirmed: true })
  const restored = await copy.web()
  const ref = restored.subjects[0].id
  assert.notEqual(ref, subjectId)
  const check = restored.work.find((w) => w.answer === area)!
  assert.notEqual(check.id, question.id)
  assert.equal(restored.work.length, 2)
  assert.equal(restored.work.find((w) => w.answer === response)?.kind, 'note')
  assert.ok(
    restored.work.every(
      (w) =>
        w.subjectId === ref && w.marker === 'pending' && w.correct === null && w.keyOrigin === 'imported',
    ),
  )
  assert.equal(competence(restored, restored.subjects[0]).independent, 0)
  assert.equal(aggregate(timeRows(restored)).time, 0)
  const position = restored.placements![0]
  assert.equal(position.subjectId, ref)
  assert.equal(position.position?.label, 'Section four')
  assert.equal(position.position?.origin, 'imported')
  assert.equal(position.session?.step, 'Section three')
  assert.equal(position.session?.status, 'paused')
  assert.deepEqual(position.session?.itemIds, [])
  assert.equal(position.practice, undefined)
  const task = restored.academic!.assessments[0]
  assert.equal(task.assignmentId, undefined)
  assert.equal(task.restored, true)
  assert.equal(task.subjectId, ref)
  assert.equal(task.commitmentId, restored.commitments[0].id)
  assert.notEqual(task.commitmentId, target.commitmentId)
  assert.equal(restored.academic!.rules[0].restored, true)
  const block = restored.academic!.blocks[0]
  assert.equal(block.assessmentId, task.id)
  assert.equal(block.restored, true)
  const entry = restored.effort!.entries[0]
  assert.ok(entry.imported)
  assert.deepEqual(
    [
      entry.id,
      entry.subjectId,
      entry.workId,
      entry.assessmentId,
      entry.blockId,
      entry.commitmentId,
      entry.minutes,
    ],
    [effort.id, ref, check.id, task.id, block.id, task.commitmentId, 9],
  )
  const restoredPreferences = await copy.api<CheckInSettings>('checkins')
  assert.equal(restoredPreferences.rule.mode, 'visit')
  assert.deepEqual(restoredPreferences.template, rule)
  assert.deepEqual(restoredPreferences.next, [])
  assert.deepEqual((await copy.api<SharingData>(permission)).links, [])
  for (const table of [
    'checkin_dispatch',
    'checkin_devices',
    'checkin_responses',
    'classroom_goals',
    'papers',
  ])
    assert.equal(await count(table, copy.account), 0, table)
  const again = await restore()
  for (const field of [
    'subjects',
    'commitments',
    'assessments',
    'rules',
    'blocks',
    'notes',
    'positions',
    'effort',
  ])
    assert.equal(again[field], 0, field)
  assert.equal(again.reminder, false)
  const after = await copy.web()
  assert.deepEqual(after, restored)
  // Retracting the original observation removes credit, not the saved attempt,
  // timed answer, effort ledger or a different account's historical note.
  await api('study/correct_result', {
    id: question.id,
    version: submitted.version,
    correct: null,
    reason: 'I used a worked example.',
    operationId: op(),
  })
  const corrected = await web()
  assert.equal(competence(corrected, corrected.subjects[0]).independent, 0)
  assert.equal(aggregate(timeRows(corrected)).time, 12)
  assert.equal(corrected.work.find((w) => w.id === question.id)?.answer, area)
  assert.equal(corrected.work.find((w) => w.paperId === paper.id)?.answer, response)
  assert.deepEqual(await copy.web(), restored)
  assert.equal(await count('checkin_dispatch'), 1)
  await api('auth/delete', { confirm: 'DELETE' })
  const owned = [
    ...emptyTables,
    'sessions',
    'access_keys',
    'subjects',
    'commitments',
    'work',
    'study_updates',
    'receipts',
    'papers',
    'shares',
    'study_schedule',
  ]
  for (const table of owned) assert.equal(await count(table), 0, table)
  assert.equal(await db.prepare('SELECT 1 FROM users WHERE id=?').bind(account).first(), null)
  assert.equal(await db.prepare('SELECT 1 FROM shares WHERE guest=?').bind(account).first(), null)
  assert.equal(await db.prepare('SELECT 1 FROM submissions WHERE id=?').bind(submission).first(), null)
  assert.equal((await teacher.api<SharingData>(permission)).rooms[0].id, classroom)
  assert.deepEqual(await copy.web(), restored)
  await copy.api('auth/delete', { confirm: 'DELETE' })
  for (const table of owned) assert.equal(await count(table, copy.account), 0, table)
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results, [])
})
