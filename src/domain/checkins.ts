import type { Workspace } from './types'
import { shiftDate } from './week'
import { calendarDays, civilInstant, localDate, localClock, minute } from './academic-time'

export type ReminderRule = {
  mode: 'visit' | 'after-class' | 'weekdays' | 'daily' | 'weekly'
  days: number[] // 0 is Sunday in local civil time
  time: string
  quietFrom: string
  quietTo: string
  askAfterClass: boolean
  weeklyDay?: number
}
export const defaultRule: ReminderRule = {
  mode: 'visit',
  days: [2, 4],
  time: '17:00',
  quietFrom: '20:30',
  quietTo: '08:00',
  askAfterClass: true,
}
export type ReminderAgenda = {
  busy?: { start: number; end: number }[]
  classes: { id: string; subjectId: string; start: number; end: number }[]
  blocks: { id: string; subjectId: string; title: string; start: number; end: number; taskId?: string }[]
  holidays: string[]
  conflicts: { id: string; subjectId: string; missing: number; deadline: number }[]
}
export const blankAgenda = (): ReminderAgenda => ({ classes: [], blocks: [], holidays: [], conflicts: [] })
export type CheckInChoice =
  | 'continue'
  | 'five'
  | 'adjust'
  | 'notes'
  | 'homework'
  | 'nothing'
  | 'keep'
  | 'later'
  | 'slot'
  | 'skip'
  | 'today'
  | 'settings'
export type CheckInPrompt = {
  id: string
  revision: number
  kind: 'class' | 'block' | 'review' | 'weekly' | 'daily' | 'conflict' | 'restart' | 'setup'
  question: string
  subjectId?: string
  taskId?: string
  dueAt: number
  expiresAt: number
  choices: { action: CheckInChoice; label: string; until?: number }[]
}
export type ClassCheckIn = Pick<CheckInPrompt, 'id' | 'revision'>
export const classCheckInChanged =
  'This class check-in changed or expired. Review the task and save it without linking the check-in.'
