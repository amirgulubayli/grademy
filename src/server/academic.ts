import type { z } from 'zod'
import {
  addDays,
  agenda,
  assessmentBrief,
  calendarDays,
  localDate,
  ruleBrief,
  type AcademicState,
  type Assessment,
} from '../domain/academic'
import { allocateAcademic, reserveExistingTime, usableReservation } from '../domain/academic-allocator'
import type { Subject } from '../domain/types'
import { ensure, json, type Context } from './http'
import { commitChange } from './changes'
import { digest } from './identity'
import type { RegisterTool } from './tool'
import {
  academicReadSchema,
  applyAcademicSchema,
  previewAcademicSchema,
  type AcademicProposal,
  type AcademicRead,
} from './academic-contracts'
import { academicContext, applyTaskChanges, checkSize, linkedStatus, viewAcademic } from './academic-records'
import {
  editAssessment,
  editBlock,
  editRules,
  proposalIds,
  removeTarget,
  type PreviewNotes,
  type TaskEdit,
} from './academic-changes'
export { readAcademic, reminderAgenda } from './academic-records'
export { academicBackupSchema } from './academic-contracts'
export { exportAcademic, restoreAcademic } from './academic-backup'

const stale = 'The study record or available time changed. Read the timetable and preview the change again.'
const blocked = 'Finish the running paper before planning.'
export function legacyDates(subjects: Subject[], state?: AcademicState) {
  return subjects
    .filter(
      (s) =>
        s.deadline &&
        !s.archived &&
        !state?.assessments.some((a) => a.subjectId === s.id && a.dueDate === s.deadline),
    )
    .map((s) => ({
      subjectId: s.id,
      title: s.name,
      date: s.deadline,
      question: 'What does this date cover, and how much time would you like to set aside?',
    }))
}

export async function readTimetable(ctx: Context, input: AcademicRead = {}) {
  const data = await academicContext(ctx)
  if (data.activePaper) return { instruction: blocked }
  const state = viewAcademic(ctx, data)
  const { assessmentId } = input
  const subjectId =
    input.subjectId ??
    (assessmentId ? state.assessments.find((a) => a.id === assessmentId)?.subjectId : undefined)
  const timezone = ctx.user.timezone
  const from = input.from ?? localDate(ctx.now, timezone)
  const days = input.days ?? 7
  const until = addDays(from, days)
  const inScope = (t: { subjectId?: string }) => !subjectId || t.subjectId === subjectId
  const courses = data.subjects.filter((s) => !s.archived && (!subjectId || s.id === subjectId))
  ensure(!subjectId || courses.length, 404, 'Choose an active course.')
  const assessments = state.assessments.filter((t) => inScope(t) && (!assessmentId || t.id === assessmentId))
  ensure(!assessmentId || assessments.length, 404, 'Assessment not found.')
  const warnings: string[] = []
  const events = agenda(state, from, days, timezone, warnings).filter((e) => inScope(e))
  const capacity = calendarDays(state, from, days, timezone, ctx.now, data.schedule)
  // Keep a protected time unavailable across subjects. In a scoped read only
  // disclose the resulting free times, never another course or task name.
  const active = new Set(data.subjects.filter((s) => !s.archived).map((s) => s.id))
  reserveExistingTime(
    capacity,
    state,
    data.commitments.filter((t) => active.has(t.subjectId)),
    data.schedule.pins,
    ctx.now,
    timezone,
  )
  for (const day of capacity) {
    // A day total alone never creates a synthetic appointment.
    if (!day.timed || !day.minutes) day.windows = []
  }
  const blocks = state.blocks.filter(
    (b) =>
      inScope(b) && (!assessmentId || b.assessmentId === assessmentId) && b.date >= from && b.date < until,
  )
  return {
    asOf: ctx.now,
    version: state.version,
    from,
    days,
    timezone,
    warnings,
    courses: courses.map((s) => ({ id: s.id, name: s.name })),
    legacy: legacyDates(courses, state),
    assessments: assessments.map(assessmentBrief),
    events,
    capacity,
    blocks,
    conflicts: state.conflicts.filter(
      (t) => inScope(t) && (!assessmentId || t.assessmentId === assessmentId),
    ),
    ...(input.rules ? { rules: state.rules.filter((r) => inScope(r)).map(ruleBrief) } : {}),
    instruction:
      'Use the local times and confirmed minutes. Windows show possible clock times, capped by remaining daily minutes. Blank days are unknown. Ask for scope and effort before scheduling a legacy date. Snapshots need manual refresh. Reads never reserve time.',
  }
}

