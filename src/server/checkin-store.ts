import { z } from 'zod'
import { reminderAgenda } from './academic-records'
import {
  blankAgenda,
  checkInDecision,
  defaultRule,
  localFields,
  minute,
  reminderSlots,
  upcoming,
  type CheckInResponse,
  type ReminderRule,
  type ReminderAgenda,
  type CheckInView,
  type ReminderSlot,
} from '../domain/checkins'
import type { Workspace } from '../domain/types'
import { digest } from './identity'
import { ensure, id, type Context } from './http'
import { classroomCursor } from './sync'

const clock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
const day = z.int().min(0).max(6)
export const reminderRuleSchema = z
  .strictObject({
    mode: z.enum(['visit', 'weekdays', 'weekly', 'daily', 'after-class']),
    days: z.array(day).max(7),
    time: clock,
    quietFrom: clock,
    quietTo: clock,
    askAfterClass: z.boolean(),
    weeklyDay: day.optional(),
  })
  .refine((r) => r.mode === 'visit' || r.mode === 'daily' || r.days.length > 0, 'Choose at least one day.')
  .refine(
    (r) => r.mode !== 'after-class' || r.askAfterClass,
    'Enable after-class questions to use this schedule.',
  )
  .refine((r) => r.quietFrom !== r.quietTo, 'Choose distinct quiet hours.')
  .refine((r) => r.days.length === new Set(r.days).size, 'Choose each weekday once.')
type SettingsRow = {
  rule: string
  timezone: string
  revision: number
  schedule_version: number
  pause_until: string | null
  skip_day: string | null
  last_response: number
  refill_at: number | null
  agenda_version: number
  template: string | null
}
export type Device = {
  installation: string
  subscription: string
  origin: string
  session_hash: string
  label: string
  expires_at: number
}
export type Stored = Omit<SettingsRow, 'rule'> & {
  rule: ReminderRule
  study: number
  agenda: number
  classroom: string
  device?: Device
}
export async function readSettings(ctx: Context): Promise<Stored> {
  const { db, now, user } = ctx
  const [settings, devices, cursors] = await db.batch([
    db.prepare('SELECT * FROM checkin_settings WHERE owner=?').bind(user.id),
    db
      .prepare(
        'SELECT d.installation,d.subscription,d.origin,d.session_hash,d.label,s.expires_at FROM checkin_devices d JOIN sessions s ON d.session_hash=s.token_hash AND d.owner=s.owner WHERE d.owner=? AND s.expires_at>?',
      )
      .bind(user.id, now),
    db
      .prepare(
        `SELECT coalesce((SELECT revision FROM study_updates WHERE owner=?),0) AS study,
          coalesce((SELECT version FROM academic_plans WHERE owner=?),0) AS agenda,
          ${classroomCursor} AS classroom`,
      )
      .bind(user.id, user.id, user.id, now),
  ])
  const row = settings.results[0] as SettingsRow | undefined
  return {
    timezone: user.timezone,
    revision: 0,
    schedule_version: 0,
    pause_until: null,
    skip_day: null,
    last_response: 0,
    refill_at: null,
    agenda_version: 0,
    template: null,
    ...row,
    rule: row ? reminderRuleSchema.parse(JSON.parse(row.rule)) : defaultRule,
    ...(cursors.results[0] as Pick<Stored, 'study' | 'agenda' | 'classroom'>),
    device: devices.results[0] as Device | undefined,
  }
}
export async function checkAgenda(
  ctx: Context,
  row: Stored,
  days = 16,
  existing?: Workspace['academic'],
): Promise<ReminderAgenda> {
  if (!row.agenda || ctx.options?.academic === false) return blankAgenda()
  return reminderAgenda(ctx, ctx.now - 8 * 24 * 60 * minute, ctx.now + days * 24 * 60 * minute, existing)
}
export async function recentResponses(ctx: Context): Promise<CheckInResponse[]> {
  return (
    await ctx.db
      .prepare(
        'SELECT occurrence,action,responded_at,snooze_until FROM checkin_responses WHERE owner=? AND expires_at>?',
      )
      .bind(ctx.user.id, ctx.now)
      .all<CheckInResponse>()
  ).results
}
export async function viewFrom(
  ctx: Context,
  data: Workspace,
  row: Stored,
  agenda: ReminderAgenda,
): Promise<CheckInView> {
  const result = checkInDecision(data, agenda, {
    zone: row.timezone,
    rule: row.rule,
    revision: row.revision,
    pause: row.pause_until,
    skip: row.skip_day,
    responses: await recentResponses(ctx),
  })
  return result
}

