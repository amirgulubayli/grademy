import { canonicalTopic } from '../domain/course'
import { topicKey } from '../domain/evidence'
import {
  addDays,
  agenda,
  dateDiff,
  emptyAcademic,
  localDate,
  type AcademicState,
  type Assessment,
} from '../domain/academic'
import { calendarDays, dayStart } from '../domain/academic-time'
import { reserveExistingTime } from '../domain/academic-allocator'
import type { Commitment, Subject } from '../domain/types'
import { emptySchedule, type Schedule } from '../domain/week'
import { ensure, type Context } from './http'

export type ClassTask = {
  id: string
  due: string
  topic: string
  sent: number | null
  returned: number | null
}
export type AcademicContext = {
  state: AcademicState
  subjects: Subject[]
  commitments: Commitment[]
  schedule: Schedule
  classes: ClassTask[]
  revision: number
  activePaper: boolean
}

// No teacher name, response, rubric or other learner's submission is read.
// Check membership again on every read so an expired class link confers no status.
const classQuery = `SELECT a.id,a.due,a.topic,
 COALESCE(s.revision,0) AS sent,
 CASE WHEN json_extract(s.assessment,'$.decision')='revise' THEN 1 ELSE 0 END AS returned
 FROM assignments a JOIN shares m ON m.room=a.room AND m.scope='class'
 JOIN classrooms c ON c.id=m.room AND c.owner=m.owner
 LEFT JOIN submissions s ON s.id=(
  SELECT id FROM submissions WHERE assignment=a.id AND membership=m.id ORDER BY revision DESC LIMIT 1
 )
 WHERE m.guest=? AND m.approved AND m.expires>? AND c.archived=0`

export async function rawAcademic(ctx: Context): Promise<AcademicState> {
  const row = await ctx.db
    .prepare('SELECT state,version FROM academic_plans WHERE owner=?')
    .bind(ctx.user.id)
    .first<{ state: string; version: number }>()
  return row ? { ...JSON.parse(row.state), version: row.version } : emptyAcademic()
}

export async function academicContext(ctx: Context, state?: AcademicState): Promise<AcademicContext> {
  const { db, user, now } = ctx
  // Read the cursor first. All dependent writes must still match it.
  const revision =
    (await db
      .prepare('SELECT revision FROM study_updates WHERE owner=?')
      .bind(user.id)
      .first<number>('revision')) ?? 0
  state ??= await rawAcademic(ctx)
  const [courses, tasks, schedule, classes, paper] = await db.batch([
    db
      .prepare(
        'SELECT id,name,goal,source,colour,topics,outline,materials,archived,deadline,created_at AS createdAt,updated_at AS updatedAt,version FROM subjects WHERE owner=? ORDER BY id',
      )
      .bind(user.id),
    db
      .prepare(
        'SELECT id,subject_id AS subjectId,title,date,minutes,done,topic,version FROM commitments WHERE owner=? ORDER BY date,id',
      )
      .bind(user.id),
    db.prepare('SELECT version,settings FROM study_schedule WHERE owner=?').bind(user.id),
    db.prepare(classQuery).bind(user.id, now),
    db
      .prepare(
        'SELECT id FROM papers WHERE owner=? AND started IS NOT NULL AND sealed IS NULL AND deadline>? LIMIT 1',
      )
      .bind(user.id, now),
  ])
  const stored = schedule.results[0] as { version: number; settings: string } | undefined
  return {
    state,
    revision,
    activePaper: paper.results.length > 0,
    subjects: (courses.results as Record<string, unknown>[]).map((row) => {
      const outline = JSON.parse(String(row.outline)) as Subject['outline']
      return {
        ...row,
        archived: !!row.archived,
        outline,
        materials: JSON.parse(String(row.materials)),
        topics: outline?.length
          ? outline.filter((o) => !o.retired).map((o) => o.label)
          : JSON.parse(String(row.topics)),
      } as Subject
    }),
    commitments: (tasks.results as Commitment[]).map((c) => ({ ...c, done: !!c.done })),
    schedule: stored
      ? { ...emptySchedule(), ...JSON.parse(stored.settings), version: stored.version }
      : emptySchedule(),
    classes: classes.results as unknown as ClassTask[],
  }
}

