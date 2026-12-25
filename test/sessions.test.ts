import { studySummary } from '../src/domain/routine'
import type { Profile } from '../src/domain/types'
import test from 'node:test'
import assert from 'node:assert/strict'
import type { Subject, Work, Commitment } from '../src/domain/types'
import { handover, sessions, studyBrief, calendarFile, calendarItems } from '../src/domain/sessions'

const base = Date.parse('2026-04-01T10:00:00Z')
const subject: Subject = {
  name: 'Physics',
  id: 'private-id',
  deadline: '2028-02-29',
  topics: ['Moments'],
  goal: 'private goal',
  source: 'private link',
  colour: 0,
  archived: false,
  createdAt: base,
  updatedAt: base,
  version: 1,
}
function record(minutes: number, part: Partial<Work> = {}): Work {
  return {
    id: String(minutes),
    subjectId: subject.id,
    topic: 'Moments',
    title: 'Balance a beam',
    kind: 'check',
    mode: 'visual',
    host: 'Desktop',
    createdAt: base,
    updatedAt: base + 60_000 * minutes,
    source: 'private source',
    minutes: 3,
    timeKind: 'reported',
    help: 'assisted',
    status: 'completed',
    correct: true,
    marker: 'key',
    keyOrigin: 'built-in',
    prompt: 'private prompt',
    answer: 'private answer',
    feedback: 'private feedback',
    version: 1,
    ...part,
  }
}

test('Sessions use local dates and gaps between saves, keeping subjects and papers apart', () => {
  const work = [
    record(60),
    record(22, { subjectId: 'different' }),
    record(91),
    record(0),
    record(30),
    record(45, { paperId: 'paper' }),
  ]
  const groups = sessions(work, 'UTC')
  assert.deepEqual(
    groups.map((g) => g.items.map((w) => w.id)),
    [['91'], ['60', '30', '0'], ['22']],
  )
  const midnight = [
    record(0, { updatedAt: Date.parse('2026-06-01T22:55:00Z') }),
    record(5, { updatedAt: Date.parse('2026-06-01T23:05:00Z') }),
  ]
  assert.equal(sessions(midnight, 'Europe/London').length, 2)
  assert.equal(sessions(midnight, 'UTC').length, 1)
})

test('A notebook summary contains helpful progress without identifiers, credentials, solutions or unrelated work', () => {
  const text = studyBrief(
    subject,
    [
      record(1, {
        title: 'Fix https://example.invalid/?secret=yes gmy_token GM-FAKE-KEY',
        next: 'Check the force',
      }),
      record(0),
      record(2, { subjectId: 'unrelated', title: 'private topic' }),
      record(9, { kind: 'paper', title: 'private paper' }),
    ],
    'UTC',
  )
  assert.match(text, /Moments/)
  assert.match(text, /checked correct, with help/)
  assert.match(text, /Check the force/)
  assert.doesNotMatch(text, /private|gmy_|GM-|https|secret|unrelated|Desktop/)
  const again = studyBrief(subject, [record(0, { status: 'open', correct: null })], 'UTC')
  for (const keyOrigin of ['legacy', 'assistant', 'learner', undefined] as const) {
    const provisional = studyBrief(
      subject,
      [record(2, { keyOrigin, firstAnswer: 'private reasoning' })],
      'UTC',
    )
    assert.match(provisional, /unverified result/)
    assert.doesNotMatch(provisional, /checked correct|private reasoning/)
  }
  assert.match(again, /unfinished/)
  assert.match(again, /Resume Balance a beam/)
  assert.match(studyBrief(subject, [], 'UTC'), /No lesson saved/)
})

