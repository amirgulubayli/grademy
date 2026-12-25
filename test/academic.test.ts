import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { handle } from '../src/server/app'
import { openLocalDatabase } from '../src/server/local-db'
import {
  applyAcademic,
  previewAcademic,
  readAcademic,
  readTimetable,
  reminderAgenda,
  exportAcademic,
  restoreAcademic,
  academicBackupSchema,
} from '../src/server/academic'
import {
  applyAcademicSchema,
  previewAcademicSchema,
  type AcademicChange,
} from '../src/server/academic-contracts'
import { addDays, agenda, calendarDays, civilInstant } from '../src/domain/academic'
import { emptySchedule, weekPlan } from '../src/domain/week'
import type { Context } from '../src/server/http'
import type { Commitment, Subject, Workspace } from '../src/domain/types'
import { syncStatus } from '../src/server/sync'
import { workspace } from '../src/server/records'
import { studySummary } from '../src/domain/routine'

const first = '2027-01-11'
const friday = '2027-01-15'
const epoch = Date.parse(first + 'T12:00Z')
const uuid = () => crypto.randomUUID()
async function readPlan(ctx: Context, input: Parameters<typeof readTimetable>[1] = {}) {
  const result = await readTimetable(ctx, input)
  assert('events' in result)
  return result
}
async function setup(db = openLocalDatabase(':memory:')) {
  const id = uuid(),
    subjectId = uuid(),
    other = uuid()
  const ctx: Context = {
    db,
    user: {
      id,
      name: 'Fictional learner',
      role: 'student',
      timezone: 'Europe/London',
      version: 1,
      preferences: {
        minutes: 15,
        analytics: false,
        host: 'Other',
        instructions: '',
        inferModes: false,
        avoidModes: [],
      },
    },
    origin: 'https://study.test',
    now: epoch,
  }
  await db
    .prepare('INSERT INTO users(id,name,timezone) VALUES(?,?,?)')
    .bind(id, ctx.user.name, ctx.user.timezone)
    .run()
  const subjects: Subject[] = []
  for (const [key, name] of [
    [subjectId, 'Statistics'],
    [other, 'Economics'],
  ]) {
    const topics = ['Averages', 'Spread']
    const course = {
      id: key,
      name,
      topics,
      archived: false,
      colour: 0,
      source: '',
      goal: '',
      deadline: friday,
      version: 1,
      createdAt: epoch,
      updatedAt: epoch,
    }
    subjects.push(course)
    await db
      .prepare('INSERT INTO subjects(id,name,topics,owner,deadline) VALUES(?,?,?,?,?)')
      .bind(key, name, JSON.stringify(topics), id, friday)
      .run()
  }
  const exam = {
    type: 'exam' as const,
    subjectId,
    title: 'Statistics test',
    topics: ['Averages'],
    dueDate: friday,
    dueTime: '09:00',
    minutes: 120,
  }
  const free = {
    kind: 'free' as const,
    date: first,
    start: '16:00',
    end: '16:30',
    until: addDays(first, 3),
    repeat: 'daily' as const,
  }
  async function prepare(change: AcademicChange) {
    const p = previewAcademicSchema.parse({ version: (await readAcademic(ctx)).version, change })
    const preview = await previewAcademic(ctx, p)
    const input = applyAcademicSchema.parse({
      ...p,
      previewId: preview.previewId,
      operationId: uuid(),
      confirm: true,
    })
    return { preview, input, apply: () => applyAcademic(ctx, input) }
  }
  async function save(change: AcademicChange) {
    const p = await prepare(change)
    assert.equal(p.preview.canApply, true, p.preview.issues.join(' '))
    await p.apply()
    return p.preview
  }
  async function workspace() {
    const a = await readAcademic(ctx)
    const raw = await db
      .prepare(
        'SELECT id,title,subject_id AS subjectId,minutes,date,done,version,topic FROM commitments WHERE owner=?',
      )
      .bind(id)
      .all<Commitment>()
    return {
      now: ctx.now,
      academic: a,
      schedule: emptySchedule(),
      profile: ctx.user,
      subjects,
      work: [],
      commitments: raw.results,
      plan: { suggestions: [], reviews: [], objectives: [], insights: [] },
    } as Workspace
  }
  return { db, ctx, subjectId, other, exam, free, prepare, save, workspace }
}