export function linkedStatus(a: Assessment, shared: ClassTask | undefined): Assessment {
  if (!a.assignmentId) return a
  if (!shared) {
    const { assignmentId, ...own } = a
    return { ...own, submission: a.status === 'ready' ? 'awaiting' : 'none' }
  }
  if (shared.returned) return { ...a, status: 'open', submission: 'returned' }
  if (shared.sent) return { ...a, status: 'done', submission: 'submitted' }
  return { ...a, submission: a.status === 'ready' ? 'awaiting' : 'none' }
}

export function applyTaskChanges(a: Assessment, courses: Subject[], tasks: Commitment[]) {
  const subject = courses.find((s) => s.id === a.subjectId)
  const task = a.commitmentId && tasks.find((t) => t.id === a.commitmentId && t.subjectId === a.subjectId)
  if (task && task.version !== a.taskVersion) {
    const moved = task.date !== a.dueDate
    a = {
      ...a,
      title: task.title,
      remaining: task.done ? 0 : task.minutes,
      status: task.done ? 'ready' : 'open',
      taskVersion: task.version,
      submission: task.done ? 'awaiting' : 'none',
      ...(moved ? { dueDate: task.date, dueTime: undefined, dueAt: dayStart(task.date, a.timezone) } : {}),
    }
  }
  if (!subject) return a
  const topics = a.topics.map((t) => canonicalTopic(subject, t))
  const weights = a.weights.map((w) => ({ ...w, topic: canonicalTopic(subject, w.topic) }))
  const source = a.sourceId ? subject.materials?.find((s) => s.id === a.sourceId) : undefined
  const stale =
    !!a.sourceId &&
    (!source ||
      source.revision !== a.sourceRevision ||
      subject.materials?.some((s) => s.replaces === a.sourceId))
  return {
    ...a,
    topics,
    weights,
    scopeChanged:
      !!stale || topics.some((t) => !subject.topics.some((n) => topicKey(t) === topicKey(n))) || undefined,
  }
}

export function viewAcademic(ctx: Context, data: AcademicContext): AcademicState {
  const { state, subjects, commitments, classes, schedule } = data
  const active = new Set(subjects.filter((s) => !s.archived).map((s) => s.id))
  const today = localDate(ctx.now, ctx.user.timezone)
  const assessments = state.assessments
    .filter((a) => active.has(a.subjectId))
    .map((a) =>
      linkedStatus(
        applyTaskChanges(a, subjects, commitments),
        classes.find((t) => t.id === a.assignmentId),
      ),
    )
  const targets = new Map(assessments.map((a) => [a.id, a]))
  const blocks = state.blocks
    .filter((b) => {
      const a = targets.get(b.assessmentId)
      return a && (b.status !== 'planned' || a.status === 'open')
    })
    .map((b) => {
      if (b.status === 'planned' && (b.endAt !== undefined ? b.endAt <= ctx.now : b.date < today))
        return { ...b, status: 'missed' as const }
      if (b.startAt !== undefined) return { ...b, date: localDate(b.startAt, ctx.user.timezone) }
      return b
    })
  const rules = state.rules.filter((r) => !r.subjectId || active.has(r.subjectId))
  const days = schedule.pins.length
    ? calendarDays({ rules }, today, 7, ctx.user.timezone, ctx.now, schedule)
    : []
  const { reserved, missedMocks } = reserveExistingTime(
    days,
    { assessments, blocks },
    commitments.filter((t) => active.has(t.subjectId)),
    schedule.pins,
    ctx.now,
    ctx.user.timezone,
  )
  const conflicts = assessments.flatMap((a) => {
    if (a.status !== 'open') return []
    const missing = a.remaining - (reserved.get(a.id) ?? 0)
    if (missing <= 0) return []
    const continuous = missedMocks.get(a.id)
    if (continuous)
      return [
        {
          assessmentId: a.id,
          subjectId: a.subjectId,
          deadline: a.dueAt,
          missing,
          continuous,
          reason: 'The full ' + continuous + '-minute mock no longer fits in this session.',
          suggestion: 'Try a short untimed example or preview a new opening for the full paper.',
        },
      ]
    const previous = state.conflicts.find(
      (c) => c.assessmentId === a.id && c.deadline === a.dueAt && c.missing === missing,
    )
    return [
      previous ?? {
        assessmentId: a.id,
        subjectId: a.subjectId,
        missing,
        deadline: a.dueAt,
        reason: 'Some reserved time has passed or the work left has changed.',
        suggestion: 'Confirm the work left and preview a new plan.',
      },
    ]
  })
  return {
    version: state.version,
    assessments,
    blocks,
    conflicts,
    rules,
  }
}