export function schedulePreview(ctx: Context, row: Stored, agenda: ReminderAgenda) {
  const zone = ctx.user.timezone
  return upcoming(
    reminderSlots(row.rule, zone, localFields(ctx.now, zone).day, agenda),
    ctx.now,
    row.pause_until,
    row.skip_day,
  )
}
export async function previewSeal(ctx: Context, state: Stored, rule: ReminderRule, next: ReminderSlot[]) {
  // The approved preview is tied to the latest rule, agenda and two upcoming times.
  return digest(
    JSON.stringify([ctx.user.id, ctx.user.timezone, state.revision, state.agenda, rule, next.slice(0, 2)]),
  )
}

export function enqueue(
  ctx: Context,
  row: Stored,
  slot: ReminderSlot,
  generation = 0,
  prompt: string | null = null,
  key = id(),
) {
  return ctx.db
    .prepare(
      'INSERT OR IGNORE INTO checkin_dispatch(id,owner,installation,schedule_version,local_day,occurrence,generation,due_at,expires_at,ready_at,prompt,response_deadline) ' +
        'SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM checkin_settings c JOIN checkin_devices d ON c.owner=d.owner WHERE c.owner=? AND c.schedule_version=? AND d.installation=? AND c.revision=?) ' +
        'ON CONFLICT(owner,installation,schedule_version,occurrence,generation) DO UPDATE SET due_at=excluded.due_at,expires_at=excluded.expires_at,response_deadline=excluded.response_deadline,' +
        "ready_at=excluded.ready_at,state='pending',lease=NULL,handled_at=NULL WHERE checkin_dispatch.state='suppressed' AND excluded.generation=0 AND checkin_dispatch.due_at<>excluded.due_at",
    )
    .bind(
      key,
      ctx.user.id,
      row.device!.installation,
      row.schedule_version,
      slot.day,
      slot.occurrence,
      generation,
      slot.dueAt,
      Math.min(slot.expiresAt, slot.dueAt + 15 * minute),
      slot.dueAt,
      prompt,
      slot.expiresAt,
      ctx.user.id,
      row.schedule_version,
      row.device!.installation,
      row.revision,
    )
}
export function queueStatements(ctx: Context, row: Stored, agenda: ReminderAgenda) {
  const { db, user, now } = ctx
  const active =
    !!row.device &&
    row.timezone === user.timezone &&
    row.rule.mode !== 'visit' &&
    !['unanswered', 'indefinite'].includes(row.pause_until ?? '')
  const jobs = [
    db
      .prepare('UPDATE checkin_settings SET refill_at=?,agenda_version=? WHERE owner=? AND revision=?')
      .bind(active ? now + 6 * 60 * minute : null, row.agenda, user.id, row.revision),
  ]
  if (row.agenda !== row.agenda_version)
    jobs.push(
      db
        .prepare(
          "DELETE FROM checkin_dispatch WHERE owner=? AND generation=0 AND due_at>? AND state='pending' AND schedule_version=? AND EXISTS(SELECT 1 FROM checkin_settings WHERE owner=? AND revision=?)",
        )
        .bind(user.id, now, row.schedule_version, user.id, row.revision),
    )
  if (active)
    for (const slot of schedulePreview(ctx, row, agenda).slice(0, 7)) jobs.push(enqueue(ctx, row, slot))
  return jobs
}
export const stale = 'This check-in changed. Refresh to see what still needs attention.'