export type CheckInView = {
  prompt: CheckInPrompt | null
  nextAt?: number
  paused?: boolean
  reconfirmTimezone?: boolean
}
export type ReminderSlot = {
  occurrence: string
  day: string
  dueAt: number
  expiresAt: number
  kind: 'class' | 'weekly' | 'daily'
}
export type CheckInSettings = {
  rule: ReminderRule
  revision: number
  timezone: string
  zoneChanged: boolean
  pauseUntil: string | null
  next: ReminderSlot[]
  publicKey?: string
  device?: { label: string; here: boolean; expiresAt: number }
  template?: ReminderRule
}
export type CheckInResponse = {
  occurrence: string
  action: string
  snooze_until: number | null
  responded_at: number
}
export { minute }
export function localFields(at: number, zone: string) {
  return { day: localDate(at, zone), clock: localClock(at, zone) }
}
// Use the academic calendar's first occurrence in a fold. Only a reminder may
// advance to the first valid minute in a gap. Never move an exam deadline here.
export function wallTime(day: string, clock: string, zone: string) {
  const exact = civilInstant(day, clock, zone)
  if (exact !== undefined) return exact
  const desired = Date.parse(day + 'T' + clock + ':00Z')
  for (let delta = 1; delta <= 1440; delta++) {
    const t = new Date(desired + delta * minute).toISOString()
    const candidate = civilInstant(t.slice(0, 10), t.slice(11, 16), zone)
    if (candidate !== undefined) return candidate
  }
  throw Error('Cannot determine the next valid local reminder time.')
}
export function quiet(rule: ReminderRule, at: number, zone: string) {
  const { clock } = localFields(at, zone)
  return rule.quietFrom < rule.quietTo
    ? clock >= rule.quietFrom && clock < rule.quietTo
    : clock >= rule.quietFrom || clock < rule.quietTo
}
export function paused(until: string | null, day: string) {
  return !!until && (until === 'indefinite' || until === 'unanswered' || day < until)
}
function occupied(agenda: ReminderAgenda, at: number, minutes = 0) {
  return (agenda.busy ?? agenda.classes).some(
    (b) => b.start < at + Math.max(1, minutes * minute) && b.end > at,
  )
}
export function reminderSlots(
  rule: ReminderRule,
  zone: string,
  day: string,
  agenda: ReminderAgenda,
  days = 16,
) {
  const slots: ReminderSlot[] = []
  if (rule.mode === 'visit') return slots
  const finalClass = new Map<string, number>()
  for (const c of agenda.classes) {
    const date = localFields(c.end, zone).day
    finalClass.set(date, Math.max(c.end, finalClass.get(date) ?? 0))
  }
  for (let i = 0; i < days; i++) {
    const date = shiftDate(day, i)
    if (agenda.holidays.includes(date)) continue
    const n = new Date(date).getUTCDay()
    const choices: { kind: ReminderSlot['kind']; at: number }[] = []
    const last = finalClass.get(date)
    if (rule.mode === 'after-class' && rule.days.includes(n) && last) {
      const buffer = agenda.busy?.find((b) => b.start < last && b.end >= last)
      choices.push({ kind: 'class', at: Math.max(last + 5 * minute, buffer?.end ?? last) })
    }
    if (rule.mode === 'daily' || (rule.mode === 'weekdays' && rule.days.includes(n)))
      choices.push({ kind: 'daily', at: wallTime(date, rule.time, zone) })
    if ((rule.mode === 'weekly' && n === rule.days[0]) || rule.weeklyDay === n)
      choices.push({ kind: 'weekly', at: wallTime(date, rule.time, zone) })
    for (const { kind, at } of choices) {
      if (localFields(at, zone).day !== date || quiet(rule, at, zone) || occupied(agenda, at)) continue
      const expiresAt = wallTime(
        shiftDate(date, kind === 'weekly' ? 7 : 1),
        kind === 'weekly' ? rule.time : '00:00',
        zone,
      )
      slots.push({ day: date, kind, occurrence: kind + '/' + date, dueAt: at, expiresAt })
    }
  }
  return slots.sort((a, b) => a.dueAt - b.dueAt || (a.kind === 'weekly' ? -1 : 1))
}
// One routine push per day. A weekly prompt can still be available on a voluntary visit.
export function upcoming(slots: ReminderSlot[], now: number, pause: string | null, skip: string | null) {
  const seen = new Set<string>()
  return slots.filter((s) => {
    if (s.dueAt <= now || paused(pause, s.day) || s.day === skip || seen.has(s.day)) return false
    seen.add(s.day)
    return true
  })
}
const labels: Record<CheckInChoice, string> = {
  continue: 'Continue',
  five: 'Five minutes',
  adjust: 'Review plan',
  notes: 'Add notes',
  homework: 'Add work',
  nothing: 'Nothing set',
  keep: 'Keep plan',
  later: 'In 30 minutes',
  slot: 'Next free slot',
  skip: 'Skip this one',
  today: 'Skip today',
  settings: 'Choose when',
}
type Candidate = Omit<CheckInPrompt, 'choices' | 'revision'> & { actions: CheckInChoice[] }
export type CheckInState = {
  rule: ReminderRule
  revision: number
  zone: string
  pause: string | null
  skip: string | null
  responses: CheckInResponse[]
}
export function checkInDecision(data: Workspace, agenda: ReminderAgenda, state: CheckInState): CheckInView {
  const { now, profile, work, plan } = data
  const { rule, revision, zone, pause, skip, responses } = state
  const { day } = localFields(now, profile.timezone)
  const tomorrow = wallTime(shiftDate(day, 1), '00:00', profile.timezone)
  const result: CheckInView = { prompt: null, nextAt: tomorrow }
  const boundary = (at: number) => {
    if (at > now && at < result.nextAt!) result.nextAt = at
  }
  if (zone !== profile.timezone) return { ...result, reconfirmTimezone: true }
  if (paused(pause, day)) return { ...result, paused: true }
  if (
    skip === day ||
    agenda.holidays.includes(day) ||
    data.effort?.running?.activeSince !== undefined ||
    work.some((w) => w.status === 'open' && w.paperId && w.paperDeadline)
  )
    return result
  for (const busy of agenda.busy ?? agenda.classes) {
    boundary(busy.start)
    boundary(busy.end)
  }
  if (occupied(agenda, now)) return result
  const names = new Map(data.subjects.filter((s) => !s.archived).map((s) => [s.id, s.name]))
  const known = work.filter((w) => names.has(w.subjectId) && w.updatedAt <= now && w.keyOrigin !== 'imported')
  const latest = known.reduce((max, w) => Math.max(max, w.updatedAt), 0)
  const candidates: Candidate[] = []
  const schedules = reminderSlots(rule, zone, shiftDate(day, -7), agenda, 9)
  const top = plan.suggestions[0]
  const working = latest > 0 && now < latest + 5 * minute
  if (working) boundary(latest + 5 * minute)
  const mismatch = agenda.conflicts
    .filter((c) => c.deadline > now && c.missing > 0 && names.has(c.subjectId))
    .sort((a, b) => a.deadline - b.deadline)[0]
  if (mismatch && !working)
    candidates.push({
      id: 'deadline/' + mismatch.id + '/' + mismatch.deadline + '/' + mismatch.missing,
      kind: 'conflict',
      dueAt: wallTime(day, '00:00', zone),
      expiresAt: mismatch.deadline,
      subjectId: mismatch.subjectId,
      question:
        'You need ' +
        mismatch.missing +
        ' more minutes for ' +
        names.get(mismatch.subjectId) +
        '. Review the plan?',
      actions: ['adjust', 'five', 'keep'],
    })
  const blocks = agenda.blocks.filter((b) => names.has(b.subjectId)).sort((a, b) => a.start - b.start)
  for (const b of blocks) {
    boundary(b.start)
    if (b.start > now || b.end <= now || working) continue
    if (b.taskId && data.commitments.find((c) => c.id === b.taskId)?.done) continue
    if (known.some((w) => w.subjectId === b.subjectId && w.updatedAt >= b.start)) continue
    candidates.push({
      id: 'block/' + b.id + '/' + b.start,
      kind: 'block',
      subjectId: b.subjectId,
      taskId: b.taskId,
      question: 'Ready for ' + b.title + '?',
      dueAt: b.start,
      expiresAt: b.end,
      actions: ['continue', 'five', 'adjust'],
    })
  }
  if (rule.askAfterClass) {
    const events = agenda.classes
      .filter((c) => localFields(c.end, zone).day === day && names.has(c.subjectId))
      .sort((a, b) => b.end - a.end)
    for (const c of events) boundary(c.end + 5 * minute)
    const c = events.find((c) => c.end + 5 * minute <= now)
    if (c) {
      const notes = known.filter(
        (w) =>
          w.subjectId === c.subjectId &&
          w.createdAt >= c.start &&
          w.status !== 'open' &&
          ['note', 'lesson', 'resource'].includes(w.kind),
      )
      // Saved notes move the question on immediately. Other practice is never
      // evidence of homework. Allow a short break after an actual response.
      const focused =
        working && known.some((w) => w.updatedAt === latest && w.status !== 'open' && !notes.includes(w))
      if (!focused)
        candidates.push({
          id: 'class/' + c.id + '/' + c.end,
          kind: 'class',
          subjectId: c.subjectId,
          question: notes.length
            ? 'Was anything set in ' + names.get(c.subjectId) + '?'
            : 'What did you cover in ' + names.get(c.subjectId) + '?',
          dueAt: c.end + 5 * minute,
          expiresAt: tomorrow,
          actions: notes.length ? ['homework', 'nothing'] : ['notes', 'homework', 'nothing'],
        })
    }
  }
  for (const item of schedules) {
    boundary(item.dueAt)
    if (item.dueAt > now || item.expiresAt <= now || item.kind !== 'weekly' || working) continue
    candidates.push({
      id: item.occurrence,
      kind: 'weekly',
      question: 'Have your classes, deadlines or free time changed?',
      dueAt: item.dueAt,
      expiresAt: item.expiresAt,
      actions: ['adjust', 'keep', 'skip'],
    })
  }
  if (top?.kind === 'review' && top.workId && !working) {
    const review = plan.reviews.find((r) => r.workId === top.workId && !r.deferred)
    if (review) {
      const at = review.readyAt ?? wallTime(review.date, '00:00', zone)
      boundary(at)
      if (at <= now)
        candidates.push({
          id: 'review/' + top.workId + '/' + at,
          kind: 'review',
          subjectId: top.subjectId,
          question: 'Try ' + top.topic + ' again without a hint?',
          dueAt: at,
          expiresAt: tomorrow,
          actions: ['continue', 'five'],
        })
    }
  }
  const missed = blocks.filter(
    (b) =>
      b.end <= now && b.end > latest && (!b.taskId || !data.commitments.find((c) => c.id === b.taskId)?.done),
  )
  if (missed.length >= 2 && !working && top)
    candidates.push({
      id: 'restart/' + missed.at(-1)!.id + '/' + missed.at(-1)!.end,
      kind: 'restart',
      dueAt: missed.at(-1)!.end,
      expiresAt: tomorrow,
      question: 'What changed since last time? We can restart with five minutes.',
      subjectId: top.subjectId,
      actions: ['five', 'adjust'],
    })
  for (const item of schedules) {
    if (item.dueAt > now || item.expiresAt <= now || item.kind !== 'daily' || working || latest >= item.dueAt)
      continue
    candidates.push({
      id: item.occurrence,
      kind: 'daily',
      question: top ? 'Ready to work on ' + top.title + '?' : 'Any new work or deadlines today?',
      subjectId: top?.subjectId,
      dueAt: item.dueAt,
      expiresAt: item.expiresAt,
      actions: top ? ['continue', 'five', 'adjust'] : ['adjust'],
    })
  }
  if (!revision && known.some((w) => w.status === 'completed')) {
    candidates.push({
      id: 'setup',
      kind: 'setup',
      dueAt: latest,
      expiresAt: tomorrow,
      question: 'When would you like a study check-in?',
      actions: ['settings', 'skip'],
    })
  }
  for (const item of candidates) {
    const response = responses.find((r) => r.occurrence === item.id)
    if (response && response.snooze_until === null) {
      if (localFields(response.responded_at, zone).day === day) return result
      continue
    }
    if (response?.snooze_until && response.snooze_until > now) {
      boundary(response.snooze_until)
      return result
    }
    const choices: CheckInPrompt['choices'] = item.actions.map((action) => ({
      action,
      label:
        action === 'skip'
          ? item.kind === 'weekly'
            ? 'Skip this week'
            : 'Only when I visit'
          : labels[action],
    }))
    if (item.kind !== 'setup') {
      if (
        !response &&
        !responses.some((r) => r.snooze_until && localFields(r.snooze_until, zone).day === day)
      ) {
        const later = now + 30 * minute
        const accepted = { rules: data.academic?.rules.filter((r) => !r.restored) ?? [] }
        const [availability] = calendarDays(accepted, day, 1, zone, now, data.schedule)
        const canDefer = (at: number) =>
          at + 5 * minute <= item.expiresAt &&
          at + 5 * minute <= tomorrow &&
          !quiet(rule, at, zone) &&
          !occupied(agenda, at, 5) &&
          !blocks.some((b) => b.start < at + 5 * minute && b.end > at && item.kind !== 'block') &&
          (!availability.known || availability.minutes >= 5) &&
          (!availability.timed || availability.windows.some((w) => at >= w.start && at + 5 * minute <= w.end))
        if (canDefer(later)) choices.push({ action: 'later', label: labels.later })
        if (availability.timed) {
          const slot = availability.windows.find(
            (w) => w.start >= now + 5 * minute && w.start !== later && canDefer(w.start),
          )
          if (slot)
            choices.push({
              action: 'slot',
              label: 'Next free slot · ' + localClock(slot.start, zone),
              until: slot.start,
            })
        }
      }
      choices.push({ action: 'today', label: labels.today })
    }
    const { actions: _, ...prompt } = item
    boundary(item.expiresAt)
    result.prompt = { ...prompt, revision, choices }
    break
  }
  return result
}

export function calendarSnapshot(origin: string, slots: ReminderSlot[], now: number) {
  const stamp = (ms: number) =>
    new Date(ms)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z/, 'Z')
  const url = new URL('/app?from=checkin#progress', origin)
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//grademy//Study check-ins//EN',
    'CALSCALE:GREGORIAN',
    ...slots.flatMap((slot) => [
      'BEGIN:VEVENT',
      'UID:study-' + stamp(slot.dueAt) + '@' + url.hostname,
      'DTSTAMP:' + stamp(now),
      'DTSTART:' + stamp(slot.dueAt),
      'DTEND:' + stamp(slot.dueAt + 5 * minute),
      'SUMMARY:Study check-in',
      'URL:' + url.href,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}
