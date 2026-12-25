import { z } from 'zod'
import {
  duration,
  effortForecast,
  overlap,
  type EffortEntry,
  type EffortState,
  type EffortLink,
  type Span,
  type RunningTimer,
} from '../domain/effort'
import { readAcademic } from './academic-records'
import { operationId, subjectId } from './contracts'
import { commitChange } from './changes'
import { ensure, id, json, type Context } from './http'
import type { RegisterTool } from './tool'

const ref = z.string().uuid()
const refs = {
  subjectId,
  assessmentId: ref.optional(),
  blockId: ref.optional(),
  commitmentId: ref.optional(),
  workId: ref.optional(),
}
const time = z.int().min(0).max(8640000000000000)
const minutes = z.int().min(1).max(720)
const inputSchema = z.strictObject({
  operationId,
  version: z.int().min(0),
  action: z.enum(['report', 'start', 'pause', 'resume', 'finish', 'discard', 'correct', 'remove']),
  ...refs,
  subjectId: subjectId.optional(),
  entryId: ref.optional(),
  minutes: minutes.optional(),
  endedAt: time.optional(),
})
type Input = z.infer<typeof inputSchema>

export async function readEffort(ctx: Context): Promise<EffortState> {
  const [cursor, entries] = await ctx.db.batch([
    ctx.db.prepare('SELECT version,timer FROM effort_state WHERE owner=?').bind(ctx.user.id),
    ctx.db
      .prepare('SELECT entry FROM effort_entries WHERE owner=? ORDER BY ended_at DESC,id')
      .bind(ctx.user.id),
  ])
  const state = cursor.results[0] as { version: number; timer: string | null } | undefined
  return {
    version: state?.version ?? 0,
    running: state?.timer ? JSON.parse(state.timer) : undefined,
    entries: (entries.results as { entry: string }[]).map((r) => JSON.parse(r.entry) as EffortEntry),
  }
}

const academicState = (ctx: Context) => (ctx.options?.academic === false ? undefined : readAcademic(ctx))
async function link(ctx: Context, p: Input): Promise<EffortLink> {
  const { subjectId, assessmentId, blockId, commitmentId, workId } = p
  const owner = ctx.user.id
  ensure(
    subjectId &&
      (await ctx.db
        .prepare('SELECT id FROM subjects WHERE owner=? AND id=? AND archived=0')
        .bind(owner, subjectId)
        .first()),
    404,
    'Choose an active subject.',
  )
  if (commitmentId)
    ensure(
      await ctx.db
        .prepare('SELECT id FROM commitments WHERE owner=? AND id=? AND subject_id=?')
        .bind(owner, commitmentId, subjectId)
        .first(),
      404,
      'Choose a task in this subject.',
    )
  if (workId) {
    const row = await ctx.db
      .prepare('SELECT minutes,time_kind FROM work WHERE owner=? AND id=? AND subject_id=?')
      .bind(owner, workId, subjectId)
      .first<{ minutes: number; time_kind: string }>()
    ensure(row, 404, 'Choose your own work in this subject.')
    ensure(
      !row.minutes || row.time_kind === 'estimated',
      409,
      'This activity already has study time. Log a different period separately.',
    )
  }
  if (assessmentId || blockId) {
    const academic = await academicState(ctx)
    const item = academic?.assessments.find((a) => a.id === assessmentId && a.subjectId === subjectId)
    ensure(item, 404, 'Choose an assessment in this subject.')
    ensure(
      !commitmentId || item.commitmentId === commitmentId,
      400,
      'The task and assessment are not linked.',
    )
    ensure(
      !blockId ||
        academic?.blocks.some(
          (b) => b.id === blockId && b.assessmentId === assessmentId && b.subjectId === subjectId,
        ),
      404,
      'Check the current study block.',
    )
  }
  return { subjectId, assessmentId, blockId, commitmentId, workId }
}

function spans(timer: RunningTimer, now: number): Span[] {
  const segments = timer.segments.slice()
  if (timer.activeSince !== undefined && now > timer.activeSince) segments.push([timer.activeSince, now])
  return segments
}

