import {
  addDays,
  civilInstant,
  dateDiff,
  happensOn,
  localClock,
  localDate,
  type TimetableRule,
} from '../domain/academic'
import { digest, zone } from './identity'
import { calendar } from './contracts'
import type { Snapshot } from './academic-contracts'
import { ensure } from './http'

// An intentionally bounded iCalendar subset. Unsupported events stay out of
// the plan. Do not guess their dates, fetch URLs or copy descriptions to D1.
type Property = { value: string; tz?: string }
type Event = Map<string, Property[]>
const one = (entry: Event, name: string) => entry.get(name)?.[0]
export function calendarEvents(text: string, includeSummary = false) {
  const components: Event[] = []
  let event: Event | undefined,
    depth = 0
  const permitted = new Set([
    'UID',
    'DTSTART',
    'DTEND',
    'DURATION',
    'RRULE',
    'EXDATE',
    'STATUS',
    'RECURRENCE-ID',
    'SEQUENCE',
    'DTSTAMP',
    'LAST-MODIFIED',
    'RDATE',
    'EXRULE',
  ])
  if (includeSummary) permitted.add('SUMMARY')
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (line.toUpperCase() === 'BEGIN:VEVENT') {
      event = new Map()
      depth = 0
      continue
    }
    if (!event) continue
    if (line.toUpperCase() === 'END:VEVENT') {
      components.push(event)
      event = undefined
      continue
    }
    if (/^BEGIN:/i.test(line)) {
      depth++
      continue
    }
    if (/^END:/i.test(line)) {
      depth--
      continue
    }
    if (depth !== 0) continue
    const at = line.indexOf(':')
    if (at < 1) continue
    const [name, ...args] = line.slice(0, at).split(';')
    const key = name.toUpperCase()
    if (!permitted.has(key)) continue
    const tz = args
      .find((s) => s.toUpperCase().startsWith('TZID='))
      ?.slice(5)
      .replace(/^"|"$/g, '')
    event.set(key, [...(event.get(key) ?? []), { value: line.slice(at + 1).trim(), tz }])
  }
  ensure(
    components.length > 0 && components.length <= 160,
    400,
    'Choose a snapshot containing 1–160 calendar events.',
  )
  return components
}

function parse(value: Property | undefined, fallback: string) {
  const parts = value?.value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/)
  if (!parts) throw Error('Date')
  const date = calendar.parse(parts[1] + '-' + parts[2] + '-' + parts[3])
  if (date < '1900-01-01' || date >= '2200-01-01') throw Error('Date')
  const timezone = zone.parse(parts[7] ? 'UTC' : value?.tz || fallback)
  const time = (parts[4] ?? '00') + ':' + (parts[5] ?? '00')
  const at = civilInstant(date, time, timezone)
  const seconds = Number(parts[6] || 0)
  if (at === undefined || seconds > 59) throw Error('Clock')
  return { date, time, timezone, allDay: !parts[4], at: at + seconds * 1000 }
}
function period(event: Event, fallback: string) {
  const start = parse(one(event, 'DTSTART'), fallback)
  const end = one(event, 'DTEND')
  const duration = one(event, 'DURATION')?.value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/)
  let until = end ? parse(end, start.timezone).at : undefined
  if (until === undefined && duration)
    until = start.at + 60000 * (Number(duration[1] || 0) * 60 + Number(duration[2] || 0))
  if (until === undefined && start.allDay)
    until = civilInstant(addDays(start.date, 1), '00:00', start.timezone)
  if (!until || until <= start.at || start.at % 60_000 !== 0 || until % 60_000 !== 0) throw Error('Length')
  const endDate = localDate(until, start.timezone)
  const clock = localClock(until, start.timezone)
  if (start.allDay) {
    if (clock !== '00:00' || dateDiff(start.date, endDate) > 366) throw Error('All day')
    return { ...start, end: '24:00', last: addDays(endDate, -1) }
  }
  if (endDate === start.date && clock > start.time) return { ...start, end: clock, last: start.date }
  if (endDate === addDays(start.date, 1) && clock === '00:00')
    return { ...start, end: '24:00', last: start.date }
  throw Error('Split overnight')
}

