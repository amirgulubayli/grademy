import { z } from 'zod'
import { itemRef, calendar, operationId, subjectId } from './contracts'
import { commitChange } from './changes'
import { ensure, type Context } from './http'
import { workspace } from './records'
import { emptySchedule, weekDates, weekPlan, shiftDate, type Schedule } from '../domain/week'
import { plan } from '../domain/planner'
import { legacyDates } from './academic'
import { assessmentBrief } from '../domain/academic'

const available = z.strictObject({ date: calendar, minutes: z.int().min(0).max(1440) })
export const scheduleSchema = z.strictObject({
  operationId,
  version: z.int().min(0),
  confirm: z.literal(true),
  days: z
    .array(available)
    .max(7)
    .optional()
    .describe(
      'Replace all availability for this rolling week, in local dates and remaining minutes. Omit to preserve.',
    ),
  pins: z
    .array(available.extend({ minutes: z.int().min(1).max(1440), commitmentId: subjectId }))
    .max(50)
    .optional()
    .describe('Replace all confirmed task reservations. Omit to preserve.'),
  review: z
    .strictObject({
      workId: itemRef,
      action: z.enum(['defer', 'dismiss', 'restore']),
      until: calendar.optional(),
    })
    .optional(),
})
const stale = 'The plan changed. Read the week again before saving.'
export async function readWeek(ctx: Context) {
  const data = await workspace(ctx)
  if (data.work.some((w) => w.status === 'open' && w.paperDeadline))
    return { instruction: 'Finish the running paper before planning.' }
  const settings = data.schedule ?? emptySchedule()
  const week = weekPlan(data, settings)
  const dates = week.days.map((d) => d.date)
  const active = new Set(data.subjects.filter((s) => !s.archived).map((s) => s.id))
  const tasks = data.commitments.filter((t) => !t.done && active.has(t.subjectId))
  return {
    asOf: ctx.now,
    timezone: ctx.user.timezone,
    version: settings.version,
    ...week,
    pins: settings.pins.filter((p) => dates.includes(p.date) && tasks.some((t) => t.id === p.commitmentId)),
    tasks: tasks.slice(0, 50),
    moreTasks: tasks.length > 50,
    legacy: legacyDates(data.subjects, data.academic),
    assessments: data.academic?.assessments
      .filter((a) => a.status !== 'done')
      .slice(0, 16)
      .map(assessmentBrief),
    shortfalls: data.academic?.conflicts.slice(0, 16),
    reviews: data.plan.reviews.slice(0, 50),
    moreReviews: data.plan.reviews.length > 50,
    adjustments: settings.reviews,
    instruction:
      'Use confirmed availability only. Keep pinned tasks and approved assessment blocks. Confirm scope and effort for legacy dates with preview_academic_plan. Never deduct time until the learner confirms work. Respect readyAt before starting recall.',
  }
}
export async function saveWeek(
  ctx: Context,
  input: z.infer<typeof scheduleSchema>,
  via: 'assistant' | 'dashboard',
) {
  return commitChange(ctx, 'save_week_plan', via, input, stale, async () => {
    const { db, user, now } = ctx
    const revision =
      (await db
        .prepare('SELECT revision FROM study_updates WHERE owner=?')
        .bind(user.id)
        .first<number>('revision')) ?? 0
    const data = await workspace(ctx)
    const original = data.schedule ?? emptySchedule()
    ensure(original.version === input.version, 409, stale)
    ensure(input.days || input.pins || input.review, 400, 'Choose what to change.')
    const dates = weekDates(now, user.timezone)
    const tasks = data.commitments.filter(
      (t) =>
        !t.done &&
        t.minutes > 0 &&
        data.subjects.some((s) => s.id === t.subjectId && !s.archived) &&
        !data.academic?.assessments.some((a) => a.commitmentId === t.id && a.status !== 'open'),
    )
    const days = input.days ?? original.days.filter((d) => dates.includes(d.date))
    const pins =
      input.pins ??
      original.pins.filter((p) => dates.includes(p.date) && tasks.some((t) => t.id === p.commitmentId))
    ensure(
      days.every((d) => dates.includes(d.date)) && new Set(days.map((d) => d.date)).size === days.length,
      400,
      'Set each date in this week at most once.',
    )
    ensure(
      pins.every((p) => dates.includes(p.date) && tasks.some((t) => t.id === p.commitmentId)) &&
        new Set(pins.map((p) => p.commitmentId + '/' + p.date)).size === pins.length,
      400,
      'Choose an open task and a day this week. Pin a task only once per day.',
    )
    const edit = input.review
    const reviews = original.reviews.filter(
      (r) => r.workId !== edit?.workId && data.work.some((w) => w.id === r.workId),
    )
    if (edit) {
      const baseline = plan({ ...data, schedule: emptySchedule() }).reviews.find(
        (r) => r.workId === edit.workId,
      )
      ensure(baseline, 409, 'This review is no longer current. Refresh your plan.')
      if (edit.action === 'defer') {
        ensure(
          edit.until &&
            edit.until > dates[0] &&
            edit.until >= baseline.date &&
            edit.until <= shiftDate(dates[0], 365),
          400,
          'Choose a future date within a year, on or after the original review.',
        )
        reviews.push({ workId: edit.workId, action: 'defer', until: edit.until })
      } else if (edit.action === 'dismiss') reviews.push({ workId: edit.workId, action: 'dismiss' })
    }
    const settings: Schedule = { version: input.version + 1, days, pins, reviews }
    if (input.days || input.pins)
      ensure(
        !weekPlan(data, settings).conflicts.length,
        400,
        'A pin or approved session exceeds available time, remaining work or the deadline. Review the timetable or adjust the pin first.',
      )
    const stmt = db
      .prepare(
        `INSERT INTO study_schedule(owner,settings,version)
     SELECT ?,?,? WHERE COALESCE((SELECT revision FROM study_updates WHERE owner=?),0)=?
     ON CONFLICT(owner) DO UPDATE SET settings=excluded.settings,version=excluded.version WHERE study_schedule.version=?`,
      )
      .bind(
        user.id,
        JSON.stringify({ days, pins, reviews }),
        settings.version,
        user.id,
        revision,
        input.version,
      )
    return { batch: [stmt], receipt: { version: settings.version, savedAt: now } }
  })
}
