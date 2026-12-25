import { z } from 'zod'
import {
  type CheckInPrompt,
  type CheckInSettings,
  type CheckInView,
  type ClassCheckIn,
  type ReminderSlot,
  classCheckInChanged,
  localFields,
  minute,
  paused,
  quiet,
} from '../domain/checkins'
import type { Workspace } from '../domain/types'
import { type Context, ensure, id, json } from './http'
import { digest, throttle, type Session } from './identity'
import type { RegisterTool } from './tool'
import { workspace } from './records'
import { type PushConfig, subscriptionSchema } from './push'
import { dispatchOne } from './checkin-dispatch'
import { classroomCursor } from './sync'
import {
  checkAgenda,
  commitCheckIn,
  enqueue,
  previewSeal,
  queueStatements,
  readSettings,
  reminderRuleSchema,
  schedulePreview,
  stale,
  type Stored,
  viewFrom,
} from './checkin-store'

export { reminderTemplate, restoreReminderTemplate, reminderRuleSchema } from './checkin-store'

const write = { operationId: z.uuid(), revision: z.int().min(0) }
const answerInput = z.strictObject({
  ...write,
  id: z.string().min(1).max(500),
  answer: z.enum([
    'continue',
    'five',
    'adjust',
    'notes',
    'homework',
    'nothing',
    'keep',
    'later',
    'slot',
    'skip',
    'today',
    'settings',
  ]),
})
const actions = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('preview'), rule: reminderRuleSchema }),
  z.strictObject({
    action: z.literal('save'),
    ...write,
    rule: reminderRuleSchema,
    seal: z.string().min(1).max(100),
  }),
  z.strictObject({
    action: z.literal('enable'),
    ...write,
    consent: z.literal(true),
    label: z.string().trim().min(1).max(60),
    subscription: subscriptionSchema,
  }),
  z.strictObject({
    action: z.literal('pause'),
    ...write,
    until: z.union([z.literal('indefinite'), z.iso.date()]),
  }),
  z.strictObject({ action: z.literal('resume'), ...write }),
  z.strictObject({ action: z.literal('disable'), ...write }),
  z.strictObject({ action: z.literal('test'), ...write }),
  answerInput.extend({ action: z.literal('respond') }),
])

const answerRef = (ctx: Context, row: Stored, prompt: CheckInPrompt) =>
  digest(
    JSON.stringify([
      ctx.user.id,
      ctx.user.version,
      row.study,
      row.agenda,
      row.classroom,
      prompt.id,
      prompt.choices.find((c) => c.action === 'slot')?.until,
    ]),
  )

export async function checkInView(ctx: Context, data: Workspace): Promise<CheckInView> {
  if (data.work.some((w) => w.status === 'open' && w.paperId && w.paperDeadline)) return { prompt: null }
  const row = await readSettings(ctx)
  const view = await viewFrom(ctx, data, row, await checkAgenda(ctx, row, 2, data.academic))
  if (view.prompt) view.prompt.id = await answerRef(ctx, row, view.prompt)
  return view
}