test('All-day iCalendar files preserve local days, omit completed tasks, escape text and fold UTF-8 lines', () => {
  const task: Commitment = {
    subjectId: subject.id,
    id: 'private-',
    title: 'Maths, Physics; review\\recap\nBEGIN:VEVENT ' + 'é🧪'.repeat(32),
    date: '2027-12-31',
    minutes: 90,
    done: false,
    version: 1,
  }
  const events = calendarItems(subject, [task, { ...task, done: true }, { ...task, subjectId: 'another' }])
  assert.equal(events.length, 2)
  const file = calendarFile(events, base)
  assert.ok(file.endsWith('END:VCALENDAR\r\n'))
  const lines = file.split('\r\n')
  assert.ok(lines.every((line) => Buffer.byteLength(line) <= 75))
  assert.equal(lines.filter((l) => l === 'BEGIN:VEVENT').length, 2)
  assert.ok(lines.includes('DTEND;VALUE=DATE:20280101'))
  assert.ok(lines.includes('DTEND;VALUE=DATE:20280301'))
  assert.ok(
    file
      .replaceAll('\r\n ', '')
      .includes('Maths\\, Physics\\; review\\\\recap BEGIN:VEVENT ' + 'é🧪'.repeat(32)),
  )
  assert.doesNotMatch(file, /private|mailto|ATTENDEE/)
  assert.throws(() => calendarFile([{ title: 'Unknown', date: '2027-02-29' }], base))
})
test('The private routine is scoped by course and objective with no inflated estimates, drafts or task details', () => {
  const task = {
    id: 'a',
    subjectId: subject.id,
    topic: 'Moments',
    title: 'private task',
    minutes: 10,
    done: false,
    version: 1,
  }
  const input = {
    profile: { timezone: 'Pacific/Auckland' } as Profile,
    now: base + 8 * 3600000,
    topic: '  MOMENTS',
    subjectId: subject.id,
    subjects: [subject, { ...subject, id: 'archived', archived: true }],
    work: [
      record(0, { minutes: 10 }),
      record(2, { minutes: 5 }),
      record(75, { minutes: 8 }),
      record(200, { help: 'independent', minutes: 22 }),
      record(240, { minutes: 90, timeKind: 'estimated' }),
      record(241, { status: 'open', minutes: 100 }),
      record(242, { minutes: 100, keyOrigin: 'imported' }),
      record(245, { subjectId: 'archived', minutes: 100 }),
      record(244, { topic: 'Charges', minutes: 100 }),
      record(500, { minutes: 100 }),
      record(-7 * 24 * 60, { minutes: 25 }),
      record(310, { kind: 'paper', paperId: 'p', timeKind: 'timed', minutes: 19, help: 'unknown' }),
    ],
    commitments: [
      { ...task, date: '2026-04-01' },
      { ...task, date: '2026-04-02' },
      { ...task, date: '2026-04-08' },
      { ...task, date: '2026-04-09' },
      { ...task, date: '2026-04-06', done: true },
      { ...task, date: '2026-04-05', topic: 'Charges' },
      { ...task, date: '2026-04-05', subjectId: 'archived' },
    ],
  }
  const s = studySummary(input)
  assert.equal(s.through, '2026-04-02')
  assert.equal(s.activeDays, 2)
  assert.equal(s.previousActiveDays, 1)
  assert.equal(s.reportedSessions, 3)
  assert.equal(s.medianReportedMinutes, 15)
  assert.deepEqual(s.minutes, { timed: 19, reported: 45, estimated: 90 })
  assert.deepEqual(s.checks, { total: 6, assisted: 4, independent: 1, independentCorrect: 1, unverified: 1 })
  assert.deepEqual(s.tasks, { open: 4, overdue: 1, dueInNextSevenDays: 2, plannedMinutesDue: 20 })
  assert.equal(studySummary({ ...input, work: input.work.slice(0, 3) }).medianReportedMinutes, null)
  assert.equal(studySummary({ ...input, work: [], topic: undefined, subjectId: undefined }).tasks.open, 5)
  assert.doesNotMatch(JSON.stringify(s), /private|Moments|Charges|Physics|desktop/i)
})

test('owner handover carries unanswered steps and visual state without identifiers, raw sources or background instructions', () => {
  const w = record(0, {
    kind: 'graph',
    id: 'private-id',
    status: 'open',
    prompt: 'Which group changed?',
    firstAnswer: 'first canary',
    help: 'assisted',
    shownHint: 'Compare with last month.',
    source: 'private-source',
    visual: {
      kind: 'series',
      axis: 'Group',
      measure: 'Responses',
      selected: 1,
      points: [
        { label: 'A', value: 5 },
        { label: 'B', value: 8 },
      ],
    },
    details: { steps: ['Count', 'Explain'], responses: ['Eight', ''], criteria: ['Explain the baseline'] },
    next: 'Compare July. https://private.test/?id=12 gmy_abc123',
  })
  const copy = handover(w, 'Methods')
  assert.match(copy, /Compare with last month/)
  assert.match(copy, /Step 2.*Unanswered/)
  assert.match(copy, /Responses/)
  assert.match(copy, /assisted/)
  assert.doesNotMatch(copy, /first canary|private-|private\.test|abc123/)
})