// Check-in receipts have their own cursor. A click never increments the study counter.
// Keep the guarded write and its NOT NULL receipt adjacent so that changes() forces rollback.
export async function commitCheckIn(
  ctx: Context,
  via: 'dashboard' | 'assistant',
  input: { operationId: string; revision: number },
  prepare: (
    row: Stored,
  ) => Promise<{ jobs: D1PreparedStatement[]; detail?: Record<string, unknown>; guardStudy?: boolean }>,
) {
  const { db, now, user } = ctx
  const fingerprint = await digest(JSON.stringify(['check-in', via, input]))
  const prior = async () => {
    const previous = await db
      .prepare('SELECT result,fingerprint FROM receipts WHERE owner=? AND operation_id=?')
      .bind(user.id, input.operationId)
      .first<{ result: string; fingerprint: string }>()
    ensure(
      !previous || previous.fingerprint === fingerprint,
      409,
      'This change identifier has already been used.',
    )
    return previous ? (JSON.parse(previous.result) as Record<string, unknown>) : null
  }
  const saved = await prior()
  if (saved) return saved
  try {
    const row = await readSettings(ctx)
    ensure(row.revision === input.revision, 409, stale)
    row.revision++
    const { jobs, detail, guardStudy } = await prepare(row)
    const receipt: Record<string, unknown> = { version: row.revision, savedAt: now, ...detail }
    const first = db
      .prepare(
        'INSERT INTO checkin_settings(owner,rule,timezone,revision,schedule_version,pause_until,skip_day,last_response,refill_at,agenda_version,template) ' +
          'SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE coalesce((SELECT revision FROM checkin_settings WHERE owner=?),0)=? ' +
          (guardStudy
            ? `AND coalesce((SELECT revision FROM study_updates WHERE owner=?),0)=?
               AND coalesce((SELECT version FROM academic_plans WHERE owner=?),0)=?
               AND EXISTS(SELECT 1 FROM users WHERE id=? AND version=?)
               AND ${classroomCursor}=? `
            : '') +
          'ON CONFLICT(owner) DO UPDATE SET rule=excluded.rule,timezone=excluded.timezone,revision=excluded.revision,schedule_version=excluded.schedule_version,pause_until=excluded.pause_until,skip_day=excluded.skip_day,last_response=excluded.last_response,template=excluded.template',
      )
      .bind(
        user.id,
        JSON.stringify(row.rule),
        row.timezone,
        row.revision,
        row.schedule_version,
        row.pause_until,
        row.skip_day,
        row.last_response,
        row.refill_at,
        row.agenda_version,
        row.template,
        user.id,
        input.revision,
        ...(guardStudy
          ? [user.id, row.study, user.id, row.agenda, user.id, user.version, user.id, now, row.classroom]
          : []),
      )
    await db.batch([
      first,
      db
        .prepare(
          'INSERT INTO receipts(owner,operation_id,fingerprint,result,created_at) VALUES(?,?,?,CASE WHEN changes()=1 THEN ? END,?)',
        )
        .bind(user.id, input.operationId, fingerprint, JSON.stringify(receipt), now),
      ...jobs,
    ])
    return receipt
  } catch (error) {
    const won = await prior()
    if (won) return won
    if (
      String(error).includes('receipts.result') ||
      String(error).includes('UNIQUE constraint failed: checkin_')
    )
      ensure(false, 409, stale)
    throw error
  }
}

export async function reminderTemplate(ctx: Context) {
  const row = await ctx.db
    .prepare('SELECT rule,template FROM checkin_settings WHERE owner=?')
    .bind(ctx.user.id)
    .first<{ rule: string; template: string | null }>()
  return row ? reminderRuleSchema.parse(JSON.parse(row.template ?? row.rule)) : undefined
}
export function restoreReminderTemplate(ctx: Context, rule: ReminderRule) {
  // Opt-in, push endpoints, pause history and schedule activation never transfer.
  return ctx.db
    .prepare(
      'INSERT OR IGNORE INTO checkin_settings(owner,rule,timezone,revision,template) VALUES(?,?,?,1,?)',
    )
    .bind(
      ctx.user.id,
      JSON.stringify(defaultRule),
      ctx.user.timezone,
      JSON.stringify(reminderRuleSchema.parse(rule)),
    )
}
