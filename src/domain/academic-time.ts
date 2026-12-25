import type { Schedule } from './week'

export type PeriodKind = 'class' | 'free' | 'busy' | 'holiday'
export type Recurrence = 'once' | 'daily' | 'weekly' | 'fortnightly'
export type OccurrenceEdit = {
  date: string
  moveTo?: { date: string; start: string; end: string }
}
export type TimetableRule = {
  id: string
  kind: PeriodKind
  subjectId?: string
  date: string
  start: string
  end: string
  repeat: Recurrence
  until?: string
  timezone: string
  exceptions: OccurrenceEdit[]
  bufferBefore: number
  bufferAfter: number
  origin: 'manual' | 'photo' | 'calendar' | 'assistant'
  updatedAt: number
  // Snapshot identifiers are digests. Never store a calendar title, location,
  // attendee, raw event UID or source image.
  calendarKey?: string
  calendarRevision?: number
  calendarChangedAt?: number
  restored?: boolean
}
export type Occurrence = {
  id: string
  ruleId: string
  occurrenceDate: string
  date: string
  kind: PeriodKind
  subjectId?: string
  start: number
  end: number
  protectFrom: number
  protectUntil: number
  origin: TimetableRule['origin']
  updatedAt: number
  moved: boolean
  restored?: boolean
}
type Interval = { start: number; end: number }
export type Capacity = {
  date: string
  minutes: number
  known: boolean
  windows: Interval[]
  timed: boolean
  holiday: boolean
}

export const minute = 60_000
const day = 86_400_000
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * day).toISOString().slice(0, 10)
export const dateDiff = (first: string, last: string) =>
  Math.round((Date.parse(last) - Date.parse(first)) / day)

// Keep the Worker cache bounded. Formatting an occurrence is much cheaper than
// creating a formatter for every local conversion on a long timetable.
const clocks = new Map<string, Intl.DateTimeFormat>()
function clock(zone: string) {
  let existing = clocks.get(zone)
  if (!existing) {
    existing = new Intl.DateTimeFormat('sv-SE', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    if (clocks.size >= 32) clocks.clear()
    clocks.set(zone, existing)
  }
  return existing
}
export const wallTime = (at: number, timezone: string) => clock(timezone).format(at)
export const localDate = (at: number, timezone: string) => wallTime(at, timezone).slice(0, 10)
export const localClock = (at: number, timezone: string) => wallTime(at, timezone).slice(-5)

// Convert civil time with the offsets on *both* sides of a possible transition.
// In a fold choose the earlier instant. Never silently move a deadline in a gap.
const offsets = new Map<string, number[]>()
export function civilInstant(date: string, time: string, timezone: string): number | undefined {
  if (time === '24:00') return civilInstant(addDays(date, 1), '00:00', timezone)
  const value = date + ' ' + time
  const nominal = Date.parse(date + 'T' + time + ':00Z')
  if (!Number.isFinite(nominal)) return undefined
  const key = timezone + '/' + date
  let options = offsets.get(key)
  if (!options) {
    const midday = Date.parse(date + 'T12:00:00Z')
    const offset = (at: number) => Date.parse(wallTime(at, timezone).replace(' ', 'T') + ':00Z') - at
    options = [...new Set([offset(midday - day), offset(midday + day)])].sort((a, b) => b - a)
    if (offsets.size >= 2048) offsets.clear()
    offsets.set(key, options)
  }
  for (const shift of options) {
    const instant = nominal - shift
    if (wallTime(instant, timezone) === value) return instant
  }
}

// A few zones move at midnight. A skipped local date has no study capacity.
export function dayStart(date: string, timezone: string) {
  for (let hour = 0; hour < 24; hour++) {
    const epoch = civilInstant(date, String(hour).padStart(2, '0') + ':00', timezone)
    if (epoch !== undefined) return epoch
  }
  return civilInstant(addDays(date, 1), '00:00', timezone) ?? Date.parse(date)
}

const intervals = { once: 0, daily: 1, weekly: 7, fortnightly: 14 }
export function happensOn(rule: TimetableRule, date: string) {
  const gap = dateDiff(rule.date, date)
  return (
    gap >= 0 &&
    (!rule.until || date <= rule.until) &&
    (gap === 0 || (rule.repeat !== 'once' && gap % intervals[rule.repeat] === 0))
  )
}

export function agenda(
  state: { rules: TimetableRule[] } | undefined,
  from: string,
  days: number,
  timezone: string,
  warnings?: string[],
): Occurrence[] {
  if (!state?.rules.length || days <= 0) return []
  const first = dayStart(from, timezone),
    last = dayStart(addDays(from, days), timezone)
  const rows: Occurrence[] = []
  for (const rule of state.rules) {
    const localFirst = addDays(localDate(first, rule.timezone), -1)
    const localLast = addDays(localDate(last, rule.timezone), 1)
    const exceptions = new Map(rule.exceptions.map((e) => [e.date, e]))
    const append = (occurrenceDate: string, move?: OccurrenceEdit['moveTo']) => {
      const spec = move ?? { ...rule, date: occurrenceDate }
      const start = civilInstant(spec.date, spec.start, rule.timezone)
      const end = civilInstant(spec.date, spec.end, rule.timezone)
      if (start === undefined || end === undefined || end <= start) {
        if (warnings && warnings.length < 20)
          warnings.push(
            'Check the clock change on ' +
              spec.date +
              ' in ' +
              rule.timezone +
              '. That occurrence was left out.',
          )
        return
      }
      const protectFrom = start - rule.bufferBefore * minute
      const protectUntil = end + rule.bufferAfter * minute
      if (protectFrom >= last || protectUntil <= first) return
      rows.push({
        id: rule.id + '/' + occurrenceDate,
        ruleId: rule.id,
        occurrenceDate,
        kind: rule.kind,
        subjectId: rule.subjectId,
        date: localDate(start, timezone),
        start,
        end,
        protectFrom,
        protectUntil,
        origin: rule.origin,
        updatedAt: rule.updatedAt,
        moved: !!move,
        restored: rule.restored,
      })
    }
    // A moved occurrence can start well outside the original date range.
    for (const change of rule.exceptions) {
      if (
        change.moveTo &&
        happensOn(rule, change.date) &&
        change.moveTo.date >= localFirst &&
        change.moveTo.date <= localLast
      )
        append(change.date, change.moveTo)
    }
    const step = intervals[rule.repeat]
    const delta = step ? Math.max(0, Math.ceil(dateDiff(rule.date, localFirst) / step) * step) : 0
    for (
      let date = addDays(rule.date, delta);
      date <= localLast && (!rule.until || date <= rule.until);
      date = addDays(date, step)
    ) {
      if (!exceptions.has(date) && date >= localFirst) append(date)
      if (!step) break
    }
  }
  rows.sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))
  const holidays = merged(rows.filter((e) => e.kind === 'holiday').map(({ start, end }) => ({ start, end })))
  let current = 0
  return rows.filter((e) => {
    if (e.kind !== 'class') return true
    while (current < holidays.length && holidays[current].end <= e.start) current++
    return current >= holidays.length || holidays[current].start >= e.end
  })
}

