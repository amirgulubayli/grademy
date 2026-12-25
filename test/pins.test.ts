import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyAcademic, type AcademicState } from '../src/domain/academic'
import { allocateAcademic } from '../src/domain/academic-allocator'
import { emptySchedule, weekPlan, type Pin } from '../src/domain/week'
import { applyAcademic, previewAcademic, readAcademic, readTimetable } from '../src/server/academic'
import { portabilityRoute } from '../src/server/portability'
import type { Context } from '../src/server/http'
import { openLocalDatabase } from '../src/server/local-db'
import { workspace } from '../src/server/records'
import { readWeek, saveWeek } from '../src/server/schedule'

const date = '2027-01-11'
const at = (time: string) => Date.parse(date + 'T' + time + 'Z')
const uuid = () => crypto.randomUUID()
async function fixture(deadlines = ['09:00', '09:00']) {
  const db = openLocalDatabase(':memory:')
  const id = uuid(),
    subjectId = uuid(),
    timezone = 'Europe/London'
  const ctx: Context = {
    db,
    user: {
      id,
      name: 'Fixture',
      timezone,
      version: 1,
      role: 'student',
      preferences: {
        minutes: 15,
        analytics: false,
        host: 'Other',
        instructions: '',
        inferModes: false,
        avoidModes: [],
      },
    },
    origin: 'https://pins.test',
    now: at('08:00'),
  }
  await db
    .prepare('INSERT INTO users(id,name,timezone) VALUES(?,?,?)')
    .bind(id, ctx.user.name, timezone)
    .run()
  await db
    .prepare('INSERT INTO subjects(id,name,topics,owner) VALUES(?,?,?,?)')
    .bind(subjectId, 'Textiles', JSON.stringify(['Seams']), id)
    .run()
  const state: AcademicState = { ...emptyAcademic(), version: 1 }
  for (const [start, end] of [
    ['08:50', '09:00'],
    ['17:00', '17:10'],
  ]) {
    state.rules.push({
      id: uuid(),
      kind: 'free',
      date,
      start,
      end,
      repeat: 'once',
      timezone,
      exceptions: [],
      bufferBefore: 0,
      bufferAfter: 0,
      origin: 'manual',
      updatedAt: ctx.now,
    })
  }
  const pins: Pin[] = []
  for (const dueTime of deadlines) {
    const commitmentId = uuid(),
      title = 'Sample ' + (pins.length + 1)
    await db
      .prepare('INSERT INTO commitments(id,owner,subject_id,title,date,minutes) VALUES(?,?,?,?,?,10)')
      .bind(commitmentId, id, subjectId, title, date)
      .run()
    pins.push({ date, minutes: 10, commitmentId })
    state.assessments.push({
      id: uuid(),
      subjectId,
      type: 'homework',
      title,
      dueDate: date,
      dueTime,
      dueAt: at(dueTime),
      timezone,
      status: 'open',
      submission: 'none',
      commitmentId,
      taskVersion: 1,
      version: 1,
      minutes: 10,
      remaining: 10,
      topics: ['Seams'],
      criteria: [],
      weights: [],
      source: '',
      allowed: '',
    })
  }
  const persist = () =>
    db
      .prepare('INSERT OR REPLACE INTO academic_plans(owner,state,version,updated_at) VALUES(?,?,1,?)')
      .bind(id, JSON.stringify(state), ctx.now)
      .run()
  await persist()
  const save = (choices: Pin[]) =>
    saveWeek(ctx, { pins: choices, confirm: true, operationId: uuid(), version: 0 }, 'dashboard')
  const legacy = (choices: Pin[]) =>
    db
      .prepare('INSERT INTO study_schedule(owner,settings,version) VALUES(?,?,1)')
      .bind(id, JSON.stringify({ ...emptySchedule(), pins: choices }))
      .run()
  const day = async () => {
    const calendar = await readTimetable(ctx, { from: date, days: 1 })
    assert('capacity' in calendar)
    return calendar.capacity[0]
  }
  return { ctx, state, pins, save, legacy, persist, day }
}