// Append to the study action's batch immediately after the new task. The final
// receipt guard rolls everything back if either revision changed in the meantime.
export async function classHomeworkWrites(ctx: Context, subjectId: string, ref: ClassCheckIn) {
  const { user, db, now } = ctx
  const row = await readSettings(ctx)
  ensure(row.revision === ref.revision, 409, classCheckInChanged)
  const data = await workspace(ctx)
  const agenda = await checkAgenda(ctx, row, 2, data.academic)
  const { prompt } = await viewFrom(ctx, data, row, agenda)
  ensure(
    prompt?.kind === 'class' &&
      prompt.subjectId === subjectId &&
      prompt.choices.some((choice) => choice.action === 'homework') &&
      (await answerRef(ctx, row, prompt)) === ref.id,
    409,
    classCheckInChanged,
  )
  return [
    db
      .prepare(
        'INSERT INTO checkin_settings(owner,rule,timezone,revision,last_response) ' +
          'SELECT ?,?,?,?,? WHERE changes()=1 AND coalesce((SELECT revision FROM checkin_settings WHERE owner=?),0)=? ' +
          'AND coalesce((SELECT revision FROM study_updates WHERE owner=?),0)=? ' +
          'AND coalesce((SELECT version FROM academic_plans WHERE owner=?),0)=? ' +
          'AND EXISTS(SELECT 1 FROM users WHERE id=? AND version=?) ' +
          `AND ${classroomCursor}=? ` +
          'ON CONFLICT(owner) DO UPDATE SET revision=excluded.revision,last_response=excluded.last_response',
      )
      .bind(
        user.id,
        JSON.stringify(row.rule),
        user.timezone,
        row.revision + 1,
        now,
        user.id,
        row.revision,
        user.id,
        row.study,
        user.id,
        row.agenda,
        user.id,
        user.version,
        user.id,
        now,
        row.classroom,
      ),
    db
      .prepare(
        'INSERT INTO checkin_responses(owner,occurrence,action,responded_at,snooze_until,expires_at) ' +
          "SELECT ?,?,'homework',?,NULL,? WHERE changes()=1 " +
          'ON CONFLICT(owner,occurrence) DO UPDATE SET action=excluded.action,responded_at=excluded.responded_at,' +
          'snooze_until=NULL,expires_at=excluded.expires_at',
      )
      .bind(user.id, prompt.id, now, prompt.expiresAt),
  ]
}