const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
function expand(event: Event, from: ReturnType<typeof period>) {
  if (one(event, 'RDATE') || one(event, 'EXRULE') || (event.get('RRULE')?.length ?? 0) > 1)
    throw Error('Pattern')
  const recurrence = one(event, 'RRULE')
  if (!recurrence)
    return [
      {
        date: from.date,
        repeat: from.last === from.date ? ('once' as const) : ('daily' as const),
        until: from.last,
      },
    ]
  if (from.last !== from.date) throw Error('Multi-day recurrence')
  const options = new Map(
    recurrence.value.split(';').map((x) => {
      const [k, v] = x.split('=')
      if (!['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST'].includes(k) || !v) throw Error('Pattern')
      return [k, v]
    }),
  )
  const every = Number(options.get('INTERVAL') || 1),
    kind = options.get('FREQ')
  const limit = Number(options.get('COUNT') || 0)
  if (
    !['WEEKLY', 'DAILY'].includes(kind || '') ||
    ![1, 2].includes(every) ||
    (kind === 'DAILY' && every !== 1) ||
    (options.has('COUNT') && (!Number.isInteger(limit) || limit <= 0 || limit > 730 || options.has('UNTIL')))
  )
    throw Error('Pattern')
  const until = options.get('UNTIL')
  const untilDate = until ? parse({ value: until }, from.timezone) : undefined
  let last = untilDate ? localDate(untilDate.at, from.timezone) : undefined
  if (last && untilDate && !untilDate.allDay && from.time > localClock(untilDate.at, from.timezone))
    last = addDays(last, -1)
  if (kind === 'DAILY') {
    if (options.has('BYDAY')) throw Error('Daily recurrence')
    return [
      { date: from.date, repeat: 'daily' as const, until: limit ? addDays(from.date, limit - 1) : last },
    ]
  }
  const weekStart = weekdays.indexOf(options.get('WKST') ?? 'MO')
  const original = new Date(from.date).getUTCDay()
  const byDay = [...new Set((options.get('BYDAY') ?? weekdays[original]).split(','))]
  if (!byDay.includes(weekdays[original]) || weekStart < 0 || !byDay.every((d) => weekdays.includes(d)))
    throw Error('Weekdays')
  const offset = (n: number) => (n - weekStart + 7) % 7
  const dates = byDay
    .map((d) => {
      const diff = offset(weekdays.indexOf(d)) - offset(original)
      return addDays(from.date, diff < 0 ? diff + 7 * every : diff)
    })
    .sort()
  return dates
    .filter((_, i) => !limit || i < limit)
    .map((date, i) => ({
      date,
      repeat: every === 1 ? ('weekly' as const) : ('fortnightly' as const),
      until: limit ? addDays(date, Math.floor((limit - 1 - i) / dates.length) * 7 * every) : last,
    }))
    .filter((r) => !r.until || r.until >= r.date)
}

function freshness(e: Event) {
  const revision = Number(one(e, 'SEQUENCE')?.value || 0)
  const changed = one(e, 'LAST-MODIFIED') ?? one(e, 'DTSTAMP')
  if (!Number.isSafeInteger(revision) || revision < 0) throw Error('Sequence')
  return { calendarRevision: revision, calendarChangedAt: changed ? parse(changed, 'UTC').at : 0 }
}
function compare(
  a: Pick<TimetableRule, 'calendarRevision' | 'calendarChangedAt'>,
  b: Pick<TimetableRule, 'calendarRevision' | 'calendarChangedAt'>,
) {
  return (
    (a.calendarRevision ?? 0) - (b.calendarRevision ?? 0) ||
    (a.calendarChangedAt ?? 0) - (b.calendarChangedAt ?? 0)
  )
}