test('G09 · Two 09:00 pins cannot spend the same ten minutes. Older conflicting records expose one shortfall.', async () => {
  const { ctx, save, legacy, pins, day } = await fixture()
  for (const choices of [pins, pins.slice().reverse()])
    await assert.rejects(() => save(choices), /exceeds available time/)
  assert.equal((await workspace(ctx)).schedule?.version, 0)
  await legacy(pins)
  const week = await readWeek(ctx)
  assert('days' in week)
  assert.equal(week.scheduled, 10)
  assert.equal(week.unscheduled, 10)
  assert.equal(week.conflicts.length, 1)
  assert.equal(week.shortfalls?.length, 1)
  assert.equal(week.shortfalls?.[0].missing, 10)
  assert.equal(week.days[0].blocks.length, 1)
  assert.deepEqual((await day()).windows, [{ start: at('17:00'), end: at('17:10') }])
  assert.equal((await day()).minutes, 10)
  const data = await workspace(ctx)
  const proposal = allocateAcademic({
    state: data.academic!,
    schedule: data.schedule!,
    commitments: data.commitments,
    now: ctx.now,
    timezone: ctx.user.timezone,
  })
  assert.match(proposal.issues.join(' '), /pinned time/)
  assert.equal(proposal.conflicts.length, 1)
  assert.equal(proposal.conflicts[0].missing, 10)
})

test('G09 · Valid earlier and later pins retain separate slots regardless of input order', async () => {
  const { ctx, save, pins, day, state } = await fixture(['09:00', '17:10'])
  await save(pins.slice().reverse())
  const data = await workspace(ctx)
  assert.equal(weekPlan(data).scheduled, 20)
  assert.deepEqual(data.academic?.conflicts, [])
  assert.equal((await day()).minutes, 0)
  ctx.now = at('09:05')
  const later = await workspace(ctx)
  const plan = weekPlan(later)
  assert.equal(plan.scheduled, 10)
  assert.equal(plan.unscheduled, 10)
  assert.deepEqual(
    plan.days[0].blocks.map((b) => b.id),
    [pins[1].commitmentId],
  )
  assert.equal(later.academic?.conflicts[0].assessmentId, state.assessments[0].id)
  assert.equal((await day()).minutes, 0)
  assert.deepEqual(later.schedule?.pins, pins.slice().reverse())
})

test('G09 · An expired pinned opening restores its deficit and leaves evening availability untouched on read', async () => {
  const { ctx, save, pins, day } = await fixture(['09:00'])
  await save(pins)
  assert.deepEqual((await readAcademic(ctx)).conflicts, [])
  assert.deepEqual((await day()).windows, [{ start: at('17:00'), end: at('17:10') }])
  ctx.now = at('09:00')
  assert.equal((await readAcademic(ctx)).conflicts[0].missing, 10)
  const after = await day()
  assert.equal(after.minutes, 10)
  assert.deepEqual(after.windows, [{ start: at('17:00'), end: at('17:10') }])
  const data = await workspace(ctx)
  assert.equal(weekPlan(data).scheduled, 0)
  assert.equal(weekPlan(data).unscheduled, 10)
  assert.equal(data.schedule?.version, 1)
  assert.equal(data.work.length, 0)
})

test('G09 · Fixed sessions and incomplete pins cannot consume another valid reservation', async () => {
  const { ctx, legacy, pins, day, state, persist } = await fixture(['09:00', '09:01'])
  const target = state.assessments[1]
  state.blocks.push({
    id: uuid(),
    assessmentId: target.id,
    subjectId: target.subjectId,
    title: 'Reserved',
    minutes: 5,
    stage: 'homework',
    date,
    startAt: at('08:55'),
    endAt: at('09:00'),
    status: 'planned',
  })
  await persist()
  await legacy([pins[0], { ...pins[1], minutes: 5 }])
  const data = await workspace(ctx)
  assert.equal(weekPlan(data).scheduled, 10)
  assert.equal(data.academic?.conflicts.length, 1)
  assert.equal(data.academic?.conflicts[0].assessmentId, state.assessments[0].id)
  assert.equal(data.academic?.conflicts[0].missing, 10)
  assert.deepEqual((await day()).windows, [{ start: at('17:00'), end: at('17:10') }])
})