async function checkAgainstSavedTime(ctx: Context, state: EffortState, entry: EffortEntry) {
  const { segments } = entry
  const conflict = state.entries.some(
    (e) => !e.imported && e.id !== entry.id && overlap(e.segments, segments),
  )
  ensure(!conflict, 409, 'This overlaps a saved study period. Correct that entry or choose a different time.')
  if (state.running && state.running.id !== entry.id) {
    ensure(
      !overlap(spans(state.running, ctx.now), segments),
      409,
      'This overlaps your open study timer. Finish or correct it first.',
    )
  }
  const paper = await ctx.db
    .prepare(
      `SELECT 1 FROM papers p, json_each(?) s WHERE p.owner=? AND deadline IS NOT NULL
    AND p.started<json_extract(s.value,'$[1]') AND coalesce(p.sealed,p.deadline)>json_extract(s.value,'$[0]') LIMIT 1`,
    )
    .bind(JSON.stringify(segments), ctx.user.id)
    .first()
  ensure(!paper, 409, 'This time is already covered by a timed paper.')
  {
    const hit = await ctx.db
      .prepare(
        `SELECT 1 FROM work w,json_each(?) s WHERE w.owner=? AND w.time_kind='reported'
      AND w.minutes>0 AND w.status<>'open' AND w.updated_at>json_extract(s.value,'$[0]')
      AND w.updated_at-w.minutes*60000<json_extract(s.value,'$[1]') LIMIT 1`,
      )
      .bind(JSON.stringify(segments), ctx.user.id)
      .first()
    ensure(
      !hit,
      409,
      'Another activity already reports time in this period. Choose a different end time or a shorter block.',
    )
  }
}
// Use the same half-open interval check during validation and in the receipt
// transaction. The receipt excludes only the activity just written.
export const reportedWorkOverlap = `SELECT 1 FROM work w
  WHERE w.owner=? AND w.id IS NOT ? AND w.time_kind='reported' AND w.minutes>0
    AND w.status<>'open' AND w.updated_at>? AND w.updated_at-w.minutes*60000<? LIMIT 1`