export async function importCalendar(
  snapshot: Snapshot,
  existing: TimetableRule[],
  now: number,
  defaultZone: string,
  makeId: () => string,
) {
  const raw = calendarEvents(snapshot.ics)
  const groups = new Map<string, Event[]>()
  let skipped = 0,
    unchanged = 0,
    stale = 0
  for (const event of raw) {
    const uid = one(event, 'UID')?.value
    if (!uid || uid.length > 600) {
      skipped++
      continue
    }
    groups.set(uid, [...(groups.get(uid) ?? []), event])
  }
  const rules = existing.slice()
  for (const [uid, group] of groups) {
    const key = await digest(JSON.stringify([snapshot.calendar, uid]))
    const saved = rules.filter((r) => r.calendarKey === key)
    try {
      const masters = group
        .filter((e) => !one(e, 'RECURRENCE-ID'))
        .sort((a, b) => compare(freshness(b), freshness(a)))
      const master = masters[0]
      const newest = group.map(freshness).sort((a, b) => compare(b, a))[0]
      if (saved.some((s) => compare(newest, s) < 0)) {
        stale++
        continue
      }
      if (!master && !saved.length) throw Error('Missing series')
      const next: TimetableRule[] = master ? [] : structuredClone(saved)
      if (master && one(master, 'STATUS')?.value !== 'CANCELLED') {
        const from = period(master, snapshot.timezone ?? defaultZone)
        if (snapshot.kind === 'holiday' && !from.allDay) throw Error('Holiday')
        const skips = (master.get('EXDATE') ?? []).flatMap((p) =>
          p.value
            .split(',')
            .map((value) => localDate(parse({ ...p, value }, from.timezone).at, from.timezone)),
        )
        for (const span of expand(master, from)) {
          const prior = saved.find(
            (r) =>
              r.repeat === span.repeat &&
              (span.repeat === 'once' || new Date(r.date).getUTCDay() === new Date(span.date).getUTCDay()),
          )
          const rule: TimetableRule = {
            id: prior?.id ?? makeId(),
            kind: snapshot.kind,
            subjectId: snapshot.kind === 'class' ? snapshot.subjectId : undefined,
            ...span,
            timezone: from.timezone,
            start: from.time,
            end: from.end,
            bufferBefore: 0,
            bufferAfter: 0,
            exceptions: [],
            origin: 'calendar',
            calendarKey: key,
            ...newest,
            updatedAt: now,
          }
          rule.exceptions = skips.filter((d) => happensOn(rule, d)).map((date) => ({ date }))
          next.push(rule)
        }
      }
      for (const e of group
        .filter((e) => one(e, 'RECURRENCE-ID'))
        .sort((a, b) => compare(freshness(a), freshness(b)))) {
        if (!next.length) break
        const original = parse(one(e, 'RECURRENCE-ID'), next[0].timezone)
        const date = localDate(original.at, next[0].timezone)
        const rule = next.find((r) => happensOn(r, date))
        if (!rule) throw Error('Missing recurrence')
        const replacement = one(e, 'STATUS')?.value === 'CANCELLED' ? undefined : period(e, rule.timezone)
        let moveTo: { date: string; start: string; end: string } | undefined
        if (replacement) {
          const stop = civilInstant(replacement.last, replacement.end, replacement.timezone)
          if (stop === undefined) throw Error('Missing end')
          const moved = localDate(replacement.at, rule.timezone)
          const start = localClock(replacement.at, rule.timezone)
          const end = localDate(stop, rule.timezone) === moved ? localClock(stop, rule.timezone) : '24:00'
          if (
            civilInstant(moved, start, rule.timezone) !== replacement.at ||
            civilInstant(moved, end, rule.timezone) !== stop
          )
            throw Error('Split overnight')
          moveTo = { date: moved, start, end }
        }
        rule.exceptions = rule.exceptions.filter((x) => x.date !== date)
        rule.exceptions.push({ date, moveTo })
        Object.assign(rule, newest, { updatedAt: now })
      }
      if (next.some((r) => r.exceptions.length > 120)) throw Error('Exceptions')
      const shape = (rows: TimetableRule[]) => JSON.stringify(rows.map(({ updatedAt, ...r }) => r))
      if (shape(saved) === shape(next)) {
        unchanged++
        continue
      }
      for (let i = rules.length - 1; i >= 0; i--) if (rules[i].calendarKey === key) rules.splice(i, 1)
      rules.push(...next)
    } catch {
      skipped++
    }
  }
  return { rules, skipped, unchanged, stale }
}

export { parse as parseCalendarTime }