test('G09 · arriving late protects the full length of a mock and only counts the usable part of ordinary practice', async () => {
  const { ctx, state, persist } = await fixture(['09:00'])
  await ctx.db.prepare('DELETE FROM commitments WHERE owner=?').bind(ctx.user.id).run()
  const a = state.assessments[0]
  a.type = 'exam'
  a.minutes = a.remaining = a.mockMinutes = 30
  delete a.commitmentId
  delete a.taskVersion
  state.rules[0].start = '08:30'
  state.blocks.push({
    id: uuid(),
    assessmentId: a.id,
    subjectId: a.subjectId,
    title: 'Try the paper',
    date,
    topic: 'Seams',
    minutes: 30,
    stage: 'mock',
    startAt: at('08:30'),
    endAt: at('09:00'),
    status: 'planned',
  })
  await persist()
  ctx.now = at('08:30')
  assert.deepEqual((await readAcademic(ctx)).conflicts, [])
  const start = await workspace(ctx)
  start.plan.reviews.push({ subjectId: a.subjectId, topic: 'Seams', date, reason: 'Due', workId: uuid() })
  const scheduled = weekPlan(start)
  assert.equal(scheduled.days[0].blocks[0].title, 'Try the paper')
  assert.equal(scheduled.days[0].blocks[0].minutes, 30)
  ctx.now = at('08:50')
  const late = await workspace(ctx)
  assert.equal(late.academic?.conflicts[0].missing, 30)
  assert.equal(late.academic?.conflicts[0].continuous, 30)
  assert.equal(weekPlan(late).scheduled, 0)
  assert.equal(weekPlan(late).unscheduled, 30)
  assert.match(late.plan.suggestions[0].prompt, /untimed example/)
  assert.equal(late.academic?.assessments[0].remaining, 30)
  assert.equal(late.effort?.entries.length, 0)
  const replacement = await previewAcademic(ctx, { version: 1, change: { rebalance: true } })
  assert.equal(replacement.plannedMinutes, 0)
  assert.equal(replacement.conflicts[0].missing, 30)
  state.blocks[0].stage = 'practice'
  delete a.mockMinutes
  await persist()
  const partial = await workspace(ctx)
  assert.equal(partial.academic?.conflicts[0].missing, 20)
  assert.equal(weekPlan(partial).scheduled, 10)
  assert.equal(weekPlan(partial).unscheduled, 20)
  assert.equal(partial.academic?.version, 1)
})

test('G16.2 · Restore twice keeps a reported hand-in. A newer local task still wins over the backup.', async () => {
  const { ctx, state } = await fixture(['09:00'])
  const change = { assessment: { id: state.assessments[0].id, reportedSubmission: true } }
  const preview = await previewAcademic(ctx, { version: 1, change })
  assert.ok(preview.canApply)
  await applyAcademic(ctx, {
    version: 1,
    change,
    previewId: preview.previewId,
    confirm: true,
    operationId: uuid(),
  })
  const reported = (await readAcademic(ctx)).assessments[0]
  assert.equal(reported.submission, 'reported')
  assert.equal(reported.taskVersion, 2)
  const response = await portabilityRoute(new Request(ctx.origin + '/api/export'), ctx)
  const backup = (await response.json()) as Record<string, unknown>
  async function account() {
    const id = uuid()
    await ctx.db
      .prepare('INSERT INTO users(id,name,timezone) VALUES(?,?,?)')
      .bind(id, ctx.user.name, ctx.user.timezone)
      .run()
    return { ...ctx, user: { ...ctx.user, id } }
  }
  const restore = async (owner: Context, data: unknown = backup) => {
    const response = await portabilityRoute(
      new Request(ctx.origin + '/api/import', {
        method: 'POST',
        body: JSON.stringify({ backup: data, confirm: true }),
      }),
      owner,
    )
    assert.equal(response.status, 200)
    return workspace(owner)
  }
  const other = await account()
  for (let i = 0; i < 2; i++) {
    const data = await restore(other)
    assert.equal(data.commitments.length, 1)
    assert.equal(data.academic?.assessments.length, 1)
    const a = data.academic!.assessments[0]
    assert.equal(a.status, 'done')
    assert.equal(a.submission, 'reported')
    assert.equal(a.taskVersion, 1)
    assert.equal(a.commitmentId, data.commitments[0].id)
  }
  // A partial previous import may already contain this assignment. An edit
  // there can even have the same version as the original exported hand-in.
  const edited = await account()
  await restore(edited, { ...backup, academic: undefined })
  await ctx.db
    .prepare('UPDATE commitments SET title=?,done=0,minutes=15,version=2 WHERE owner=?')
    .bind('Reopened draft', edited.user.id)
    .run()
  const updated = (await restore(edited)).academic!.assessments[0]
  assert.equal(updated.title, 'Reopened draft')
  assert.equal(updated.remaining, 15)
  assert.equal(updated.status, 'open')
  assert.equal(updated.submission, 'none')
})