// A learner can log an answer through any host after the clock was stopped
// elsewhere. Compare whole half-open periods so adjacent minutes stay valid.
export async function activityTimeVersion(ctx: Context, minutes: number) {
  const { db, user, now } = ctx
  const state = await readEffort(ctx)
  const interval: Span[] = [[now - minutes * 60000, now]]
  const inUse =
    state.entries.some((e) => !e.imported && overlap(e.segments, interval)) ||
    (state.running && overlap(spans(state.running, now), interval))
  ensure(
    !inUse,
    409,
    'A timer or time log already covers part of this period. Save the work with zero minutes or correct the time first.',
  )
  ensure(
    !(await db.prepare(reportedWorkOverlap).bind(user.id, null, interval[0][0], now).first()),
    409,
    'Another activity already reports part of this time. Save the work with zero extra minutes or report only the new time.',
  )
  ensure(
    !(await db
      .prepare(
        `SELECT 1 FROM papers WHERE owner=? AND deadline IS NOT NULL AND started<? AND coalesce(sealed,deadline)>? LIMIT 1`,
      )
      .bind(user.id, now, interval[0][0])
      .first()),
    409,
    'This includes timed paper minutes. Save the work with zero minutes or report a separate period.',
  )
  return state.version
}
const stale = 'Your study timer changed. Refresh before changing it again.'
export async function saveEffort(ctx: Context, raw: unknown, via: 'assistant' | 'dashboard') {
  const p = inputSchema.parse(raw)
  return commitChange(ctx, 'save_effort', via, p, stale, async () => {
    const state = await readEffort(ctx)
    ensure(state.version === p.version, 409, stale)
    const { db, now } = ctx,
      owner = ctx.user.id
    const version = state.version + 1
    let timer = state.running,
      entry: EffortEntry | undefined
    let changeId: string
    const prior = state.entries.find((e) => e.id === p.entryId)
    if (p.action === 'start' || p.action === 'report') {
      ensure(!p.entryId, 400, 'Use a new period for this action.')
    } else if (p.action === 'correct' || p.action === 'remove') {
      ensure(prior, 404, 'No matching study period.')
      ensure(
        !prior.imported || p.action === 'remove',
        409,
        'Imported time is historical. Report a new period instead.',
      )
    } else {
      ensure(timer && timer.id === p.entryId, 409, stale)
    }
    if (p.action !== 'report' && p.action !== 'correct')
      ensure(
        p.minutes === undefined && p.endedAt === undefined,
        400,
        'Minutes apply only to a report or correction.',
      )
    if (p.action === 'report' || p.action === 'correct') {
      const origin = prior ?? (await link(ctx, p))
      const { subjectId, assessmentId, blockId, workId, commitmentId } = origin
      const end = p.endedAt ?? prior?.endedAt ?? now
      ensure(
        p.minutes && end <= now && end >= p.minutes * 60000,
        400,
        'Use actual minutes and an end time in the past.',
      )
      const start = end - p.minutes * 60000
      changeId = prior?.id ?? id()
      entry = {
        subjectId,
        assessmentId,
        blockId,
        workId,
        commitmentId,
        id: changeId,
        version: (prior?.version ?? 0) + 1,
        savedAt: now,
        startedAt: start,
        endedAt: end,
        minutes: p.minutes,
        timeKind: 'reported',
        segments: [[start, end]],
      }
    } else if (p.action === 'start') {
      ensure(!timer, 409, 'Finish or discard your current timer first.')
      ensure(
        !(await db
          .prepare('SELECT id FROM papers WHERE owner=? AND sealed IS NULL AND deadline>?')
          .bind(owner, now)
          .first()),
        409,
        'Your paper already has a timer.',
      )
      changeId = id()
      timer = { ...(await link(ctx, p)), id: changeId, segments: [], activeSince: now }
    } else if (p.action === 'remove') {
      changeId = prior!.id
    } else {
      ensure(timer && timer.id === p.entryId, 409, stale)
      changeId = timer.id
      if (p.action === 'discard') timer = undefined
      else if (p.action === 'resume') {
        ensure(
          !(await db
            .prepare('SELECT id FROM papers WHERE owner=? AND sealed IS NULL AND deadline>?')
            .bind(owner, now)
            .first()),
          409,
          'Your paper already has a timer.',
        )
        ensure(timer.activeSince === undefined, 409, 'This timer is already running.')
        ensure(timer.segments.length < 64, 400, 'Finish this period before starting another.')
        timer = { ...timer, activeSince: now }
      } else {
        const segments = spans(timer, now)
        if (p.action === 'pause') {
          ensure(timer.activeSince !== undefined, 409, 'This timer is already paused.')
          timer = { ...timer, segments, activeSince: undefined }
        } else {
          const actual = Math.floor(duration(segments) / 60000)
          ensure(actual >= 1, 400, 'Continue until you have studied for a full minute, or discard the timer.')
          ensure(
            actual <= 720,
            400,
            'This timer has run for over 12 hours. Discard it and report the actual time.',
          )
          const { activeSince: _, ...base } = timer
          entry = {
            ...base,
            segments,
            version: 1,
            timeKind: 'timed',
            minutes: actual,
            startedAt: segments[0][0],
            endedAt: segments.at(-1)![1],
            savedAt: now,
          }
          timer = undefined
        }
      }
    }
    const revision = entry
      ? ((await db
          .prepare('SELECT revision FROM study_updates WHERE owner=?')
          .bind(owner)
          .first<number>('revision')) ?? 0)
      : null
    if (entry) await checkAgainstSavedTime(ctx, state, entry)
    const body = timer ? JSON.stringify(timer) : null
    const gate = `(?=0 OR NOT EXISTS(SELECT 1 FROM papers WHERE owner=? AND sealed IS NULL AND deadline>?))
      AND (? IS NULL OR COALESCE((SELECT revision FROM study_updates WHERE owner=?),0)=?)`
    const args = [
      Number(p.action === 'resume' || p.action === 'start'),
      owner,
      now,
      revision,
      owner,
      revision,
    ]
    const batch = [
      state.version === 0
        ? db
            .prepare(
              'INSERT INTO effort_state(owner,version,timer) SELECT ?,1,? WHERE ' +
                gate +
                ' ON CONFLICT(owner) DO NOTHING',
            )
            .bind(owner, body, ...args)
        : db
            .prepare('UPDATE effort_state SET version=?,timer=? WHERE owner=? AND version=? AND ' + gate)
            .bind(version, body, owner, state.version, ...args),
    ]
    if (entry) {
      if (prior)
        batch.push(
          db
            .prepare(
              'UPDATE effort_entries SET version=?,ended_at=?,entry=? WHERE owner=? AND id=? AND version=? AND changes()=1',
            )
            .bind(entry.version, entry.endedAt, JSON.stringify(entry), owner, entry.id, prior.version),
        )
      else
        batch.push(
          db
            .prepare(
              'INSERT INTO effort_entries(owner,id,subject_id,version,ended_at,entry) SELECT ?,?,?,?,?,? WHERE changes()=1',
            )
            .bind(owner, entry.id, entry.subjectId, 1, entry.endedAt, JSON.stringify(entry)),
        )
    } else if (p.action === 'remove') {
      batch.push(
        db
          .prepare('DELETE FROM effort_entries WHERE owner=? AND id=? AND version=? AND changes()=1')
          .bind(owner, changeId, prior!.version),
      )
    }
    return {
      batch,
      receipt: { id: changeId, action: p.action, version, savedAt: now, minutes: entry?.minutes },
    }
  })
}