export function merged(segments: Interval[]) {
  const result: Interval[] = []
  for (const s of segments.filter((t) => t.end > t.start).sort((a, b) => a.start - b.start)) {
    const tail = result.at(-1)
    if (tail && s.start <= tail.end) tail.end = Math.max(tail.end, s.end)
    else result.push({ ...s })
  }
  return result
}
export function subtract(windows: Interval[], start: number, end: number): Interval[] {
  const remaining: Interval[] = []
  for (const w of windows) {
    if (w.end <= start || w.start >= end) remaining.push(w)
    else {
      if (w.start < start) remaining.push({ start: w.start, end: start })
      if (w.end > end) remaining.push({ start: end, end: w.end })
    }
  }
  return remaining
}
export const windowMinutes = (w: Interval) => Math.max(0, Math.floor((w.end - w.start) / minute))

// Blank days have unknown availability. A total reported in the week editor is
// a cap on explicit windows and never creates a second pool of minutes.
export function calendarDays(
  state: { rules: TimetableRule[] } | undefined,
  from: string,
  count: number,
  timezone: string,
  now: number,
  schedule?: Pick<Schedule, 'days'>,
  warnings?: string[],
): Capacity[] {
  const dated = new Map<string, Occurrence[]>()
  for (const e of agenda(state, from, count, timezone, warnings)) {
    const stop = localDate(e.protectUntil - 1, timezone)
    for (let d = localDate(e.protectFrom, timezone); d <= stop; d = addDays(d, 1)) {
      const events = dated.get(d) ?? []
      events.push(e)
      dated.set(d, events)
    }
  }
  const caps = new Map(schedule?.days.map((d) => [d.date, d.minutes]))
  return Array.from({ length: count }, (_, i) => {
    const date = addDays(from, i)
    const events = dated.get(date) ?? []
    const cap = caps.get(date)
    const start = Math.max(Math.ceil(now / minute) * minute, dayStart(date, timezone))
    const end = dayStart(addDays(date, 1), timezone)
    const free = events.filter((e) => e.kind === 'free')
    const timed = free.length > 0
    const holiday = events.some((e) => e.kind === 'holiday')
    const known = cap !== undefined || timed || holiday
    const bounds = timed ? free : known && !holiday ? [{ start, end }] : []
    let windows = merged(bounds.map((w) => ({ start: Math.max(start, w.start), end: Math.min(end, w.end) })))
    for (const occupied of events.filter((e) => e.kind !== 'free'))
      windows = subtract(windows, occupied.protectFrom, occupied.protectUntil)
    return {
      date,
      known,
      timed,
      holiday,
      windows,
      minutes: Math.min(
        cap ?? Infinity,
        windows.reduce((n, w) => n + windowMinutes(w), 0),
      ),
    }
  })
}