test('G08.1–2 · A/B occurrences, holiday and one-off move survive a private snapshot. Reads leave no study writes.', async () => {
  const { ctx, free, subjectId, save } = await setup()
  await save({
    rules: [
      { ...free, kind: 'class', subjectId, repeat: 'fortnightly', until: '2027-03-01', origin: 'photo' },
      { kind: 'holiday', date: '2027-01-25' },
      { kind: 'busy', date: first, start: '14:00', end: '15:00' },
    ],
    uncertain: ['Confirm 10:15 on Tuesday'],
  })
  const state = await readAcademic(ctx),
    rule = state.rules[0]
  const before = await syncStatus(ctx)
  for (let n = 0; n < 3; n++) {
    const day = await readPlan(ctx, { from: first, days: 30 })
    assert.deepEqual(
      day.events?.filter((e) => e.kind === 'class').map((e) => e.date),
      [first, '2027-02-08'],
    )
    assert.deepEqual(
      day.events?.map((e) => e.kind),
      ['busy', 'class', 'holiday', 'class'],
    )
  }
  assert.equal((await syncStatus(ctx)).revision, before.revision)
  await save({
    exception: {
      ruleId: rule.id,
      date: first,
      moveTo: { date: addDays(first, 1), start: '13:00', end: '14:00' },
    },
  })
  const after = await readAcademic(ctx)
  const rows = agenda(after, first, 30, ctx.user.timezone).filter((e) => e.kind === 'class')
  assert.deepEqual(
    rows.map((e) => e.date),
    ['2027-01-12', '2027-02-08'],
  )
  assert.equal(rows[0].id, rule.id + '/' + first)
  assert.equal(rows[0].moved, true)
  const reminders = await reminderAgenda(ctx, epoch, epoch + 30 * 86400000)
  assert.deepEqual(
    reminders.classes.map((c) => c.start),
    rows.map((c) => c.start),
  )
  assert.deepEqual(reminders.holidays, ['2027-01-25'])
  await save({ exception: { ruleId: rule.id, date: first, restore: true } })
  assert.equal(agenda(await readAcademic(ctx), first, 1, 'UTC').find((e) => e.kind === 'class')?.moved, false)
})

