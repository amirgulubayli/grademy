import assert from 'node:assert/strict'
import test from 'node:test'
import { localStudy, op } from './study-driver'
import {
  blankAgenda,
  calendarSnapshot,
  checkInDecision,
  defaultRule,
  localFields,
  minute,
  paused,
  quiet,
  reminderSlots,
  upcoming,
  wallTime,
  type CheckInPrompt,
  type CheckInSettings,
  type ReminderRule,
} from '../src/domain/checkins'
import { studyChanged } from '../src/domain/sync'

const day = '2027-01-11',
  zone = 'Europe/London'
const at = (time: string, date = day) => Date.parse(date + 'T' + time + ':00Z')
const daily: ReminderRule = { ...defaultRule, mode: 'daily' }
const noon = at('12:00')
const key = (p: CheckInPrompt, answer: string) => ({
  id: p.id,
  revision: p.revision,
  answer,
  operationId: op(),
})

test('civil gaps, repeated hours, quiet hours, holidays and optional extra reviews never promise duplicate alerts', () => {
  const summer = '2027-03-28',
    winter = '2027-10-31'
  assert.equal(wallTime(summer, '01:30', zone), at('01:00', summer))
  assert.equal(wallTime(winter, '01:30', zone), at('00:30', winter))
  assert.equal(localFields(wallTime(summer, '01:30', zone), zone).clock, '02:00')
  assert.equal(
    localFields(wallTime('2027-10-03', '02:12', 'Australia/Lord_Howe'), 'Australia/Lord_Howe').clock,
    '02:30',
  )
  assert.equal(quiet(daily, at('20:29'), zone), false)
  assert.equal(quiet(daily, at('20:30'), zone), true)
  assert.equal(quiet(daily, at('07:59'), zone), true)
  assert.equal(quiet(daily, at('08:00'), zone), false)
  assert.equal(paused('2027-01-12', day), true)
  assert.equal(paused('2027-01-12', '2027-01-12'), false)
  const agenda = blankAgenda()
  assert.deepEqual(reminderSlots(defaultRule, zone, day, agenda), [])
  assert.deepEqual(reminderSlots({ ...daily, time: '01:30' }, zone, day, agenda), [])
  const lateRule = { ...daily, time: '01:30', quietTo: '00:30', weeklyDay: 0 }
  const spring = upcoming(reminderSlots(lateRule, zone, summer, agenda, 3), at('00:01', summer), null, null)
  assert.equal(spring.length, 3)
  assert.equal(spring[0].dueAt, at('01:00', summer))
  const fall = upcoming(reminderSlots(lateRule, zone, winter, agenda, 3), at('00:01', winter), null, null)
  assert.equal(fall.length, 3)
  assert.equal(fall[0].dueAt, at('00:30', winter))
  agenda.holidays = [day]
  assert.equal(reminderSlots(daily, zone, day, agenda, 3).length, 2)
  agenda.holidays = []
  agenda.classes = [
    { id: 'earlier', subjectId: 'one', start: at('11:00'), end: noon },
    { id: 'later', subjectId: 'two', start: at('15:00'), end: at('16:00') },
  ]
  const merged = upcoming(
    reminderSlots({ ...daily, mode: 'after-class', days: [1], weeklyDay: 1 }, zone, day, agenda, 1),
    noon,
    null,
    null,
  )
  assert.equal(merged.length, 1)
  assert.equal(merged[0].dueAt, at('16:05'))
  const calendar = calendarSnapshot('https://study.example', merged, noon)
  assert.match(calendar, /DTSTART:20270111T160500Z/)
  assert.match(calendar, /URL:https:\/\/study.example\/app\?from=checkin#progress/)
  assert.doesNotMatch(calendar, /earlier|later|two|VALARM/)
})
test('check-ins prioritise an impossible deadline, preserve a shorter route and avoid a queue of expired work', async (t) => {
  const { learner } = localStudy(t)
  const { api, web } = await learner()
  const subjectId = String((await api('study/save_course', { name: 'Philosophy', operationId: op() })).id)
  const data = await web()
  const agenda = blankAgenda()
  agenda.conflicts.push({ id: 'essay', subjectId, missing: 15, deadline: at('15:10') })
  agenda.blocks.push(
    ...['10:00', '11:00', '12:00'].map((time, i) => ({
      id: String(i),
      subjectId,
      title: 'Practice',
      start: at(time),
      end: at(time) + 20 * minute,
    })),
  )
  const state = { rule: daily, revision: 1, zone, pause: null, skip: null, responses: [] }
  const conflict = checkInDecision(data, agenda, state)
  assert.equal(conflict.prompt?.kind, 'conflict')
  assert.ok(conflict.prompt?.question.includes('15 more minutes'))
  assert.ok(conflict.prompt?.choices.some((c) => c.action === 'five'))
  agenda.conflicts = []
  const proposed = checkInDecision(data, agenda, state)
  assert.equal(proposed.prompt?.kind, 'block')
  assert.equal(proposed.nextAt, at('12:20'))
  assert.ok(!proposed.prompt?.choices.some((c) => c.action === 'later'))
  const restart = checkInDecision({ ...data, now: at('13:00') }, agenda, state)
  assert.equal(restart.prompt?.kind, 'restart')
  assert.equal(
    checkInDecision(
      {
        ...data,
        effort: {
          version: 1,
          entries: [],
          running: { id: 'time', subjectId, segments: [], activeSince: noon },
        },
      },
      agenda,
      state,
    ).prompt,
    null,
  )
  assert.equal(checkInDecision(data, agenda, { ...state, skip: day }).prompt, null)
  assert.equal(checkInDecision(data, agenda, { ...state, pause: 'unanswered' }).paused, true)
  assert.equal(checkInDecision(data, agenda, { ...state, zone: 'Asia/Tokyo' }).reconfirmTimezone, true)
})

test('G12.6 · five minutes after missed sessions keeps the current deadline and budget across MCP clients', async (t) => {
  const { learner, advance } = localStudy(t)
  const { api, web, connect } = await learner()
  const tutor = await connect('Study tutor')
  const other = await connect('Second session')
  const { id: subjectId } = await tutor<{ id: string }>('save_course', {
    name: 'Writing',
    topics: ['Evidence'],
    operationId: op(),
  })
  const plan = {
    version: 0,
    change: {
      rules: [
        { kind: 'free', date: day, start: '12:30', end: '13:00', repeat: 'daily', until: '2027-01-12' },
      ],
      assessment: {
        type: 'homework',
        title: 'Edit a paragraph',
        subjectId,
        dueDate: '2027-01-15',
        minutes: 60,
        topics: ['Evidence'],
      },
    },
  }
  const preview = await api('academic/preview', plan)
  assert.equal(preview.canApply, true, JSON.stringify(preview.issues))
  await api('academic/apply', { ...plan, confirm: true, operationId: op(), previewId: preview.previewId })
  advance(2 * 24 * 60 * minute)
  const before = await web()
  assert.equal(before.academic!.blocks.filter((b) => b.status === 'missed').length, 2)
  const task = before.commitments[0]
  await other('save_commitment', {
    subjectId,
    id: task.id,
    version: task.version,
    date: '2027-01-14',
    operationId: op(),
  })
  const updated = await web()
  const prompt = updated.checkins!.prompt!
  assert.equal(prompt.kind, 'conflict')
  await tutor('respond_check_in', key(before.checkins!.prompt!, 'five'), true)
  const choice = key(prompt, 'five')
  const receipt = await tutor<{ context: Record<string, unknown>; instruction: string }>(
    'respond_check_in',
    choice,
  )
  assert.deepEqual(receipt.context, { start: 'go', subjectId, minutes: 5 })
  assert.match(receipt.instruction, /preview_academic_plan/)
  assert.deepEqual(await other('respond_check_in', choice), receipt)
  const result = await other<{ next: { minutes: number; due: string }; checkIn: null }>(
    'get_study_context',
    receipt.context,
  )
  assert.ok(result.next.minutes <= 5)
  assert.equal(result.next.due, '2027-01-14')
  assert.equal(result.checkIn, null)
  const after = await web()
  assert.deepEqual(after.effort, updated.effort)
  assert.deepEqual(after.work, updated.work)
  assert.deepEqual(after.commitments, updated.commitments)
  assert.equal(after.sync?.revision, updated.sync?.revision)
})

test('confirmed class occurrence, existing notes and a one-time answer are consistent across the dashboard and MCP', async (t) => {
  const { learner, advance } = localStudy(t)
  const { api, web, connect } = await learner()
  const a = await connect('Tutor'),
    b = await connect('Second'),
    reader = await connect('Reader', false)
  const subjectId = String(
    (await a('save_course', { name: 'Biology', topics: ['Plants'], operationId: op() })).id,
  )
  const p = {
    version: 0,
    change: {
      rules: [{ kind: 'class', subjectId, date: day, start: '11:30', end: '12:00', repeat: 'daily' }],
    },
  }
  const preview = await a('preview_academic_plan', p)
  await a('apply_academic_plan', { ...p, previewId: preview.previewId, operationId: op(), confirm: true })
  const first = await web()
  assert.equal(first.checkins?.prompt, null)
  assert.equal(first.checkins?.nextAt, at('12:05'))
  await a('record_study', {
    subjectId,
    operationId: op(),
    title: 'Lab',
    topic: 'Plants',
    prompt: 'Today we observed leaves.',
    kind: 'note',
    mode: 'explain',
  })
  advance(5 * minute)
  const current = await web()
  const prompt = current.checkins!.prompt!
  assert.equal(prompt.question, 'Was anything set in Biology?')
  assert.equal((await b<{ prompt: CheckInPrompt }>('get_check_in')).prompt.id, prompt.id)
  assert.equal((await b('get_study_context', { subjectId })).checkIn, null)
  assert.equal((await b('get_study_context', { start: 'go' })).checkIn, null)
  const choice = key(prompt, 'nothing')
  await reader('respond_check_in', choice, true)
  const saved = await a('respond_check_in', choice)
  assert.deepEqual(await b('respond_check_in', choice), saved)
  await b('respond_check_in', { ...choice, answer: 'today' }, true)
  await api('checkins', { ...key(prompt, 'today'), action: 'respond' }, 409)
  const after = await web()
  assert.equal(after.checkins?.prompt, null)
  assert.equal(after.sync?.revision, current.sync?.revision)
  assert.equal(after.sync?.checkInRevision, 1)
  assert.equal(studyChanged(current.sync!, after.sync!), true)
  assert.deepEqual(after.work, current.work)
  assert.deepEqual(after.commitments, [])
  assert.equal((await b('get_check_in')).prompt, null)
  advance(24 * 60 * minute)
  const future = (await web()).checkins!.prompt!
  assert.notEqual(future.id, prompt.id)
  assert.equal(future.question, 'What did you cover in Biology?')
  const fresh = await a('get_check_in')
  await a('save_commitment', {
    subjectId,
    title: 'Finish reading',
    minutes: 10,
    date: '2027-01-14',
    operationId: op(),
  })
  await b('respond_check_in', key(fresh.prompt as CheckInPrompt, 'nothing'), true)
  const latest = (await web()).checkins!.prompt!
  await api('checkins', { ...key(latest, 'today'), action: 'respond' })
  assert.equal((await web()).checkins?.prompt, null)
})

test('class forms stay open until saved, notes advance to homework, and practice cannot answer for the learner', async (t) => {
  const { learner, advance, db } = localStudy(t)
  const { api, web, connect } = await learner()
  const tutor = await connect('Tutor')
  const subjectId = String((await tutor('save_course', { name: 'Biology', operationId: op() })).id)
  const other = String((await tutor('save_course', { name: 'History', operationId: op() })).id)
  const p = {
    version: 0,
    change: {
      rules: [{ kind: 'class', subjectId, date: day, start: '11:30', end: '12:00', repeat: 'daily' }],
    },
  }
  const preview = await tutor('preview_academic_plan', p)
  await tutor('apply_academic_plan', { ...p, previewId: preview.previewId, operationId: op(), confirm: true })
  advance(5 * minute)
  const current = async () => (await web()).checkins!.prompt!
  const original = await current()
  assert.equal(original.question, 'What did you cover in Biology?')
  const notes = await tutor('respond_check_in', key(original, 'notes'))
  assert.equal(notes.resolved, false)
  const cancelled = await api('checkins', { action: 'respond', ...key(original, 'homework') })
  assert.equal(cancelled.resolved, false)
  assert.deepEqual(await current(), original)
  assert.equal(await db.prepare('SELECT count(*) AS n FROM checkin_responses').first('n'), 0)
  assert.equal((await web()).commitments.length, 0)

  const practice = {
    subjectId,
    topic: 'Leaves',
    title: 'Practice',
    mode: 'practice',
    prompt: 'Describe a leaf.',
  }
  await tutor('issue_activity', { ...practice, operationId: op() })
  assert.equal((await current()).question, original.question)
  await tutor('record_study', { ...practice, kind: 'note', operationId: op() })
  const homework = await current()
  assert.equal(homework.question, 'Was anything set in Biology?')
  assert.ok(!homework.choices.some((c) => c.action === 'notes'))
  await tutor('record_study', { ...practice, kind: 'check', answer: 'It is green.', operationId: op() })
  advance(6 * minute)
  assert.equal((await current()).question, homework.question)
  const task = { subjectId, title: 'Draw a leaf', minutes: 10, date: '2027-01-14', operationId: op() }
  await api('study/save_commitment', { ...task, classCheckIn: cancelled.classCheckIn }, 409)
  const { classCheckIn } = await tutor('respond_check_in', key(await current(), 'homework'))
  assert.ok(classCheckIn)
  await api('study/save_commitment', { ...task, subjectId: other, classCheckIn }, 409)
  assert.equal((await web()).commitments.length, 0)
  const before = await web()
  const saved = await tutor('save_commitment', { ...task, classCheckIn })
  assert.deepEqual(await tutor('save_commitment', { ...task, classCheckIn }), saved)
  const after = await web()
  assert.equal(after.commitments.length, 1)
  assert.equal(after.checkins?.prompt, null)
  assert.equal(after.sync!.revision, before.sync!.revision + 1)
  assert.equal(after.sync!.checkInRevision, 1)
  assert.equal(await db.prepare('SELECT action FROM checkin_responses').first('action'), 'homework')
  advance(24 * 60 * minute)
  const next = await current()
  assert.equal(next.question, original.question)
  const expired = await tutor('respond_check_in', key(next, 'homework'))
  advance(24 * 60 * minute)
  const extra = { ...task, title: 'Read the textbook', operationId: op() }
  await api('study/save_commitment', { ...extra, classCheckIn: expired.classCheckIn }, 409)
  await api('study/save_commitment', extra)
  assert.equal((await web()).commitments.length, 2)
  assert.equal((await current()).question, original.question)
})

test('only on visit by default, preview before applying, stale-rule protection and dormant restores', async (t) => {
  const { learner, advance } = localStudy(t)
  const { api, web } = await learner()
  const subjectId = String(
    (await api('study/save_course', { name: 'History', topics: ['Evidence'], operationId: op() })).id,
  )
  await api('study/record_study', {
    subjectId,
    operationId: op(),
    title: 'Notes',
    topic: 'Evidence',
    prompt: 'Read a short source.',
    kind: 'lesson',
    mode: 'explain',
  })
  const session = await web()
  const welcome = session.checkins!.prompt!
  assert.equal(welcome.kind, 'setup')
  await api('checkins', { action: 'respond', ...key(welcome, 'skip') })
  assert.equal((await web()).checkins?.prompt, null)
  const config = await api<CheckInSettings>('checkins')
  assert.equal(config.rule.mode, 'visit')
  assert.equal(config.publicKey, undefined)
  const p = await api('checkins', { action: 'preview', rule: daily })
  assert.equal((p.next as unknown[]).length, 2)
  assert.deepEqual(await api('checkins'), config)
  const change = { action: 'save', rule: daily, revision: p.revision, seal: p.seal, operationId: op() }
  await api('checkins', { ...change, rule: { ...daily, time: '12:15' } }, 409)
  const one = await api('checkins', change)
  assert.deepEqual(await api('checkins', change), one)
  await api('checkins', { ...change, operationId: op() }, 409)
  advance(5 * 60 * minute)
  const current = await web()
  const prompt = current.checkins!.prompt!
  assert.equal(prompt.kind, 'daily')
  await api('checkins', { action: 'respond', ...key(prompt, 'later') })
  const deferred = await web()
  assert.equal(deferred.checkins?.prompt, null)
  assert.equal(deferred.checkins?.nextAt, at('17:30'))
  advance(30 * minute)
  const returned = (await web()).checkins!.prompt!
  assert.ok(!returned.choices.some((c) => c.action === 'later'))
  await api('checkins', { action: 'respond', ...key(returned, 'later') }, 409)
  await api('checkins', { action: 'respond', ...key(returned, 'today') })
  assert.equal((await web()).checkins?.prompt, null)
  assert.equal((await web()).sync?.revision, session.sync?.revision)
  const backup = await api('export')
  assert.deepEqual(backup.reminder, daily)
  const other = await learner('Restored')
  await other.api('import', { backup, confirm: true })
  const imported = await other.api<CheckInSettings>('checkins')
  assert.equal(imported.rule.mode, 'visit')
  assert.deepEqual(imported.template, daily)
  assert.deepEqual(imported.next, [])
  assert.equal(imported.device, undefined)
})

test('a return defers to a real free slot, respects a class buffer, and cannot be snoozed twice', async (t) => {
  const { learner, advance, now } = localStudy(t)
  const { api, web, connect } = await learner()
  const host = await connect('Planner')
  const subjectId = String((await host('save_course', { name: 'Literature', operationId: op() })).id)
  const change = {
    version: 0,
    change: {
      rules: [
        { kind: 'class', subjectId, date: day, start: '11:00', end: '12:00', bufferAfter: 10 },
        { kind: 'busy', date: day, start: '12:30', end: '13:00', bufferAfter: 5 },
        { kind: 'free', date: day, start: '12:30', end: '13:30' },
      ],
    },
  }
  const { previewId } = await host('preview_academic_plan', change)
  await host('apply_academic_plan', { ...change, previewId, confirm: true, operationId: op() })
  advance(at('12:06') - now())
  assert.equal((await web()).checkins?.prompt, null)
  assert.equal((await web()).checkins?.nextAt, at('12:10'))
  advance(4 * minute)
  const current = (await web()).checkins!.prompt!
  assert.equal(current.kind, 'class')
  assert.equal(current.choices.find((c) => c.action === 'slot')?.until, at('13:05'))
  assert.ok(!current.choices.some((c) => c.action === 'later'))
  const deferred = await host('respond_check_in', key(current, 'slot'))
  assert.equal(deferred.snoozedUntil, at('13:05'))
  assert.equal((await web()).checkins?.prompt, null)
  advance(at('13:05') - now())
  const returning = (await web()).checkins!.prompt!
  assert.ok(!returning.choices.some((c) => c.action === 'slot' || c.action === 'later'))
  await api('checkins', { action: 'respond', ...key(returning, 'nothing') })
  assert.equal((await web()).checkins?.prompt, null)
})

test('weekly skips last for one occurrence and a separate after-class rule can be turned off', async (t) => {
  const { learner, advance } = localStudy(t)
  const { api, web } = await learner()
  const subjectId = String((await api('study/save_course', { name: 'History', operationId: op() })).id)
  const rule: ReminderRule = {
    ...defaultRule,
    mode: 'weekly',
    days: [1],
    time: '12:01',
    askAfterClass: false,
  }
  const preview = await api('checkins', { action: 'preview', rule })
  await api('checkins', {
    action: 'save',
    rule,
    seal: preview.seal,
    revision: preview.revision,
    operationId: op(),
  })
  advance(minute)
  const first = (await web()).checkins!.prompt!
  assert.equal(first.kind, 'weekly')
  assert.equal(first.choices.find((c) => c.action === 'skip')?.label, 'Skip this week')
  await api('checkins', { action: 'respond', ...key(first, 'skip') })
  advance(24 * 60 * minute)
  assert.equal((await web()).checkins?.prompt, null)
  const agenda = blankAgenda()
  agenda.classes.push({ id: 'occurrence', subjectId, start: noon, end: noon + minute })
  const data = { ...(await web()), now: noon + 6 * minute }
  assert.equal(
    checkInDecision(data, agenda, { rule, zone, revision: 1, pause: null, skip: null, responses: [] }).prompt
      ?.kind,
    'weekly',
  )
  advance(6 * 24 * 60 * minute)
  assert.equal((await web()).checkins?.prompt?.kind, 'weekly')
})