async function proposal(ctx: Context, p: AcademicProposal, via: 'assistant' | 'dashboard') {
  const data = await academicContext(ctx)
  ensure(!data.activePaper, 409, blocked)
  const state = data.state
  ensure(state.version === p.version, 409, stale)
  const active = new Set(data.subjects.filter((s) => !s.archived).map((s) => s.id))
  const change = p.change,
    makeId = await proposalIds(ctx, p)
  const notes: PreviewNotes = { issues: [], warnings: [], changes: [], links: [] }
  const archived = state.blocks.filter((b) => !active.has(b.subjectId))
  const replace = new Set<string>()
  state.assessments = state.assessments.map((a) => applyTaskChanges(a, data.subjects, data.commitments))
  await editRules(ctx, data, change, notes, makeId, via)
  const actions = [change.block, change.assessment, change.removeAssessmentId].filter(Boolean)
  ensure(actions.length <= 1, 400, 'Change one task at a time.')
  let assessment: Assessment | undefined, taskEdit: TaskEdit | undefined
  let edit = change.assessment
  if (change.removeAssessmentId) removeTarget(state, change.removeAssessmentId, notes)
  if (change.block) {
    const a = editBlock(data, change.block, notes)
    if (change.block.remaining !== undefined)
      edit = {
        id: a.id,
        remaining: change.block.remaining,
        status: change.block.remaining ? 'open' : a.type === 'exam' ? 'done' : 'ready',
      }
  }
  if (edit) {
    const result = editAssessment(ctx, data, edit, notes, makeId)
    assessment = result.entry
    taskEdit = result.taskEdit
    replace.add(assessment.id)
  }
  if (change.rebalance)
    notes.changes.push('Rebuild future reservations around fixed classes, breaks and pinned tasks.')
  if (!notes.changes.length) notes.issues.push('Nothing new to save. Check the current timetable.')
  const planningState: AcademicState = {
    ...state,
    assessments: state.assessments
      .filter((a) => active.has(a.subjectId))
      .map((a) =>
        linkedStatus(
          a,
          data.classes.find((c) => c.id === a.assignmentId),
        ),
      ),
    rules: state.rules.filter((r) => !r.subjectId || active.has(r.subjectId)),
    blocks: state.blocks
      .filter((b) => active.has(b.subjectId))
      .map((b) => (b.startAt !== undefined ? { ...b, date: localDate(b.startAt, ctx.user.timezone) } : b)),
  }
  const result = allocateAcademic({
    state: planningState,
    now: ctx.now,
    timezone: ctx.user.timezone,
    schedule: data.schedule,
    commitments: data.commitments.filter((c) => active.has(c.subjectId)),
    rebalance: change.rebalance,
    replace,
  })
  notes.issues.push(...result.issues)
  notes.warnings.push(...result.warnings)
  const generated = result.blocks.filter((b) => !b.id)
  for (const b of generated) {
    b.id = makeId()
    if (state.assessments.find((a) => a.id === b.assessmentId)?.restored) b.restored = true
  }
  state.blocks = [...archived, ...result.blocks]
  state.conflicts = result.conflicts
  state.version++
  checkSize(state)
  const today = localDate(ctx.now, ctx.user.timezone)
  const previewId = await digest(
    JSON.stringify([
      ctx.user.id,
      ctx.user.version,
      ctx.user.timezone,
      via,
      today,
      p.version,
      change,
      data.revision,
      state.rules.map(({ updatedAt, ...rest }) => rest),
      state.assessments,
      state.blocks,
      state.conflicts,
      taskEdit,
      planningState.assessments.map((a) => a.submission),
      notes,
    ]),
  )
  const preview = {
    previewId,
    version: p.version,
    canApply: !notes.issues.length,
    timezone: ctx.user.timezone,
    ...notes,
    assessment,
    rules: planningState.rules,
    agenda: agenda(planningState, today, 7, ctx.user.timezone),
    assessments: planningState.assessments,
    blocks: result.blocks.filter((b) => b.status === 'planned'),
    added: generated,
    removed: result.removed,
    conflicts: result.conflicts,
    plannedMinutes: result.blocks
      .filter((b) => b.status === 'planned')
      .reduce((n, b) => n + usableReservation(b, ctx.now), 0),
    instruction: notes.issues.length
      ? 'Resolve the open questions and preview again.'
      : 'Show new and removed reservations, any time shortfall and the deadline. Apply only after the learner agrees. A reservation records no study time.',
  }
  return { state, preview, taskEdit, revision: data.revision }
}

export async function previewAcademic(
  ctx: Context,
  p: AcademicProposal,
  via: 'assistant' | 'dashboard' = 'assistant',
) {
  return (await proposal(ctx, p, via)).preview
}

function taskStatement(ctx: Context, edit: TaskEdit) {
  const t = edit.task
  return edit.priorVersion
    ? ctx.db
        .prepare(
          'UPDATE commitments SET title=?,date=?,minutes=?,done=?,topic=?,version=version+1 WHERE owner=? AND subject_id=? AND id=? AND version=?',
        )
        .bind(
          t.title,
          t.date,
          t.minutes,
          +t.done,
          t.topic ?? '',
          ctx.user.id,
          t.subjectId,
          t.id,
          edit.priorVersion,
        )
    : ctx.db
        .prepare(
          'INSERT INTO commitments (id,owner,subject_id,title,date,minutes,done,topic) VALUES(?,?,?,?,?,?,?,?)',
        )
        .bind(t.id, ctx.user.id, t.subjectId, t.title, t.date, t.minutes, +t.done, t.topic ?? '')
}