async function respond(ctx: Context, input: z.infer<typeof answerInput>, via: 'dashboard' | 'assistant') {
  if (input.answer === 'notes' || input.answer === 'homework') {
    const { prompt } = await checkInView(ctx, await workspace(ctx))
    ensure(
      prompt?.kind === 'class' &&
        prompt.id === input.id &&
        prompt.revision === input.revision &&
        prompt.choices.some((choice) => choice.action === input.answer),
      409,
      stale,
    )
    return {
      response: input.answer,
      resolved: false,
      subjectId: prompt.subjectId,
      classCheckIn: input.answer === 'homework' ? { id: prompt.id, revision: prompt.revision } : undefined,
      instruction:
        input.answer === 'notes'
          ? 'Ask what the learner covered. Save only confirmed notes via record_study with kind note. Then read get_check_in again for homework.'
          : 'Ask for the task and date. After approval, create the task via save_commitment with this classCheckIn reference. If the question expired, ask before saving the task without the reference.',
    }
  }
  return commitCheckIn(ctx, via, input, async (row) => {
    const { db, user, now } = ctx
    const data = await workspace(ctx)
    const agenda = await checkAgenda(ctx, row, 2, data.academic)
    const view = await viewFrom(ctx, data, { ...row, revision: input.revision }, agenda)
    const prompt = view.prompt
    ensure(
      prompt &&
        (await answerRef(ctx, row, prompt)) === input.id &&
        prompt.choices.some((c) => c.action === input.answer),
      409,
      stale,
    )
    const today = localFields(now, user.timezone).day
    const snooze =
      input.answer === 'later'
        ? now + 30 * minute
        : input.answer === 'slot'
          ? (prompt.choices.find((c) => c.action === 'slot')?.until ?? null)
          : null
    const jobs = [
      db
        .prepare(
          'INSERT INTO checkin_responses(owner,occurrence,action,responded_at,snooze_until,expires_at) VALUES (?,?,?,?,?,?) ' +
            'ON CONFLICT(owner,occurrence) DO UPDATE SET action=excluded.action,responded_at=excluded.responded_at,snooze_until=excluded.snooze_until,expires_at=excluded.expires_at',
        )
        .bind(user.id, prompt.id, input.answer, now, snooze, prompt.expiresAt),
    ]
    row.last_response = now
    if (input.answer === 'today') row.skip_day = today
    if (snooze && row.device && row.rule.mode !== 'visit') {
      const slot: ReminderSlot = {
        kind: 'daily',
        day: today,
        dueAt: snooze,
        expiresAt: prompt.expiresAt,
        occurrence: prompt.id,
      }
      jobs.push(enqueue(ctx, row, slot, 1, prompt.id))
    }
    const start = input.answer === 'continue' || input.answer === 'five'
    const replan = input.answer === 'adjust' || (start && ['restart', 'conflict'].includes(prompt.kind))
    return {
      jobs,
      guardStudy: true,
      detail: {
        response: input.answer,
        subjectId: prompt.subjectId,
        snoozedUntil: snooze,
        ...(start && {
          context: {
            start: 'go',
            subjectId: prompt.subjectId,
            ...(input.answer === 'five' && { minutes: 5 }),
          },
          taskId: prompt.taskId,
        }),
        instruction: [
          'This check-in recorded a choice only. Save tasks, answers or time separately with approval.',
          start &&
            'Call get_study_context with the returned context. Start one current step within that budget. Prefer the matching taskId if still due.',
          replan &&
            'Offer to review the remaining work with get_timetable and preview_academic_plan. Wait for approval before rescheduling.',
        ]
          .filter(Boolean)
          .join(' '),
      },
    }
  })
}
export function registerCheckInTools(ctx: Context, tool: RegisterTool) {
  tool(
    'get_check_in',
    'Read one due check-in on a voluntary visit. Honour a direct request first. If prompt is null, continue normally. No alert is sent.',
    z.strictObject({}),
    true,
    async () => {
      const { prompt, nextAt } = await checkInView(ctx, await workspace(ctx))
      return { prompt, nextAt }
    },
  )
  tool(
    'respond_check_in',
    'Send the learner’s choice as answer with the current prompt id, revision and a fresh operationId. Notes and homework only open the next step. Follow the returned instructions before saving. Later means 30 minutes. Slot means the displayed free time. This choice cannot change permissions, mark or submit work. Retry with the same operationId.',
    answerInput,
    false,
    async (input) => respond(ctx, input, 'assistant'),
  )
}
async function settings(ctx: Context, session: Session, config?: PushConfig): Promise<CheckInSettings> {
  const row = await readSettings(ctx)
  const { device } = row
  const zoneChanged = row.timezone !== ctx.user.timezone
  return {
    revision: row.revision,
    timezone: ctx.user.timezone,
    rule: row.rule,
    template: row.template ? reminderRuleSchema.parse(JSON.parse(row.template)) : undefined,
    zoneChanged,
    pauseUntil: paused(row.pause_until, localFields(ctx.now, ctx.user.timezone).day) ? row.pause_until : null,
    next: zoneChanged ? [] : schedulePreview(ctx, row, await checkAgenda(ctx, row)).slice(0, 2),
    device: device
      ? { here: device.session_hash === session.hash, label: device.label, expiresAt: device.expires_at }
      : undefined,
    publicKey: config?.vapid.publicKey,
  }
}

