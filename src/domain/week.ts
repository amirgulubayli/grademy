import type { Workspace } from './types'
import { taskTopic } from './learning'
import { topicKey } from './evidence'

export type Availability = { date: string; minutes: number }
export type Pin = Availability & { commitmentId: string }
export type ReviewEdit = { workId: string; action: 'dismiss' | 'defer'; until?: string }
export type Schedule = { version: number; days: Availability[]; pins: Pin[]; reviews: ReviewEdit[] }
export const emptySchedule = (): Schedule => ({ version: 0, days: [], pins: [], reviews: [] })
export const shiftDate = (date: string, offset: number) =>
  new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10)
export function weekDates(now: number, timezone: string) {
  let today: string
  try {
    today = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(now)
  } catch {
    today = new Date(now).toISOString().slice(0, 10)
  }
  return Array.from({ length: 7 }, (_, i) => shiftDate(today, i))
}

type Block = {
  kind: 'task' | 'review'
  id: string
  subjectId: string
  title: string
  minutes: number
  due: string
  topic?: string
  pinned?: boolean
  readyAt?: number
}
export function weekPlan(data: Workspace, settings = data.schedule ?? emptySchedule()) {
  const dates = weekDates(data.now, data.profile.timezone)
  const days = dates.map((date) => {
    const minutes = settings.days.find((d) => d.date === date)?.minutes ?? 0
    return { date, minutes, free: minutes, blocks: [] as Block[] }
  })
  const subjects = new Map(data.subjects.filter((s) => !s.archived).map((s) => [s.id, s]))
  const tasks = data.commitments
    .filter((c) => !c.done && subjects.has(c.subjectId) && c.minutes > 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const pins = settings.pins.filter(
    (p) => dates.includes(p.date) && tasks.some((c) => c.id === p.commitmentId),
  )
  const pending = tasks
    .filter((t) => t.date <= dates[6] || pins.some((p) => p.commitmentId === t.id))
    .map((t) => ({
      kind: 'task' as const,
      id: t.id,
      title: t.title,
      subjectId: t.subjectId,
      minutes: t.minutes,
      due: t.date,
      topic: taskTopic(t, subjects.get(t.subjectId)!.topics),
    }))
  const conflicts: string[] = []
  const invalidPins = new Set<string>()
  const reserve = (item: Block, day: (typeof days)[number], requested: number, pinned = false) => {
    const minutes = Math.min(day.free, item.minutes, requested)
    if (minutes > 0) {
      day.blocks.push({ ...item, minutes, pinned })
      day.free -= minutes
      item.minutes -= minutes
    }
  }
  // Pinned minutes belong to a particular day. Never silently move or double-book them.
  for (const pin of pins) {
    const day = days.find((d) => d.date === pin.date)!
    const task = pending.find((t) => t.id === pin.commitmentId)!
    if (pin.date > task.due || pin.minutes > day.free || pin.minutes > task.minutes) {
      invalidPins.add(task.id)
      conflicts.push('Check the pinned time for ' + task.title + ' on ' + pin.date + '.')
      continue
    }
    reserve(task, day, pin.minutes, true)
  }
  const remaining: Block[] = []
  for (const task of pending) {
    if (invalidPins.has(task.id)) {
      if (task.minutes) remaining.push(task)
      continue
    }
    for (const day of days) {
      if (day.date > task.due || !task.minutes) break
      if (pins.some((p) => p.commitmentId === task.id && p.date === day.date)) continue
      reserve(task, day, task.minutes)
    }
    if (task.minutes) remaining.push(task)
  }
  const calendar = new Intl.DateTimeFormat('sv-SE', { timeZone: data.profile.timezone })
  for (const review of data.plan.reviews) {
    // Preserve the original due date in the record. Opening a worked example
    // again can make the earliest useful unaided check later than that date.
    const readyDay = review.readyAt ? calendar.format(review.readyAt) : review.date
    const eligibleDay = readyDay > review.date ? readyDay : review.date
    if (!review.workId || eligibleDay > dates[6]) continue
    const release = (date: string) => (date === readyDay ? review.readyAt : undefined)
    const item: Block = {
      kind: 'review',
      id: review.workId,
      subjectId: review.subjectId,
      title: 'Recall ' + review.topic,
      topic: review.topic,
      minutes: 5,
      due: eligibleDay,
    }
    // A task on the same topic can begin with a recall check. Count that time once.
    const matching = days.find(
      (d) =>
        d.date >= eligibleDay &&
        d.blocks.some(
          (b) =>
            b.kind === 'task' &&
            b.minutes >= 5 &&
            b.subjectId === review.subjectId &&
            b.topic &&
            topicKey(b.topic) === topicKey(review.topic),
        ),
    )
    if (matching) {
      const b = matching.blocks.find(
        (b) =>
          b.kind === 'task' &&
          b.minutes >= 5 &&
          b.subjectId === review.subjectId &&
          b.topic &&
          topicKey(b.topic) === topicKey(review.topic),
      )!
      b.readyAt = release(matching.date)
      b.title += ' · start with recall'
      continue
    }
    const day = days.find((d) => d.date >= eligibleDay && d.free >= 5)
    if (day) reserve({ ...item, readyAt: release(day.date) }, day, 5)
    else remaining.push(item)
  }
  return {
    configured: settings.days.some((d) => dates.includes(d.date)),
    days,
    remaining,
    conflicts,
    scheduled: days.reduce((n, d) => n + d.minutes - d.free, 0),
    unscheduled: remaining.reduce((n, b) => n + b.minutes, 0),
  }
}