export async function applyAcademic(
  ctx: Context,
  input: z.infer<typeof applyAcademicSchema>,
  via: 'assistant' | 'dashboard' = 'assistant',
) {
  return commitChange(ctx, 'apply_academic_plan', via, input, stale, async () => {
    const { state, preview, taskEdit, revision } = await proposal(
      ctx,
      { version: input.version, change: input.change },
      via,
    )
    ensure(input.confirm && preview.previewId === input.previewId, 409, stale)
    ensure(preview.canApply, 409, preview.issues[0] ?? 'Resolve the open questions first.')
    const owner = ctx.user.id
    const batch = taskEdit ? [taskStatement(ctx, taskEdit)] : []
    const assign = preview.assessment?.assignmentId
    // The optional task update and the approved timetable commit atomically.
    // A raced task, membership or profile makes the receipt fail and rolls back.
    batch.push(
      ctx.db
        .prepare(
          `INSERT INTO academic_plans(owner,state,version,updated_at)
      SELECT ?,?,?,? WHERE COALESCE((SELECT revision FROM study_updates WHERE owner=?),0)=?
      AND COALESCE((SELECT version FROM academic_plans WHERE owner=?),0)=?
      AND EXISTS(SELECT 1 FROM users WHERE id=? AND version=?)
      AND NOT EXISTS(SELECT 1 FROM papers WHERE owner=? AND started IS NOT NULL AND sealed IS NULL AND deadline>?)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM assignments a JOIN classrooms c ON c.id=a.room AND c.archived=0
        JOIN shares s ON s.room=a.room AND s.owner=c.owner AND s.scope='class'
        WHERE a.id=? AND s.guest=? AND s.approved AND s.expires>?))
      AND (?=0 OR changes()=1)
      ON CONFLICT(owner) DO UPDATE SET state=excluded.state, version=excluded.version, updated_at=excluded.updated_at`,
        )
        .bind(
          owner,
          JSON.stringify(state),
          state.version,
          ctx.now,
          owner,
          revision,
          owner,
          input.version,
          owner,
          ctx.user.version,
          owner,
          ctx.now,
          assign ?? null,
          assign ?? null,
          owner,
          ctx.now,
          Number(!!taskEdit),
        ),
    )
    return {
      batch,
      receipt: {
        version: state.version,
        savedAt: ctx.now,
        ...(preview.assessment ? { assessmentId: preview.assessment.id } : {}),
        ...(preview.assessment?.commitmentId ? { commitmentId: preview.assessment.commitmentId } : {}),
        plannedMinutes: preview.plannedMinutes,
        added: preview.added.length,
        removed: preview.removed.length,
        conflicts: preview.conflicts.length,
      },
    }
  })
}

export function registerAcademicTools(tool: RegisterTool, ctx: Context) {
  tool(
    'get_timetable',
    'Read upcoming classes, protected time, usable study windows, scoped assessments, planned sessions and shortfalls. Use local from and days for a date range. Ask for rules to edit one occurrence. A screenshot or file is a snapshot.',
    academicReadSchema,
    true,
    (p) => readTimetable(ctx, p),
  )
  tool(
    'preview_academic_plan',
    'Read get_timetable first. Preview confirmed time windows, course assessments, homework links, remaining work or replanning. Ask about unclear times. Present the changes and any shortfall for approval. Never infer effort or submission from a booking.',
    previewAcademicSchema,
    true,
    async (p) => {
      const outcome = await previewAcademic(ctx, p)
      return {
        ...outcome,
        assessment: outcome.assessment ? assessmentBrief(outcome.assessment) : undefined,
        assessments: outcome.assessments.map(assessmentBrief),
        rules: outcome.rules.map(ruleBrief),
      }
    },
  )
  tool(
    'apply_academic_plan',
    'Apply the exact previewed change after explicit approval. Re-preview any edits. Repeat a network retry with its original operationId.',
    applyAcademicSchema,
    false,
    (p) => applyAcademic(ctx, p),
  )
}

export async function academicRoute(ctx: Context, request: Request) {
  const { pathname, searchParams } = new URL(request.url)
  if (pathname === '/api/academic') {
    const data = academicReadSchema.parse(
      request.method === 'GET'
        ? {
            ...Object.fromEntries(searchParams),
            ...(searchParams.has('days') ? { days: Number(searchParams.get('days')) } : {}),
            ...(searchParams.has('rules') ? { rules: searchParams.get('rules') === 'true' } : {}),
          }
        : await request.json(),
    )
    return json(await readTimetable(ctx, data))
  }
  ensure(request.method === 'POST', 405, 'Use POST to change the plan.')
  if (pathname === '/api/academic/preview')
    return json(await previewAcademic(ctx, previewAcademicSchema.parse(await request.json()), 'dashboard'))
  ensure(pathname === '/api/academic/apply', 404, 'Unknown planning route.')
  return json(await applyAcademic(ctx, applyAcademicSchema.parse(await request.json()), 'dashboard'))
}