export async function checkinsRoute(req: Request, ctx: Context, session: Session, config?: PushConfig) {
  const { db, user, now } = ctx
  if (req.method === 'GET') return json(await settings(ctx, session, config))
  const input = actions.parse(await req.json())
  if (input.action === 'respond') return json(await respond(ctx, input, 'dashboard'))
  if (input.action === 'preview') {
    const row = await readSettings(ctx)
    const next = schedulePreview(ctx, { ...row, rule: input.rule }, await checkAgenda(ctx, row)).slice(0, 2)
    return json({ revision: row.revision, next, seal: await previewSeal(ctx, row, input.rule, next) })
  }
  const result = await commitCheckIn(ctx, 'dashboard', input, async (row) => {
    const jobs: D1PreparedStatement[] = []
    const day = localFields(now, user.timezone).day
    if (input.action === 'test') {
      ensure(config && row.device?.session_hash === session.hash, 409, 'Enable this device first.')
      ensure(
        !paused(row.pause_until, day) && !quiet(row.rule, now, row.timezone) && row.skip_day !== day,
        409,
        'Try again outside quiet or paused hours.',
      )
      await throttle(db, 'test-reminder:' + user.id, now, 1, 60)
      const testId = id()
      jobs.push(
        enqueue(
          ctx,
          row,
          { kind: 'daily', day, dueAt: now, expiresAt: now + minute, occurrence: testId },
          2,
          null,
          testId,
        ),
      )
      return { jobs, detail: { testId } }
    }
    row.schedule_version++
    jobs.push(
      db
        .prepare(
          "UPDATE checkin_dispatch SET state='suppressed',ready_at=NULL WHERE owner=? AND state IN ('pending','leased')",
        )
        .bind(user.id),
    )
    const needsAgenda = input.action === 'enable' || input.action === 'save' || input.action === 'resume'
    const agenda = needsAgenda ? await checkAgenda(ctx, row) : null
    if (input.action === 'save') {
      row.rule = input.rule
      row.timezone = user.timezone
      row.template = null
      const next = schedulePreview(ctx, row, agenda!)
      ensure(
        input.seal === (await previewSeal(ctx, { ...row, revision: input.revision }, input.rule, next)),
        409,
        'The proposed times changed. Preview again before saving.',
      )
    }
    if (input.action === 'enable') {
      ensure(config, 409, 'Phone reminders are disabled on this instance. Use a calendar reminder instead.')
      ensure(
        row.rule.mode !== 'visit' && row.timezone === user.timezone && !paused(row.pause_until, day),
        409,
        'Choose and confirm a schedule first.',
      )
      ensure(
        !input.subscription.expirationTime || input.subscription.expirationTime > now,
        409,
        'This subscription expired. Enable this device again.',
      )
      const installation = id(),
        subscription = JSON.stringify(input.subscription)
      const endpointHash = await digest('endpoint:' + input.subscription.endpoint)
      const expires = await db
        .prepare('SELECT expires_at FROM sessions WHERE token_hash=? AND owner=? AND expires_at>?')
        .bind(session.hash, user.id, now)
        .first<number>('expires_at')
      ensure(expires, 401, 'Sign in again before enabling this device.')
      row.device = {
        installation,
        subscription,
        label: input.label,
        session_hash: session.hash,
        origin: ctx.origin,
        expires_at: expires,
      }
      jobs.push(
        db
          .prepare(
            'INSERT INTO checkin_devices(owner,installation,session_hash,endpoint_hash,subscription,origin,label,created_at) VALUES (?,?,?,?,?,?,?,?) ' +
              'ON CONFLICT(owner) DO UPDATE SET installation=excluded.installation,session_hash=excluded.session_hash,endpoint_hash=excluded.endpoint_hash,subscription=excluded.subscription,origin=excluded.origin,label=excluded.label,created_at=excluded.created_at',
          )
          .bind(
            user.id,
            installation,
            session.hash,
            endpointHash,
            subscription,
            ctx.origin,
            input.label,
            now,
          ),
      )
      row.last_response = now
    }
    if (input.action === 'pause') {
      ensure(input.until === 'indefinite' || input.until > day, 400, 'Choose a future date to resume.')
      row.pause_until = input.until
    }
    if (input.action === 'resume') {
      ensure(row.timezone === user.timezone, 409, 'Review the new timezone before resuming.')
      row.pause_until = null
      row.last_response = now
    }
    if (input.action === 'disable' || row.rule.mode === 'visit') {
      jobs.push(db.prepare('DELETE FROM checkin_devices WHERE owner=?').bind(user.id))
      row.device = undefined
    }
    // Disabling or indefinitely pausing does not depend on any course integration.
    if (agenda) jobs.push(...queueStatements(ctx, row, agenda))
    else
      jobs.push(
        db
          .prepare('UPDATE checkin_settings SET refill_at=? WHERE owner=?')
          .bind(row.device && input.action === 'pause' && input.until !== 'indefinite' ? now : null, user.id),
      )
    return { jobs, guardStudy: needsAgenda }
  })
  if (input.action === 'test' && config && typeof result.testId === 'string') {
    await dispatchOne(db, result.testId, config, { now, study: ctx.options })
    const state = await db
      .prepare('SELECT state FROM checkin_dispatch WHERE id=? AND owner=?')
      .bind(result.testId, user.id)
      .first('state')
    return json({ version: result.version, state })
  }
  return json(result)
}