export function registerEffortTools(tool: RegisterTool, ctx: Context) {
  tool(
    'get_effort',
    'Read your current study timer, recent logged periods and forecast for similar finished assignments. Time is separate from work remaining and grades.',
    z.strictObject({ subjectId: subjectId.optional() }),
    true,
    async ({ subjectId }) => {
      const [effort, academic] = await Promise.all([readEffort(ctx), academicState(ctx)])
      const entries = effort.entries.filter((e) => !subjectId || e.subjectId === subjectId)
      const { running } = effort
      return {
        version: effort.version,
        running: !subjectId || running?.subjectId === subjectId ? running : null,
        entries: entries.slice(0, 30),
        more: entries.length > 30,
        forecasts: effortForecast({ effort, academic }, subjectId).slice(0, 30),
      }
    },
  )
  tool(
    'save_effort',
    'Only with explicit permission. Read get_effort for version. Start with subjectId, or report actual minutes ending now or at endedAt (epoch milliseconds). Pause, resume, finish, discard or correct using entryId. Corrections are reported. Never infer time from chat or subtract it from remaining work.',
    inputSchema,
    false,
    (p) => {
      ensure(p.action !== 'remove', 403, 'Use Progress to delete an entry.')
      return saveEffort(ctx, p, 'assistant')
    },
  )
}
export async function effortRoute(ctx: Context, req: Request) {
  return json(
    req.method === 'GET' ? await readEffort(ctx) : await saveEffort(ctx, await req.json(), 'dashboard'),
  )
}

export const effortBackup = z
  .array(
    z.strictObject({
      ...refs,
      id: ref,
      minutes,
      timeKind: z.enum(['reported', 'timed']),
      startedAt: time,
      endedAt: time,
    }),
  )
  .max(500)
export async function exportEffort(
  ctx: Context,
  refs: Map<string, string>,
  tasks: Map<string, string>,
  notes: Map<string, string>,
) {
  const { entries } = await readEffort(ctx)
  return entries.length
    ? entries.map(
        ({
          id,
          subjectId,
          commitmentId,
          assessmentId,
          blockId,
          workId,
          minutes,
          timeKind,
          startedAt,
          endedAt,
        }) => ({
          id,
          subjectId: refs.get(subjectId) ?? subjectId,
          commitmentId: commitmentId ? (tasks.get(commitmentId) ?? commitmentId) : undefined,
          workId: workId ? (notes.get(workId) ?? workId) : undefined,
          assessmentId,
          blockId,
          minutes,
          timeKind,
          startedAt,
          endedAt,
        }),
      )
    : undefined
}
export async function restoreEffort(
  ctx: Context,
  source: z.infer<typeof effortBackup> | undefined,
  subjects: Map<string, string>,
  tasks: Map<string, string>,
  notes: Map<string, { subjectId: string; id: string }>,
  academic: { assessmentRefs: Map<string, string>; blockRefs: Map<string, string> },
) {
  if (!source?.length) return { count: 0, batch: [] }
  const state = await readEffort(ctx)
  const existing = new Set(state.entries.map((e) => e.id))
  const rows: EffortEntry[] = []
  for (const e of source) {
    if (existing.has(e.id)) continue
    existing.add(e.id)
    const subjectId = subjects.get(e.subjectId)
    ensure(subjectId && e.endedAt >= e.startedAt, 400, 'Check the study period and subject in the backup.')
    const w = e.workId ? notes.get(e.workId) : undefined
    rows.push({
      ...e,
      subjectId,
      workId: w?.subjectId === subjectId ? w.id : undefined,
      commitmentId: e.commitmentId ? tasks.get(e.commitmentId) : undefined,
      assessmentId: e.assessmentId ? academic.assessmentRefs.get(e.assessmentId) : undefined,
      blockId: e.blockId ? academic.blockRefs.get(e.blockId) : undefined,
      version: 1,
      segments: [],
      imported: true,
      savedAt: ctx.now,
    })
  }
  const batch: D1PreparedStatement[] = []
  if (rows.length) {
    batch.push(
      ctx.db
        .prepare(
          'INSERT INTO effort_state(owner,version) VALUES(?,1) ON CONFLICT(owner) DO UPDATE SET version=version+1',
        )
        .bind(ctx.user.id),
    )
    for (let i = 0; i < rows.length; i += 50)
      batch.push(
        ctx.db
          .prepare(
            `INSERT INTO effort_entries(owner,id,subject_id,version,ended_at,entry)
    SELECT ?,json_extract(value,'$.id'),json_extract(value,'$.subjectId'),1,json_extract(value,'$.endedAt'),value FROM json_each(?)`,
          )
          .bind(ctx.user.id, JSON.stringify(rows.slice(i, i + 50))),
      )
  }
  return { count: rows.length, batch }
}
