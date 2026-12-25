import {
  localFields,
  minute,
  paused,
  quiet,
  reminderSlots,
  wallTime,
  type CheckInPrompt,
} from '../domain/checkins'
import { shiftDate } from '../domain/week'
import { id, type Context, type StudyOptions } from './http'
import { getProfile } from './identity'
import { preparePush, subscriptionSchema, type PushConfig } from './push'
import { workspace } from './records'
import { checkInCleanup } from './checkin-cleanup'
import { classroomCursor } from './sync'
import { checkAgenda, queueStatements, readSettings, viewFrom, type Stored } from './checkin-store'

type Dispatch = {
  id: string
  owner: string
  installation: string
  schedule_version: number
  generation: number
  due_at: number
  expires_at: number
  occurrence: string
  local_day: string
  state: string
  lease: string
  prompt: string | null
}
type TickOptions = {
  now?: number
  limit?: number
  study?: StudyOptions
  beforeHandoff?: () => Promise<void>
}
type Result = 'skipped' | 'suppressed' | 'failed' | 'ambiguous' | 'accepted' | 'gone'
const hold = 2 * minute

async function context(db: D1Database, owner: string, now: number, options?: StudyOptions) {
  const user = await getProfile(db, owner)
  if (!user) return null
  const ctx: Context = { db, origin: '', user, now, options }
  const row = await readSettings(ctx)
  if (row.device) ctx.origin = row.device.origin
  return { ctx, row }
}

async function stopIfUnanswered(ctx: Context, row: Stored) {
  const { db, user, now } = ctx
  if (row.pause_until === 'unanswered') return true
  const count = await db
    .prepare(
      "SELECT count(*) AS n FROM (SELECT 1 FROM checkin_dispatch WHERE owner=? AND state='accepted' AND generation=0 AND handled_at>? AND response_deadline<=? LIMIT 3)",
    )
    .bind(user.id, row.last_response, now)
    .first<number>('n')
  if (!count || count < 3) return false
  const stopped = await db
    .prepare(
      "UPDATE checkin_settings SET pause_until='unanswered',revision=revision+1,refill_at=NULL WHERE owner=? AND revision=?",
    )
    .bind(user.id, row.revision)
    .run()
  if (stopped.meta.changes)
    await db
      .prepare(
        "UPDATE checkin_dispatch SET state='suppressed',ready_at=NULL WHERE owner=? AND schedule_version=? AND state IN ('pending','leased')",
      )
      .bind(user.id, row.schedule_version)
      .run()
  return true
}

async function finish(ctx: Pick<Context, 'db' | 'now'>, job: Dispatch, result: Result) {
  await ctx.db
    .prepare(
      "UPDATE checkin_dispatch SET state=?,ready_at=NULL,handled_at=? WHERE id=? AND lease=? AND state IN ('leased','sending')",
    )
    .bind(result, ctx.now, job.id, job.lease)
    .run()
  return result
}