test('G08.3 · iCalendar is a privacy-preserving snapshot with event identity, EXDATE, moved occurrence and revision guard', async () => {
  const { ctx, save, prepare } = await setup()
  const source = (start: string, sequence: number) =>
    [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'UID:private@example.test',
      'SUMMARY:Medical appointment',
      'LOCATION:Private',
      'DESCRIPTION:Never retain this',
      'SEQUENCE:' + sequence,
      'DTSTART;TZID=Europe/London:20270111T' + start + '00',
      'DTEND;TZID=Europe/London:20270111T170000',
      'RRULE:FREQ=WEEKLY;COUNT=4',
      'EXDATE;TZID=Europe/London:20270118T160000',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'UID:private@example.test',
      'RECURRENCE-ID:20270125T160000Z',
      'DTSTART:20270126T120000Z',
      'DTEND:20270126T130000Z',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
  const input = (s: string, n: number) => ({
    snapshot: { ics: source(s, n), calendar: 'School', kind: 'busy' as const },
  })
  const initial = await save(input('1600', 2))
  assert.doesNotMatch(JSON.stringify(initial), /private@example|Medical|Never retain|LOCATION/i)
  assert.deepEqual(
    agenda(await readAcademic(ctx), first, 23, 'UTC').map((e) => e.date),
    [first, '2027-01-26', '2027-02-01'],
  )
  const same = await prepare(input('1600', 2))
  assert.equal(same.preview.canApply, false)
  assert.match(same.preview.warnings.join(' '), /unchanged/)
  ctx.now += 60_000
  await save(input('1500', 3))
  const old = await prepare(input('1600', 2))
  assert.match(old.preview.warnings.join(' '), /older/)
  const raw = await ctx.db.prepare('SELECT state FROM academic_plans').first<string>('state')
  assert.doesNotMatch(raw!, /private@example|Medical|Never retain|LOCATION/i)
  assert.doesNotMatch(
    JSON.stringify(await readPlan(ctx, { rules: true })),
    /calendarKey|calendarRevision|calendarChangedAt|private@example/,
  )
  assert.equal((await readAcademic(ctx)).rules[0].start, '15:00')
})

test('G08.4 · Irregular shifts, overlapping openings, travel and blank days count only confirmed free time', async () => {
  const { ctx, save, subjectId } = await setup()
  await save({
    rules: [
      { kind: 'free', date: first, start: '15:00', end: '17:00' },
      { kind: 'free', date: first, start: '16:00', end: '18:00' },
      {
        kind: 'class',
        subjectId,
        date: first,
        start: '16:00',
        end: '16:30',
        bufferBefore: 15,
        bufferAfter: 15,
      },
    ],
  })
  const [available, blank] = calendarDays(await readAcademic(ctx), first, 2, 'UTC', ctx.now)
  assert.equal(available.minutes, 120)
  assert.equal(available.windows.length, 2)
  const travel = await reminderAgenda(ctx, Date.parse(first + 'T15:46Z'), Date.parse(first + 'T15:55Z'))
  assert.equal(travel.classes.length, 0)
  assert.deepEqual(travel.busy, [
    { start: Date.parse(first + 'T15:45Z'), end: Date.parse(first + 'T16:45Z') },
  ])
  assert.equal(blank.known, false)
  assert.equal(blank.minutes, 0)
  assert.equal(civilInstant('2027-03-28', '01:30', 'Europe/London'), undefined)
  assert.equal(civilInstant('2027-10-31', '01:30', 'Europe/London'), Date.parse('2027-10-31T00:30Z'))
  assert.equal(civilInstant(first, '21:15', 'Asia/Kathmandu'), Date.parse(first + 'T15:30Z'))
})

test('G09.1 · A deadline alone prompts confirmation. Four half-hours become one approved progression with no effort.', async () => {
  const { ctx, prepare, exam, free, workspace, db } = await setup()
  assert.equal((await readPlan(ctx)).legacy.length, 2)
  const p = await prepare({ rules: [free], assessment: exam })
  assert.equal((await readAcademic(ctx)).version, 0)
  assert.equal(p.preview.plannedMinutes, 120)
  assert.deepEqual(
    p.preview.added.map((b) => b.stage),
    ['diagnostic', 'practice', 'mock', 'correction'],
  )
  assert.deepEqual(
    p.preview.added.map((b) => b.minutes),
    [30, 30, 30, 30],
  )
  assert.equal(p.preview.conflicts.length, 0)
  ctx.now += 30_000
  const receipt = await p.apply()
  assert.deepEqual(await p.apply(), receipt)
  const data = await workspace()
  assert.equal(weekPlan(data).scheduled, 120)
  assert.equal(weekPlan(data).unscheduled, 0)
  assert.equal((await readPlan(ctx)).legacy.length, 1)
  assert.deepEqual(
    data.academic!.blocks.map((b) => b.id),
    p.preview.blocks.map((b) => b.id),
  )
  assert.equal((await syncStatus(ctx)).revision, 1)
  assert.equal(await db.prepare('SELECT count(*) FROM work').first('count(*)'), 0)
  assert.equal((await readPlan(ctx)).capacity[0].minutes, 0)
  assert.equal((await reminderAgenda(ctx, epoch, epoch + 7 * 86400000)).blocks.length, 4)
})

test('G09.2 · Two targets on the same subject retain different scope and prepare beyond this week', async () => {
  const { ctx, save, exam, free } = await setup()
  const short = {
    ...exam,
    topics: ['Spread'],
    minutes: 30,
    criteria: ['Name the outlier'],
    allowed: 'Calculator',
    weights: [{ topic: 'Spread', weight: 40 }],
  }
  await save({ rules: [free], assessment: short })
  await save({ assessment: { ...exam, title: 'Later paper', dueDate: addDays(first, 8), minutes: 90 } })
  const state = await readAcademic(ctx)
  assert.equal(state.assessments.length, 2)
  assert.deepEqual(
    state.assessments.map((a) => a.topics),
    [['Spread'], ['Averages']],
  )
  assert.equal(
    state.blocks.reduce((n, b) => n + b.minutes, 0),
    120,
  )
  assert.equal(state.conflicts.length, 0)
  for (let i = 1; i < state.blocks.length; i++)
    assert.ok(state.blocks[i].startAt! >= state.blocks[i - 1].endAt!)
})

test('G09.3 · Only minutes before the due instant count, even when the exam uses a different zone', async () => {
  const { save, exam } = await setup()
  const dueDate = addDays(first, 1)
  const preview = await save({
    assessment: {
      ...exam,
      type: 'homework',
      dueDate,
      dueTime: '10:00',
      timezone: 'Europe/Paris',
      minutes: 10,
    },
    rules: [
      { kind: 'free', date: dueDate, start: '08:55', end: '09:15' },
      { kind: 'free', date: dueDate, start: '17:00', end: '18:00' },
    ],
  })
  assert.equal(preview.conflicts[0].missing, 5)
  assert.equal(preview.added.length, 1)
  assert.equal(preview.added[0].endAt, Date.parse(dueDate + 'T09:00Z'))
})

test('G11 · a booked mock must fit the same duration limit as a paper in History', async () => {
  const { prepare, exam } = await setup()
  const result = await prepare({ assessment: { ...exam, minutes: 300, mockMinutes: 300 } })
  assert.equal(result.preview.conflicts[0].continuous, 300)
  await assert.rejects(
    prepare({ assessment: { ...exam, minutes: 301, mockMinutes: 301 } }),
    /sittings of up to 300/,
  )
})

test('G09.4 · Three disconnected openings cannot silently shorten a timed mock', async () => {
  const { save, exam } = await setup()
  const preview = await save({
    assessment: { ...exam, minutes: 30, mockMinutes: 30 },
    rules: [14, 15, 16].map((h) => ({
      kind: 'free' as const,
      date: first,
      start: h + ':00',
      end: h + ':10',
    })),
  })
  assert.equal(preview.added.length, 0)
  assert.equal(preview.conflicts[0].continuous, 30)
  assert.equal(preview.conflicts[0].missing, 30)
})

test('G09.5 · Missed sessions, fixed reservations, timetable conflicts and controlled rebalancing', async () => {
  const { ctx, save, prepare, free, exam } = await setup()
  const original = await save({ rules: [free], assessment: exam })
  ctx.now = Date.parse('2027-01-11T17:00Z')
  let state = await readAcademic(ctx)
  assert.equal(state.blocks[0].status, 'missed')
  assert.equal(state.conflicts[0].missing, 30)
  const busy = { kind: 'busy' as const, date: '2027-01-13', start: '16:00', end: '16:30' }
  const clash = await prepare({ rules: [busy] })
  assert.equal(clash.preview.canApply, false)
  await assert.rejects(() => clash.apply())
  state = await readAcademic(ctx)
  assert.equal(state.rules.length, 1)
  const change = await prepare({ rules: [busy], rebalance: true })
  assert.equal(change.preview.removed.length, 3)
  assert.equal(change.preview.conflicts[0].missing, 60)
  assert.equal((await readAcademic(ctx)).blocks[1].id, original.blocks[1].id)
  await change.apply()
  const after = await readAcademic(ctx)
  assert.equal(after.rules.length, 2)
  assert.equal(after.blocks.filter((b) => b.status === 'missed').length, 1)
  assert.ok(after.blocks.every((b) => b.date !== busy.date))
})

test('G10.1, G10.2 · Duplicate homework requires a choice. Revisions preserve the original estimate, one task and explicit minutes left.', async () => {
  const { save, prepare, exam, other, free, workspace } = await setup()
  const hw = { ...exam, type: 'homework' as const, minutes: 25 }
  const p = await save({ assessment: hw, rules: [free] })
  const data = await workspace()
  assert.equal(data.commitments.length, 1)
  assert.equal(weekPlan(data).scheduled, 25)
  const duplicate = {
    ...emptySchedule(),
    pins: [{ date: first, minutes: 5, commitmentId: data.commitments[0].id }],
  }
  assert.match(weekPlan(data, duplicate).conflicts.join(' '), /pinned time/)
  const found = await prepare({ assessment: hw })
  assert.equal(found.preview.canApply, false)
  assert.equal(found.preview.links[0].assessmentId, p.assessment!.id)
  const separate = await prepare({ assessment: { ...hw, subjectId: other } })
  assert.equal(separate.preview.canApply, true)
  const revision = await save({ assessment: { id: p.assessment!.id, remaining: 10 } })
  assert.equal(revision.assessment!.minutes, 25)
  assert.equal(revision.assessment!.remaining, 10)
  assert.equal((await workspace()).commitments[0].minutes, 10)
  assert.equal(weekPlan(await workspace()).scheduled, 10)
  const ready = await save({ assessment: { id: p.assessment!.id, status: 'done' } })
  assert.equal(ready.assessment!.status, 'ready')
  assert.equal(ready.assessment!.submission, 'awaiting')
  const reported = await save({ assessment: { id: p.assessment!.id, reportedSubmission: true } })
  assert.equal(reported.assessment!.submission, 'reported')
})

test('G10.4 · Only an active class member can link work. Private completion, submission, revision and revocation stay independent.', async () => {
  const { db, ctx, save, prepare, exam } = await setup()
  const stranger = await setup(db)
  const room = uuid(),
    assignmentId = uuid(),
    membership = uuid()
  await db
    .prepare("INSERT INTO classrooms (id,owner,name) VALUES(?,?,'Class')")
    .bind(room, stranger.ctx.user.id)
    .run()
  await db
    .prepare(
      "INSERT INTO shares(id,owner,guest,room,scope,claim_until,expires,approved,snapshot) VALUES(?,?,?,?,'class',?,?,1,'')",
    )
    .bind(membership, stranger.ctx.user.id, ctx.user.id, room, epoch + 1000, epoch + 86400000)
    .run()
  await db
    .prepare(
      "INSERT INTO assignments(id,room,topic,question,due) VALUES(?,?,'Averages','private class notes',?)",
    )
    .bind(assignmentId, room, friday)
    .run()
  const photo = await save({
    assessment: { ...exam, title: 'Worksheet from photo', source: 'Photo, exercise 2', type: 'homework' },
  })
  const linked = (await readAcademic(ctx)).assessments[0]
  assert.equal(linked.source, 'Photo, exercise 2')
  const duplicate = await prepare({
    assessment: { ...exam, title: 'Class task', type: 'homework', assignmentId },
  })
  assert.equal(duplicate.preview.canApply, false)
  assert.equal(duplicate.preview.links[0].assessmentId, linked.id)
  const work = await save({ assessment: { id: photo.assessment!.id, assignmentId } })
  assert.equal((await readAcademic(ctx)).assessments.length, 1)
  assert.equal((await readAcademic(ctx)).assessments[0].source, 'Photo, exercise 2')
  assert.equal((await readPlan(ctx)).assessments[0].linkedToClass, true)
  assert.doesNotMatch(JSON.stringify(await readPlan(ctx)), new RegExp(assignmentId))
  await assert.rejects(
    () => stranger.prepare({ assessment: { ...stranger.exam, assignmentId } }),
    /unavailable/,
  )
  const initial = await syncStatus(ctx)
  // A class hand-in can arrive while the private copy still says open.
  await db
    .prepare(
      "INSERT INTO submissions(id,assignment,membership,revision,answer) VALUES(?,?,?,1,'first submission')",
    )
    .bind(uuid(), assignmentId, membership)
    .run()
  const early = await workspace(ctx)
  assert.ok(
    !early.plan.suggestions.some(
      (r) => r.assessmentId === linked.id || (r.commitmentId && r.commitmentId === linked.commitmentId),
    ),
  )
  assert.equal(studySummary(early).tasks.open, 0)
  assert.notEqual(initial.classroomRevision, (await syncStatus(ctx)).classroomRevision)
  await db.prepare('DELETE FROM submissions WHERE membership=?').bind(membership).run()
  await save({ assessment: { id: work.assessment!.id, status: 'ready' } })
  assert.equal((await readAcademic(ctx)).assessments[0].submission, 'awaiting')
  assert.equal(await db.prepare('SELECT COUNT(*) AS n FROM submissions').first('n'), 0)
  const submission = uuid()
  await db
    .prepare(
      "INSERT INTO submissions(id,assignment,membership,revision,answer) VALUES(?,?,?,1,'worked solution')",
    )
    .bind(submission, assignmentId, membership)
    .run()
  const submitted = await readAcademic(ctx)
  assert.equal(submitted.assessments[0].submission, 'submitted')
  assert.doesNotMatch(JSON.stringify(submitted), /worked solution|private class notes/)
  await db
    .prepare("UPDATE submissions SET feedback='private feedback',assessment=? WHERE id=?")
    .bind(JSON.stringify({ decision: 'revise' }), submission)
    .run()
  const returned = await readAcademic(ctx)
  assert.equal(returned.assessments[0].submission, 'returned')
  assert.equal(returned.assessments[0].status, 'open')
  const reopened = await workspace(ctx)
  const cue = reopened.plan.suggestions.find((r) => r.assessmentId === linked.id)
  assert.match(cue!.title, /returned/i)
  assert.match(cue!.teaching!.first, /minutes left/)
  assert.equal(studySummary(reopened).tasks.open, 1)
  const live = await syncStatus(ctx)
  assert.ok(live.classroomRevision)
  assert.equal((await syncStatus({ ...ctx, now: epoch + 86400000 })).classroomRevision, undefined)
  assert.doesNotMatch(
    JSON.stringify(live),
    new RegExp([membership, submission, assignmentId, 'worked solution', 'first submission'].join('|')),
  )
  await db.prepare('DELETE FROM shares WHERE id=?').bind(membership).run()
  assert.equal((await readAcademic(ctx)).assessments[0].assignmentId, undefined)
})

test('G03 · Stale previews, payload edits, duplicate receipts and closed-paper constraints fail without partial updates', async () => {
  const { prepare, exam, db, ctx, save, subjectId } = await setup()
  const change = await prepare({ assessment: { ...exam, type: 'homework' } })
  await assert.rejects(() => applyAcademic(ctx, { ...change.input, change: { assessment: exam } }), /changed/)
  await save({ rules: [{ kind: 'free', date: first, start: '14:00', end: '14:15' }] })
  await assert.rejects(() => change.apply(), /changed/)
  assert.equal(await db.prepare('SELECT count(*) n FROM commitments').first('n'), 0)
  await db
    .prepare(
      "INSERT INTO papers(id,owner,subject_id,operation_id,blueprint,created,started,deadline,draft) VALUES(?,?,?,'running','{}',?,?,?,'{}')",
    )
    .bind(uuid(), ctx.user.id, subjectId, epoch, epoch, epoch + 60000)
    .run()
  assert.match((await readTimetable(ctx)).instruction, /paper/)
  await assert.rejects(() => prepare({ assessment: exam }), /paper/)
})

test('G16 · Backup keeps scope and IDs, excludes active shares and delivery, survives repeated restore and account deletion', async () => {
  const { ctx, db, save, free, exam, subjectId } = await setup()
  await save({ assessment: exam, rules: [free] })
  const backup = academicBackupSchema.parse(await exportAcademic(ctx, new Map(), new Map()))
  const fresh = await setup(db)
  const copied = new Map([[subjectId, fresh.subjectId]])
  const restore = () => restoreAcademic(fresh.ctx, backup, copied, new Map())
  const first = await restore()
  assert.equal(first.assessments, 1)
  assert.equal(first.blocks, 4)
  await first.statement!.run()
  const next = await restore()
  assert.equal(next.statement, undefined)
  assert.equal(next.assessmentRefs.size, 1)
  assert.equal(next.blockRefs.size, 4)
  assert.equal((await reminderAgenda(fresh.ctx, epoch, epoch + 7 * 86400000)).blocks.length, 0)
  await db.prepare('DELETE FROM users WHERE id=?').bind(fresh.ctx.user.id).run()
  assert.equal(
    await db
      .prepare('SELECT count(*) AS n FROM academic_plans WHERE owner=?')
      .bind(fresh.ctx.user.id)
      .first('n'),
    0,
  )
  assert.equal((await readAcademic(ctx)).assessments.length, 1)
})

test('G09.5 · A late start keeps a pinned lab, a break and an earlier essay ahead of the timed mock', async () => {
  const { ctx, db, other, exam, free, save, workspace } = await setup()
  const lab = uuid()
  const tuesday = addDays(first, 1),
    wednesday = addDays(first, 2),
    thursday = addDays(first, 3)
  const pins = [{ commitmentId: lab, date: tuesday, minutes: 30 }]
  await db
    .prepare('INSERT INTO commitments(id,owner,subject_id,title,date,minutes) VALUES(?,?,?,?,?,?)')
    .bind(lab, ctx.user.id, other, 'Lab', tuesday, 30)
    .run()
  await db
    .prepare('INSERT INTO study_schedule(owner,settings,version) VALUES(?,?,1)')
    .bind(ctx.user.id, JSON.stringify({ ...emptySchedule(), pins }))
    .run()
  const original = await save({ rules: [free], assessment: exam })
  assert.equal(original.conflicts[0].missing, 30)
  ctx.now = Date.parse(first + 'T18:00Z')
  const essay = {
    ...exam,
    subjectId: other,
    type: 'essay' as const,
    title: 'Critique',
    dueDate: wednesday,
    dueTime: '16:30',
    minutes: 15,
  }
  const plan = await save({
    rules: [{ kind: 'busy', date: wednesday, start: '16:00', end: '16:15' }],
    assessment: essay,
    rebalance: true,
  })
  const earlier = plan.blocks.filter((b) => b.subjectId === other)
  assert.ok(earlier.every((b) => b.date === wednesday && b.startAt! >= Date.parse(wednesday + 'T16:15Z')))
  assert.equal(
    earlier.reduce((sum, b) => sum + b.minutes, 0),
    15,
  )
  assert.deepEqual(
    plan.blocks.filter((b) => b.subjectId === exam.subjectId).map((b) => [b.date, b.stage]),
    [[thursday, 'mock']],
  )
  assert.equal(plan.conflicts.length, 1)
  assert.equal(plan.conflicts[0].missing, 90)
  const week = weekPlan(await workspace(), { ...emptySchedule(), pins })
  assert.equal(week.scheduled, 75)
  assert.equal(week.unscheduled, 90)
  assert.equal(week.days.find((d) => d.date === tuesday)?.blocks[0].pinned, true)
})

test('G08–G10 · A connected client approves the same plan read from a second client and Progress', async (t) => {
  const db = openLocalDatabase(':memory:')
  let now = epoch
  t.mock.method(Date, 'now', () => now)
  const origin = 'https://timetable.test'
  const fetcher = (url: Request | string | URL, init?: RequestInit) =>
    handle(new Request(url, init), {
      db,
      origin,
      ip: 'fixture',
      options: { catalogue: false, adaptive: true },
      staticFile: async () => new Response(''),
    })
  let cookie = ''
  async function api<T = Record<string, unknown>>(path: string, body?: unknown) {
    const response = await fetcher(origin + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
      headers: { origin, cookie, 'Content-Type': 'application/json', 'X-Grademy': '1' },
    })
    if (response.headers.has('set-cookie')) cookie = response.headers.get('set-cookie')!.split(';')[0]
    assert.equal(response.status, 200, path)
    return (await response.json()) as T
  }
  async function connect(label: string, canWrite: boolean) {
    const { key } = await api('connections/key', { label, canWrite })
    const client = new Client({ name: label, version: '1.0.0' })
    await client.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/mcp'), {
        fetch: fetcher as typeof fetch,
        requestInit: { headers: { Authorization: 'Bearer ' + key } },
      }),
    )
    t.after(() => client.close())
    return async (name: string, args: Record<string, unknown> = {}, fails = false) => {
      now += 2000
      const result = await client.callTool({ name, arguments: args })
      assert.equal(
        !!result.isError,
        fails,
        name + ' ' + (result.isError ? JSON.stringify(result.content).slice(0, 180) : ''),
      )
      return result.structuredContent as Record<string, unknown>
    }
  }
  await api('auth/create', { name: 'Example learner', timezone: 'Europe/London', adult: true })
  const firstClient = await connect('Scheduling', true),
    second = await connect('Viewer', false)
  const { id } = await firstClient('save_course', {
    operationId: uuid(),
    name: 'Textiles',
    topics: ['Seams'],
  })
  const change = {
    assessment: {
      subjectId: id,
      title: 'Seam sample',
      type: 'homework',
      topics: ['Seams'],
      minutes: 20,
      dueDate: friday,
    },
    rules: [{ kind: 'free', date: first, start: '18:00', end: '18:30' }],
  }
  const version = (await firstClient('get_timetable')).version
  assert.equal(version, 0)
  const preview = await firstClient('preview_academic_plan', { version, change })
  assert.equal(preview.canApply, true)
  assert.equal(preview.plannedMinutes, 20)
  const input = { version, change, previewId: preview.previewId, operationId: uuid(), confirm: true }
  await second('apply_academic_plan', input, true)
  assert.equal((await api('academic')).version, 0)
  const receipt = await firstClient('apply_academic_plan', input)
  assert.deepEqual(await firstClient('apply_academic_plan', input), receipt)
  assert.equal(receipt.version, 1)
  const shared = await second('get_timetable', { rules: true })
  const web = await api('academic?rules=true')
  assert.deepEqual(web.blocks, shared.blocks)
  assert.deepEqual(web.assessments, shared.assessments)
  const context = await second('get_study_context')
  assert.deepEqual((context.agenda as { blocks: unknown }).blocks, web.blocks)
  assert.equal((await second('get_week_plan')).scheduled, 20)
  const workspace = await api<Workspace>('workspace')
  assert.equal(workspace.commitments.length, 1)
  assert.equal(workspace.commitments[0].id, receipt.commitmentId)
  assert.deepEqual(workspace.academic?.blocks, shared.blocks)
  assert.equal(workspace.work.length, 0)
  assert.equal(workspace.effort?.entries.length ?? 0, 0)
})