export async function readAcademic(ctx: Context) {
  const state = await rawAcademic(ctx)
  return state.version ? viewAcademic(ctx, await academicContext(ctx, state)) : state
}

export async function reminderAgenda(
  ctx: Context,
  start: number,
  end: number,
  existingState?: AcademicState,
) {
  const state = existingState ?? (await readAcademic(ctx))
  const zone = ctx.user.timezone
  const first = localDate(start, zone)
  const days = Math.max(1, Math.min(366, dateDiff(first, localDate(end - 1, zone)) + 1))
  const protectedTimes = agenda(state, first, days, zone).filter(
    (e) => !e.restored && e.protectFrom < end && e.protectUntil > start,
  )
  const entries = protectedTimes.filter((e) => e.start < end && e.end > start)
  const holidays = new Set<string>()
  for (const e of entries.filter((e) => e.kind === 'holiday')) {
    for (let d = localDate(e.start, zone); d <= localDate(e.end - 1, zone); d = addDays(d, 1)) holidays.add(d)
  }
  const classes = entries.flatMap((e) =>
    e.kind === 'class' && e.subjectId
      ? [
          {
            id: e.id,
            subjectId: e.subjectId,
            start: e.start,
            end: e.end,
          },
        ]
      : [],
  )
  const open = new Map(
    state.assessments.filter((a) => a.status === 'open' && !a.restored).map((a) => [a.id, a]),
  )
  const blocks = state.blocks.flatMap((b) => {
    const target = open.get(b.assessmentId)
    if (
      !target ||
      b.restored ||
      b.status === 'done' ||
      b.startAt === undefined ||
      b.endAt === undefined ||
      (b.status === 'missed' && b.endAt > ctx.now) ||
      b.startAt >= end ||
      b.endAt <= start ||
      b.endAt > target.dueAt
    )
      return []
    return [
      {
        id: b.id,
        subjectId: b.subjectId,
        title: b.title,
        start: b.startAt,
        end: b.endAt,
        taskId: target.commitmentId,
      },
    ]
  })
  const busy = protectedTimes
    .filter((e) => e.kind === 'class' || e.kind === 'busy')
    .map((e) => ({ start: e.protectFrom, end: e.protectUntil }))
  return {
    classes,
    blocks,
    busy,
    holidays: [...holidays],
    conflicts: state.conflicts
      .filter((c) => open.has(c.assessmentId) && c.deadline > start)
      .map((c) => ({ id: c.assessmentId, subjectId: c.subjectId, missing: c.missing, deadline: c.deadline })),
  }
}

export function checkSize(state: AcademicState) {
  ensure(
    state.rules.length <= 200 &&
      state.assessments.length <= 200 &&
      state.blocks.length <= 1500 &&
      new TextEncoder().encode(JSON.stringify(state)).length <= 800_000,
    413,
    'This plan is too large. Shorten the timetable or remove older reservations.',
  )
}