// One CAS moves a pending job into a short lease. A crash before handoff is recoverable.
// After handoff, an uncertain outcome consumes its budget and must never be retried.
export async function dispatchOne(
  db: D1Database,
  jobId: string,
  config: PushConfig,
  opts: TickOptions = {},
): Promise<Result> {
  const now = opts.now ?? Date.now()
  const lease = id()
  const job = await db
    .prepare(
      "UPDATE checkin_dispatch SET state='leased',lease=?,ready_at=? WHERE id=? AND state IN ('pending','leased') AND ready_at<=? RETURNING *",
    )
    .bind(lease, now + hold, jobId, now)
    .first<Dispatch>()
  if (!job) return 'skipped'
  const stop = (reason: Result = 'suppressed') => finish({ db, now }, job, reason)
  if (job.expires_at <= now) return stop()
  const current = await context(db, job.owner, now, opts.study)
  if (!current) return stop()
  const { ctx, row } = current
  const device = row.device
  // A rollback can make a saved timetable unreadable. Never treat it as a
  // free day or disregard a holiday while other features remain available.
  if (row.agenda && ctx.options?.academic === false) return stop()
  if (
    !device ||
    device.installation !== job.installation ||
    row.schedule_version !== job.schedule_version ||
    row.timezone !== ctx.user.timezone
  )
    return stop()
  const zone = row.timezone
  const today = localFields(now, zone).day
  const test = job.generation === 2
  if (
    today !== job.local_day ||
    paused(row.pause_until, today) ||
    row.skip_day === today ||
    row.rule.mode === 'visit' ||
    quiet(row.rule, now, zone)
  )
    return stop()
  if (!test && (await stopIfUnanswered(ctx, row))) return stop()
  const data = test ? undefined : await workspace(ctx)
  const agenda = await checkAgenda(ctx, row, 2, data?.academic)
  if (agenda.holidays.includes(today)) return stop()
  if (
    job.generation === 0 &&
    !reminderSlots(row.rule, zone, today, agenda, 1).some(
      (s) => s.occurrence === job.occurrence && s.dueAt === job.due_at,
    )
  )
    return stop()
  let prompt: CheckInPrompt | null = null
  if (data) {
    prompt = (await viewFrom(ctx, data, row, agenda)).prompt
    if (!prompt || prompt.kind === 'setup' || (job.generation === 1 && job.prompt !== prompt.id))
      return stop()
    // A recent answer or active draft means the learner is already here.
    if (data.work.some((w) => w.updatedAt >= now - 5 * minute && w.updatedAt <= now)) return stop()
    if (
      data.work.some(
        (w) =>
          w.updatedAt >= job.due_at &&
          w.updatedAt <= now &&
          (!prompt?.subjectId || w.subjectId === prompt.subjectId),
      )
    )
      return stop()
  }
  const parsed = subscriptionSchema.safeParse(JSON.parse(device.subscription))
  if (!parsed.success || (parsed.data.expirationTime && parsed.data.expirationTime <= now)) {
    await db
      .prepare('DELETE FROM checkin_devices WHERE owner=? AND installation=?')
      .bind(job.owner, device.installation)
      .run()
    return stop('gone')
  }
  let send: Awaited<ReturnType<typeof preparePush>>
  try {
    send = await preparePush(
      parsed.data,
      config,
      Math.max(0, Math.min(120, Math.floor((job.expires_at - now) / 1000))),
    )
  } catch {
    return stop('failed')
  }
  await opts.beforeHandoff?.()
  const at = opts.now ?? Date.now()
  if (
    quiet(row.rule, at, zone) ||
    agenda.busy?.some((b) => b.start <= at && b.end > at) ||
    (parsed.data.expirationTime && parsed.data.expirationTime <= at) ||
    localFields(at, zone).day !== today ||
    at >= job.expires_at ||
    (prompt && at >= prompt.expiresAt)
  )
    return stop()
  // A weekly question or a distant deadline may still be useful tomorrow.
  // Each unanswered routine dispatch counts by the next local day regardless.
  const responseDeadline = Math.min(
    prompt?.expiresAt ?? job.expires_at,
    wallTime(shiftDate(today, 1), '00:00', zone),
  )
  let allowed: boolean
  try {
    // The token, schedule revision, source revisions, paper status and device consent are
    // all checked inside the last write. Independent workers share the unique daily cap.
    const claim = await db
      .prepare(
        "UPDATE checkin_dispatch SET state='sending',handled_at=?,ready_at=?,prompt=?,response_deadline=? WHERE id=? AND lease=? AND state='leased' AND ready_at>? " +
          'AND EXISTS(SELECT 1 FROM checkin_settings c JOIN checkin_devices d ON d.owner=c.owner JOIN sessions s ON d.session_hash=s.token_hash AND d.owner=s.owner JOIN users u ON u.id=c.owner ' +
          'WHERE c.owner=? AND c.revision=? AND c.schedule_version=? AND d.installation=? AND s.expires_at>? AND u.timezone=c.timezone AND u.version=?) ' +
          'AND coalesce((SELECT revision FROM study_updates WHERE owner=?),0)=? AND coalesce((SELECT version FROM academic_plans WHERE owner=?),0)=? ' +
          `AND ${classroomCursor}=? ` +
          "AND NOT EXISTS (SELECT 1 FROM effort_state WHERE owner=? AND json_extract(timer,'$.activeSince') IS NOT NULL) " +
          'AND NOT EXISTS (SELECT 1 FROM papers WHERE owner=? AND sealed IS NULL AND deadline>?)',
      )
      .bind(
        at,
        at + hold,
        prompt?.id ?? null,
        responseDeadline,
        job.id,
        job.lease,
        at,
        job.owner,
        row.revision,
        row.schedule_version,
        device.installation,
        at,
        ctx.user.version,
        job.owner,
        row.study,
        job.owner,
        row.agenda,
        job.owner,
        at,
        row.classroom,
        job.owner,
        job.owner,
        at,
      )
      .run()
    allowed = !!claim.meta.changes
  } catch (error) {
    if (!String(error).includes('UNIQUE constraint failed')) throw error
    allowed = false
  }
  if (!allowed) return stop()
  let result: Result
  try {
    result = await send()
  } catch {
    result = 'ambiguous'
  }
  if (result === 'gone') {
    await db
      .prepare('DELETE FROM checkin_devices WHERE owner=? AND installation=?')
      .bind(job.owner, job.installation)
      .run()
  }
  return finish({ db, now: at }, job, result)
}

