import { academicBackupSchema } from './academic-contracts'
import { checkSize, rawAcademic } from './academic-records'
import { ensure, type Context } from './http'
import { civilInstant, happensOn, type AcademicState, type TimetableRule } from '../domain/academic'
import { dayStart } from '../domain/academic-time'

export async function exportAcademic(ctx: Context, courses: Map<string, string>, tasks: Map<string, string>) {
  const data = await rawAcademic(ctx)
  if (!data.version) return
  const subject = (id: string) => courses.get(id) ?? id
  return {
    version: data.version,
    rules: data.rules.map((r) => ({ ...r, subjectId: r.subjectId ? subject(r.subjectId) : undefined })),
    assessments: data.assessments.map(({ assignmentId, ...a }) => ({
      ...a,
      subjectId: subject(a.subjectId),
      commitmentId: a.commitmentId ? (tasks.get(a.commitmentId) ?? a.commitmentId) : undefined,
      submission:
        a.submission === 'reported'
          ? ('reported' as const)
          : a.status === 'ready'
            ? ('awaiting' as const)
            : ('none' as const),
    })),
    blocks: data.blocks.map((b) => ({ ...b, subjectId: subject(b.subjectId) })),
    conflicts: data.conflicts.map((c) => ({ ...c, subjectId: subject(c.subjectId) })),
  }
}

export function validateRule(r: TimetableRule) {
  ensure(
    r.start < r.end && (r.kind !== 'holiday' || (r.start === '00:00' && r.end === '24:00')),
    400,
    'Choose a start and a later finish on the same day.',
  )
  ensure(!!r.subjectId === (r.kind === 'class'), 400, 'Choose a course only for a class.')
  ensure(!r.until || r.until >= r.date, 400, 'The end of term must follow the first occurrence.')
  ensure(
    r.repeat !== 'once' || !r.until || r.until === r.date,
    400,
    'Select a repeating window or remove the final date.',
  )
  ensure(
    civilInstant(r.date, r.start, r.timezone) !== undefined &&
      civilInstant(r.date, r.end, r.timezone) !== undefined,
    400,
    'Choose a real local time. Check the clocks on that date.',
  )
  ensure(
    new Set(r.exceptions.map((x) => x.date)).size === r.exceptions.length &&
      r.exceptions.every(
        (e) =>
          happensOn(r, e.date) &&
          (!e.moveTo ||
            (e.moveTo.start < e.moveTo.end &&
              civilInstant(e.moveTo.date, e.moveTo.start, r.timezone) !== undefined &&
              civilInstant(e.moveTo.date, e.moveTo.end, r.timezone) !== undefined)),
      ),
    400,
    'Check the changed occurrence and its times.',
  )
}

// Restore by stable owner-local identity. Do not reconnect a class, reactivate
// a notification or replace a newer plan merely because an import references it.
export async function restoreAcademic(
  ctx: Context,
  backup: AcademicState | undefined,
  courses: Map<string, string>,
  commitments: Map<string, string>,
  insertedTaskVersions: ReadonlyMap<string, number> = new Map(),
) {
  const assessmentRefs = new Map<string, string>(),
    blockRefs = new Map<string, string>()
  const result = {
    assessments: 0,
    rules: 0,
    blocks: 0,
    assessmentRefs,
    blockRefs,
    statement: undefined as D1PreparedStatement | undefined,
  }
  if (!backup) return result
  const input = academicBackupSchema.parse(backup)
  const original = await rawAcademic(ctx)
  const merged = structuredClone(original)
  const subject = (id: string) => {
    const ref = courses.get(id)
    ensure(ref, 400, 'A timetable or assessment is missing its course.')
    return ref
  }
  for (const rule of input.rules) {
    validateRule(rule)
    if (
      merged.rules.some(
        (r) =>
          r.id === rule.id ||
          (rule.calendarKey && r.calendarKey === rule.calendarKey && r.date === rule.date),
      )
    )
      continue
    merged.rules.push({
      ...rule,
      subjectId: rule.subjectId ? subject(rule.subjectId) : undefined,
      restored: true,
    })
    result.rules++
  }
  const newItems = new Set<string>()
  for (const row of input.assessments) {
    const { assignmentId, taskVersion, ...a } = row
    const subjectId = subject(a.subjectId)
    const previous = merged.assessments.find((b) => b.id === a.id)
    ensure(
      !previous || previous.subjectId === subjectId,
      400,
      'The same assessment links to different courses.',
    )
    assessmentRefs.set(a.id, a.id)
    if (previous) continue
    const commitmentId = a.commitmentId ? commitments.get(a.commitmentId) : undefined
    ensure(
      !commitmentId || !merged.assessments.some((b) => b.commitmentId === commitmentId),
      400,
      'One task is linked to several assessments.',
    )
    const dueAt = a.dueTime ? civilInstant(a.dueDate, a.dueTime, a.timezone) : dayStart(a.dueDate, a.timezone)
    ensure(dueAt !== undefined, 400, 'Check the assessment deadline in the backup.')
    // New tasks start at version 1 in this account. Rebase only when the
    // original assessment already reflected the task in the backup. Let a
    // changed source or an existing local task supply its newer values.
    const fresh =
      commitmentId &&
      a.commitmentId &&
      taskVersion !== undefined &&
      insertedTaskVersions.get(a.commitmentId) === taskVersion
    merged.assessments.push({
      ...a,
      subjectId,
      commitmentId,
      taskVersion: fresh ? 1 : undefined,
      dueAt,
      restored: true,
      submission: a.submission === 'reported' ? 'reported' : a.status === 'ready' ? 'awaiting' : 'none',
    })
    newItems.add(a.id)
    result.assessments++
  }
  for (const block of input.blocks) {
    const subjectId = subject(block.subjectId)
    const assessmentId = assessmentRefs.get(block.assessmentId)
    ensure(
      assessmentId && merged.assessments.some((a) => a.id === assessmentId && a.subjectId === subjectId),
      400,
      'A planned session has no matching assessment.',
    )
    const prior = merged.blocks.find((b) => b.id === block.id)
    ensure(!prior || prior.assessmentId === assessmentId, 400, 'A planned session links to two assessments.')
    if (prior) {
      blockRefs.set(block.id, block.id)
      continue
    }
    if (!newItems.has(assessmentId)) continue
    ensure(
      (block.startAt === undefined && block.endAt === undefined) ||
        (block.startAt !== undefined &&
          block.endAt !== undefined &&
          block.endAt - block.startAt === block.minutes * 60000),
      400,
      'Check the session times in the backup.',
    )
    merged.blocks.push({ ...block, subjectId, assessmentId, restored: true })
    blockRefs.set(block.id, block.id)
    result.blocks++
  }
  if (result.rules + result.assessments + result.blocks === 0) return result
  merged.version++
  checkSize(merged)
  // A stale merge fails the whole batch, including previously inserted courses.
  result.statement = ctx.db
    .prepare(
      `INSERT INTO academic_plans(owner,version,state,updated_at) VALUES(?,?,?,?)
    ON CONFLICT(owner) DO UPDATE SET version=excluded.version,
      state=CASE WHEN academic_plans.version=? THEN excluded.state END,updated_at=excluded.updated_at`,
    )
    .bind(ctx.user.id, merged.version, JSON.stringify(merged), ctx.now, original.version)
  return result
}
