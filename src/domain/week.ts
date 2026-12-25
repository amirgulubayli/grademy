import type { Workspace } from './types'
import { taskTopic } from './learning'
import { topicKey } from './evidence'
import { calendarDays, localDate, minute } from './academic-time'
import { reserveExistingTime, usableReservation } from './academic-allocator'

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
  kind: 'task' | 'review' | 'assessment'
  id: string
  subjectId: string
  title: string
  minutes: number
  due: string
  topic?: string
  pinned?: boolean
  readyAt?: number
  startAt?: number
  endAt?: number
  assessmentId?: string
  stage?: import('./academic').StudyStage
}
export function weekPlan(data: Workspace, settings = data.schedule ?? emptySchedule()) {
  const dates = weekDates(data.now, data.profile.timezone)
  const calendarCapacity =
    data.academic?.rules.length || settings.pins.length
      ? calendarDays(data.academic, dates[0], 7, data.profile.timezone, data.now, settings)
      : undefined
  const days = dates.map((date, i) => {
    const minutes = calendarCapacity?.[i].minutes ?? settings.days.find((d) => d.date === date)?.minutes ?? 0
    return { date, minutes, free: minutes, blocks: [] as Block[] }
  })
  const subjects = new Map(data.subjects.filter((s) => !s.archived).map((s) => [s.id, s]))
  const assessments = new Map(
    (data.academic?.assessments ?? []).filter((a) => subjects.has(a.subjectId)).map((a) => [a.id, a]),
  )
  const linked = new Map(
    [...assessments.values()].filter((a) => a.commitmentId).map((a) => [a.commitmentId!, a]),
  )
  const tasks = data.commitments
    .filter(
      (c) =>
        !c.done &&
        subjects.has(c.subjectId) &&
        c.minutes > 0 &&
        (!linked.has(c.id) || linked.get(c.id)?.status === 'open'),
    )
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const pins = settings.pins.filter(
    (p) => dates.includes(p.date) && tasks.some((c) => c.id === p.commitmentId),
  )
  const {
    planned,
    accepted,
    rejected: invalidPins,
    issues: conflicts,
  } = reserveExistingTime(
    calendarCapacity ?? [],
    { assessments: [...assessments.values()], blocks: data.academic?.blocks ?? [] },
    tasks,
    pins,
    data.now,
    data.profile.timezone,
  )
  const pending = tasks
    .filter((t) => t.date <= dates[6] || pins.some((p) => p.commitmentId === t.id))
    .map((t) => ({
      kind: 'task' as const,
      id: t.id,
      title: t.title,
      subjectId: t.subjectId,
      minutes: Math.max(
        0,
        (linked.get(t.id)?.remaining ?? t.minutes) - (planned.get(linked.get(t.id)?.id ?? t.id) ?? 0),
      ),
      due: t.date,
      topic: taskTopic(t, subjects.get(t.subjectId)!.topics),
    }))
  const reserve = (item: Block, day: (typeof days)[number], requested: number, pinned = false) => {
    const minutes = Math.min(day.free, item.minutes, requested)
    if (minutes > 0) {
      day.blocks.push({ ...item, minutes, pinned })
      day.free -= minutes
      item.minutes -= minutes
    }
  }
  // Pinned minutes belong to a particular day. Never silently move or double-book them.
  for (const pin of accepted) {
    const day = days.find((d) => d.date === pin.date)!
    const task = pending.find((t) => t.id === pin.commitmentId)!
    reserve(task, day, pin.minutes, true)
  }
  const remaining: Block[] = []
  // Accepted assessment sessions consume the same daily budget as homework
  // and reviews. A linked assignment must not be allocated a second time.
  for (const b of data.academic?.blocks ?? []) {
    const a = assessments.get(b.assessmentId)
    if (!a || a.status !== 'open' || b.status !== 'planned') continue
    const day = days.find((d) => d.date === b.date)
    if (!day) continue
    const left =
      b.endAt !== undefined && b.startAt !== undefined
        ? Math.max(0, Math.floor((b.endAt - Math.max(data.now, b.startAt)) / minute))
        : b.minutes
    if (!left) continue
    if (!usableReservation(b, data.now)) {
      // Keep the rest of a fixed window protected until the learner approves
      // a different plan. It cannot count as a shorter mock.
      day.free = Math.max(0, day.free - left)
      conflicts.push('The full mock for ' + a.title + ' needs a new continuous opening.')
      continue
    }
    if (left > day.free || (b.endAt !== undefined && b.endAt > a.dueAt)) {
      conflicts.push(
        'Check the confirmed session for ' + b.title + ' on ' + b.date + ' before changing the week.',
      )
      continue
    }
    reserve(
      {
        kind: 'assessment',
        assessmentId: a.id,
        id: b.id,
        stage: b.stage,
        subjectId: b.subjectId,
        title: b.title,
        topic: b.topic,
        minutes: left,
        due: a.dueDate,
        startAt: b.startAt,
        endAt: b.endAt,
      },
      day,
      left,
    )
  }
  for (const a of assessments.values()) {
    if (a.status !== 'open' || localDate(a.dueAt, data.profile.timezone) > dates[6]) continue
    const left = a.commitmentId ? pending.find((t) => t.id === a.commitmentId)?.minutes : undefined
    const missing = left ?? data.academic?.conflicts.find((c) => c.assessmentId === a.id)?.missing
    if (missing)
      remaining.push({
        kind: 'assessment',
        id: a.id,
        assessmentId: a.id,
        subjectId: a.subjectId,
        title: a.title,
        minutes: missing,
        due: a.dueDate,
        topic: a.topics[0],
      })
  }
  for (const task of pending) {
    if (linked.has(task.id)) continue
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
            (b.kind === 'task' ||
              (b.kind === 'assessment' && b.stage !== 'mock' && b.startAt !== undefined)) &&
            (!b.startAt || !review.readyAt || b.startAt >= review.readyAt) &&
            b.minutes >= 5 &&
            b.subjectId === review.subjectId &&
            b.topic &&
            topicKey(b.topic) === topicKey(review.topic),
        ),
    )
    if (matching) {
      const b = matching.blocks.find(
        (b) =>
          (b.kind === 'task' || (b.kind === 'assessment' && b.stage !== 'mock' && b.startAt !== undefined)) &&
          (!b.startAt || !review.readyAt || b.startAt >= review.readyAt) &&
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
    configured: settings.days.some((d) => dates.includes(d.date)) || !!calendarCapacity?.some((d) => d.timed),
    days,
    remaining,
    conflicts,
    scheduled: days.reduce((n, d) => n + d.blocks.reduce((sum, b) => sum + b.minutes, 0), 0),
    unscheduled: remaining.reduce((n, b) => n + b.minutes, 0),
  }
}