export async function runCheckIns(db: D1Database, config: PushConfig, opts: TickOptions = {}) {
  const now = opts.now ?? Date.now()
  const limit = Math.max(1, Math.min(32, Math.trunc(opts.limit ?? 8)))
  // An indexed late scan avoids waking every account just to find a changed class.
  const cleanup = checkInCleanup(db, now)
  const batch = await db.batch([
    db
      .prepare(
        "UPDATE checkin_dispatch SET state='ambiguous',ready_at=NULL WHERE id IN (SELECT id FROM checkin_dispatch WHERE ready_at<=? AND state='sending' ORDER BY ready_at LIMIT ?)",
      )
      .bind(now, limit),
    db
      .prepare(
        "UPDATE checkin_dispatch SET state='suppressed',ready_at=NULL,handled_at=? WHERE id IN (SELECT id FROM checkin_dispatch INDEXED BY checkin_pending_expiry WHERE expires_at<=? AND state IN ('pending','leased') AND ready_at<=? ORDER BY expires_at LIMIT 128)",
      )
      .bind(now, now, now),
    ...cleanup,
    db
      .prepare('SELECT owner FROM checkin_settings WHERE refill_at<=? ORDER BY refill_at LIMIT ?')
      .bind(now, limit),
    db
      .prepare(
        'SELECT a.owner FROM academic_plans a INDEXED BY checkin_agenda_changes JOIN checkin_settings c ON a.owner=c.owner WHERE a.updated_at>=? AND c.refill_at IS NOT NULL AND c.agenda_version<>a.version ORDER BY a.updated_at LIMIT ?',
      )
      .bind(now - 10 * minute, limit),
  ])
  const owners = new Set(batch.slice(-2).flatMap((s) => s.results.map((r) => (r as { owner: string }).owner)))
  const counts = {
    checked: 0,
    refilled: 0,
    accepted: 0,
    suppressed: batch[1].meta.changes,
    failed: 0,
    ambiguous: batch[0].meta.changes,
    gone: 0,
    skipped: 0,
    errors: 0,
  }
  for (const owner of owners) {
    try {
      const active = await context(db, owner, now, opts.study)
      if (!active) continue
      const { ctx, row } = active
      if (await stopIfUnanswered(ctx, row)) continue
      await db.batch(queueStatements(ctx, row, await checkAgenda(ctx, row)))
      counts.refilled++
    } catch {
      counts.errors++
    }
  }
  const pending = await db
    .prepare(
      "SELECT id FROM checkin_dispatch WHERE ready_at>? AND ready_at<=? AND expires_at>? AND state IN ('pending','leased') ORDER BY ready_at LIMIT ?",
    )
    .bind(now - 15 * minute, now, now, limit)
    .all<{ id: string }>()
  for (const job of pending.results) {
    try {
      counts.checked++
      counts[await dispatchOne(db, job.id, config, opts)]++
    } catch {
      counts.errors++
    }
  }
  return counts
}
