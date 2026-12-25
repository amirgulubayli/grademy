import { canonicalTopic } from '../domain/course'
import { topicKey } from '../domain/evidence'
import {
  civilInstant,
  happensOn,
  type AcademicState,
  type Assessment,
  type TimetableRule,
} from '../domain/academic'
import { dayStart } from '../domain/academic-time'
import type { Commitment } from '../domain/types'
import { ensure, type Context } from './http'
import { digest, stringToBytes } from './identity'
import type { AcademicChange, AcademicProposal, AssessmentEdit } from './academic-contracts'
import type { AcademicContext } from './academic-records'
import { importCalendar } from './academic-calendar'
import { validateRule } from './academic-backup'

export type LinkOption = { title: string; dueDate: string; assessmentId?: string; commitmentId?: string }
export type TaskEdit = { task: Commitment; priorVersion?: number }
export type PreviewNotes = { issues: string[]; warnings: string[]; links: LinkOption[]; changes: string[] }

// The preview is read-only. Generate the same owner-scoped opaque identifiers
// when rechecking identical approved input, without a server-side draft table.
export async function proposalIds(ctx: Context, proposal: AcademicProposal) {
  const bytes = stringToBytes(await digest(JSON.stringify([ctx.user.id, proposal.version, proposal.change])))
  const h = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  let i = 0
  return () =>
    h.slice(0, 8) +
    '-' +
    h.slice(8, 12) +
    '-8' +
    h.slice(13, 16) +
    '-8' +
    h.slice(17, 20) +
    '-' +
    h.slice(20, 28) +
    (++i).toString(16).padStart(4, '0')
}

export async function editRules(
  ctx: Context,
  data: AcademicContext,
  change: AcademicChange,
  notes: PreviewNotes,
  makeId: () => string,
  via: 'dashboard' | 'assistant',
) {
  const state = data.state
  const validate = (r: TimetableRule) => {
    validateRule(r)
    if (r.subjectId)
      ensure(
        data.subjects.some((s) => s.id === r.subjectId && !s.archived),
        400,
        'Choose an active course for this class.',
      )
  }
  if (change.removeRuleId) {
    const i = state.rules.findIndex((r) => r.id === change.removeRuleId)
    ensure(i >= 0, 404, 'Choose a current timetable rule.')
    const [previous] = state.rules.splice(i, 1)
    notes.changes.push(
      'Remove ' + previous.kind + ' from ' + previous.date + ' at ' + previous.start + ' and its repeats.',
    )
  }
  const changedIds = new Set<string>()
  for (const request of change.rules ?? []) {
    const existing = request.id && state.rules.find((r) => r.id === request.id)
    ensure(
      !request.id || (existing && !changedIds.has(request.id)),
      409,
      'Update an existing rule once per preview.',
    )
    const holiday = request.kind === 'holiday'
    const start = request.start ?? (holiday ? '00:00' : undefined)
    const end = request.end ?? (holiday ? '24:00' : undefined)
    ensure(start && end, 400, 'Confirm the start and finish of this window.')
    const rule: TimetableRule = {
      ...request,
      id: request.id ?? makeId(),
      start,
      end,
      timezone: request.timezone ?? (existing ? existing.timezone : ctx.user.timezone),
      repeat: request.repeat ?? 'once',
      origin: request.origin ?? (via === 'assistant' ? 'assistant' : 'manual'),
      bufferBefore: request.bufferBefore ?? 0,
      bufferAfter: request.bufferAfter ?? 0,
      exceptions: request.exceptions ?? (existing ? existing.exceptions : []),
      updatedAt: ctx.now,
    }
    ensure(
      rule.kind === 'class' || rule.kind === 'busy' || (!rule.bufferBefore && !rule.bufferAfter),
      400,
      'Travel buffers belong with a class or busy period.',
    )
    validate(rule)
    if (
      !existing &&
      state.rules.some(
        (r) =>
          r.kind === rule.kind &&
          r.subjectId === rule.subjectId &&
          r.date === rule.date &&
          r.start === start &&
          r.end === end &&
          r.timezone === rule.timezone &&
          r.repeat === rule.repeat &&
          r.until === rule.until,
      )
    ) {
      notes.warnings.push('Already on the timetable · ' + rule.date + ' ' + rule.start)
      continue
    }
    if (existing) state.rules[state.rules.indexOf(existing)] = rule
    else state.rules.push(rule)
    changedIds.add(rule.id)
    const label =
      rule.kind === 'class'
        ? data.subjects.find((s) => s.id === rule.subjectId)?.name + ' class'
        : rule.kind === 'free'
          ? 'study time'
          : rule.kind
    const travel =
      rule.bufferBefore || rule.bufferAfter
        ? ' · ' + rule.bufferBefore + ' min before and ' + rule.bufferAfter + ' min after'
        : ''
    notes.changes.push(
      (existing ? 'Update ' : 'Add ') +
        label +
        ' · ' +
        rule.date +
        ' ' +
        start +
        '–' +
        end +
        ' ' +
        rule.timezone +
        ' · ' +
        rule.repeat +
        (rule.until ? ' through ' + rule.until : '') +
        travel,
    )
  }
  const ex = change.exception
  if (ex) {
    const rule = state.rules.find((r) => r.id === ex.ruleId)
    ensure(rule && happensOn(rule, ex.date), 400, 'Choose one of the original occurrence dates.')
    ensure(!(ex.restore && ex.moveTo), 400, 'Restore the occurrence or choose a new time.')
    rule.exceptions = rule.exceptions.filter((e) => e.date !== ex.date)
    if (!ex.restore) rule.exceptions.push({ date: ex.date, moveTo: ex.moveTo })
    rule.updatedAt = ctx.now
    validate(rule)
    notes.changes.push(
      (ex.restore ? 'Restore ' : ex.moveTo ? 'Move ' : 'Skip ') +
        ex.date +
        (ex.moveTo ? ' to ' + ex.moveTo.date + ' ' + ex.moveTo.start + '–' + ex.moveTo.end : '') +
        ' only.',
    )
  }
  if (change.snapshot) {
    const source = change.snapshot
    ensure(
      source.kind !== 'class' || source.subjectId,
      400,
      'Choose a subject for the selected class calendar.',
    )
    const imported = await importCalendar(source, state.rules, ctx.now, ctx.user.timezone, makeId)
    for (const r of imported.rules.filter((r) => r.updatedAt === ctx.now && r.origin === 'calendar'))
      validate(r)
    if (imported.skipped)
      notes.warnings.push(
        imported.skipped +
          ' unsupported event(s) omitted. Check overnight times, timezones and recurrence patterns manually.',
      )
    if (imported.stale) notes.warnings.push(imported.stale + ' older event(s) ignored.')
    if (imported.unchanged) notes.warnings.push(imported.unchanged + ' existing event(s) left unchanged.')
    if (JSON.stringify(imported.rules) !== JSON.stringify(state.rules))
      notes.changes.push(
        'Update the calendar snapshot. Removed external events need an explicit cancellation or a manual removal.',
      )
    notes.warnings.push('This is a snapshot. Future external changes require another import.')
    state.rules = imported.rules
  }
  if (change.uncertain?.length)
    notes.warnings.push('Omitted uncertain entries · ' + change.uncertain.join(', '))
}

export function editAssessment(
  ctx: Context,
  data: AcademicContext,
  p: AssessmentEdit,
  notes: PreviewNotes,
  makeId: () => string,
) {
  const { state, subjects, classes, commitments } = data
  const previous = state.assessments.find((a) => a.id === p.id)
  ensure(!p.id || previous, 404, 'Choose an existing assessment.')
  const subject = subjects.find((s) => s.id === (p.subjectId ?? previous?.subjectId) && !s.archived)
  ensure(
    subject && (!previous || previous.subjectId === subject.id),
    400,
    'Choose an active course. Assessment IDs stay with the original course.',
  )
  const subjectId = subject.id
  const classId = p.assignmentId ?? previous?.assignmentId
  const shared = classes.find((c) => c.id === classId)
  ensure(!p.assignmentId || shared, 404, 'This class assignment is unavailable.')
  ensure(
    !previous?.assignmentId || !p.assignmentId || p.assignmentId === previous.assignmentId,
    409,
    'This task already has a class source.',
  )
  const assignmentId = shared?.id
  const linkedId = p.commitmentId ?? previous?.commitmentId
  const existing = commitments.find((c) => c.id === linkedId && c.subjectId === subjectId)
  ensure(!linkedId || existing, 404, 'Choose a task in this course.')
  ensure(!previous?.commitmentId || linkedId === previous.commitmentId, 409, 'Keep the original task link.')
  const title = p.title ?? previous?.title ?? existing?.title ?? shared?.topic
  const dueDate = p.dueDate ?? previous?.dueDate ?? shared?.due ?? existing?.date
  const type = p.type ?? previous?.type
  const minutes = previous?.minutes ?? p.minutes ?? existing?.minutes
  ensure(
    title && dueDate && minutes && type,
    400,
    'Confirm the task, course, type, date and preparation minutes.',
  )
  ensure(
    !previous || p.minutes === undefined || previous.minutes === p.minutes,
    400,
    'The first estimate stays in history. Change the remaining time instead.',
  )
  const dueTime = p.dueTime === undefined ? previous?.dueTime : (p.dueTime ?? undefined)
  const timezone = p.timezone ?? previous?.timezone ?? ctx.user.timezone
  const dueAt = dueTime ? civilInstant(dueDate, dueTime, timezone) : dayStart(dueDate, timezone)
  ensure(dueAt !== undefined, 400, 'Choose a valid deadline time. Check the clock change that day.')
  if (!dueTime) notes.warnings.push('No deadline time confirmed. Keep preparation before the due date.')
  if (shared && shared.due !== dueDate)
    notes.warnings.push(
      'Class hand-in is ' + shared.due + '. Updating this private target leaves the class date unchanged.',
    )
  const sourceId = p.sourceId === undefined ? previous?.sourceId : (p.sourceId ?? undefined)
  const material = sourceId && subject.materials?.find((m) => m.id === sourceId)
  ensure(!sourceId || material, 404, 'Check the selected course material.')
  const canonical = (t: string) => canonicalTopic(subject, t)
  const topics = (p.topics ?? previous?.topics ?? (existing?.topic ? [existing.topic] : [])).map(canonical)
  const weights = (p.weights ?? previous?.weights ?? []).map((w) => ({ ...w, topic: canonical(w.topic) }))
  const distinct = (list: string[]) => new Set(list.map(topicKey)).size === list.length
  ensure(distinct(topics) && distinct(weights.map((w) => w.topic)), 400, 'Use each objective once.')
  ensure(
    weights.every((w) => topics.includes(w.topic)) && weights.reduce((s, w) => s + w.weight, 0) <= 100,
    400,
    'Use only confirmed weights within the selected topics, totalling at most 100%.',
  )
  if (topics.some((t) => !subject.topics.includes(t)))
    notes.warnings.push(
      'Some topics are outside the current outline. Confirm them before comparing progress.',
    )
  if (material && subject.materials?.some((s) => s.replaces === material.id))
    notes.warnings.push('The selected source has a later edition. Check the scope.')
  if (!topics.length)
    notes.warnings.push(
      'Assessment scope is unconfirmed. Ask which objectives are included before setting a mock.',
    )
  const mockMinutes = p.mockMinutes === undefined ? previous?.mockMinutes : (p.mockMinutes ?? undefined)
  ensure(!mockMinutes || type === 'exam', 400, 'Set a timed mock duration only for an exam.')

  const assignment = type === 'homework' || type === 'essay' || type === 'project' || type === 'research'
  const reported = p.reportedSubmission ?? previous?.submission === 'reported'
  ensure(
    !(reported && assignmentId),
    400,
    'The class submission is recorded in Sharing. Updating a draft does not submit it.',
  )
  let status = p.status ?? previous?.status ?? (existing?.done ? 'ready' : 'open')
  if (reported) status = 'done'
  else if (status === 'done' && assignment) status = 'ready'
  const remaining =
    status === 'open' ? (p.remaining ?? previous?.remaining ?? existing?.minutes ?? minutes) : 0
  ensure(!p.remaining || status === 'open', 400, 'Keep remaining work open or clear the time left.')
  ensure(status !== 'open' || remaining > 0, 400, 'Confirm minutes left or mark the draft ready.')
  if (status === 'open' && dueAt <= ctx.now)
    notes.warnings.push('This target has passed. Agree a recovery step or another date.')
  if (previous?.type && previous.type !== type)
    notes.warnings.push('The preparation stages will follow the new assessment type.')
  if (p.status === 'done' && status === 'ready')
    notes.warnings.push('The draft is ready. Confirm hand-in separately.')
  if (shared?.sent && !shared.returned && status === 'open')
    notes.warnings.push('Already submitted in class. The existing submission will stay unchanged.')

  const similar = (candidate: string) => topicKey(candidate) === topicKey(title)
  for (const a of state.assessments.filter((a) => a.id !== p.id)) {
    if ((assignmentId && a.assignmentId === assignmentId) || (linkedId && a.commitmentId === linkedId)) {
      notes.issues.push('This task is already linked. Edit the existing target.')
      if (a.subjectId === subjectId)
        notes.links.push({ assessmentId: a.id, title: a.title, dueDate: a.dueDate })
      continue
    }
    if (
      !previous &&
      !p.distinctTask &&
      a.subjectId === subjectId &&
      a.dueDate === dueDate &&
      (similar(a.title) || (assignmentId && a.type === 'homework'))
    )
      notes.links.push({ assessmentId: a.id, title: a.title, dueDate: a.dueDate })
  }
  if (!previous && !existing && !p.distinctTask)
    for (const c of commitments) {
      if (
        c.subjectId !== subjectId ||
        c.date !== dueDate ||
        c.done ||
        state.assessments.some((a) => a.commitmentId === c.id)
      )
        continue
      if (similar(c.title) || assignmentId)
        notes.links.push({ commitmentId: c.id, title: c.title, dueDate: c.date })
    }
  if (notes.links.length && !notes.issues.length)
    notes.issues.push('This may be work already in your plan. Link it or confirm it is separate.')
  const id = previous?.id ?? makeId()
  const entry: Assessment = {
    id,
    subjectId,
    title,
    type,
    dueDate,
    dueTime,
    timezone,
    dueAt,
    topics,
    weights,
    sourceId,
    version: (previous?.version ?? 0) + 1,
    sourceRevision: material ? material.revision : undefined,
    source: p.source ?? previous?.source ?? '',
    allowed: p.allowed ?? previous?.allowed ?? '',
    criteria: p.criteria ?? previous?.criteria ?? [],
    minutes,
    remaining,
    mockMinutes,
    status,
    assignmentId,
    submission: reported ? 'reported' : status === 'ready' ? 'awaiting' : 'none',
  }
  let taskEdit: TaskEdit | undefined
  if (existing || type === 'homework') {
    ensure(
      remaining <= 720,
      400,
      'Keep one homework task within 720 minutes. Split a larger project into milestones.',
    )
    const task: Commitment = {
      id: existing?.id ?? makeId(),
      subjectId,
      title,
      date: dueDate,
      minutes: remaining,
      done: status !== 'open',
      version: (existing?.version ?? 0) + 1,
      topic: topics.length === 1 && subject.topics.includes(topics[0]) ? topics[0] : (existing?.topic ?? ''),
    }
    entry.commitmentId = task.id
    entry.taskVersion = task.version
    taskEdit = { task, priorVersion: existing?.version }
    if (existing) commitments[commitments.indexOf(existing)] = task
    else commitments.push(task)
    notes.changes.push(
      (existing ? 'Update linked task' : 'Add one linked task') +
        ' · ' +
        task.title +
        ' · ' +
        remaining +
        ' min left.',
    )
  }
  if (previous) state.assessments[state.assessments.indexOf(previous)] = entry
  else state.assessments.push(entry)
  notes.changes.push(
    (previous ? 'Update ' : 'Add ') +
      type +
      ' · ' +
      title +
      ' · ' +
      dueDate +
      (dueTime ? ' ' + dueTime + ' ' + timezone : '') +
      ' · ' +
      remaining +
      ' min left.',
  )
  return { entry, taskEdit }
}

export function editBlock(
  data: AcademicContext,
  change: NonNullable<AcademicChange['block']>,
  notes: PreviewNotes,
) {
  const block = data.state.blocks.find((b) => b.id === change.id)
  ensure(block && block.status !== 'done', 409, 'This session is no longer open.')
  const a = data.state.assessments.find((a) => a.id === block.assessmentId)
  ensure(a && a.status === 'open', 409, 'Check the current work before updating this session.')
  ensure(
    change.status !== 'done' || change.remaining !== undefined,
    400,
    'Confirm how much work remains. A planned duration is not evidence of effort.',
  )
  block.status = change.status
  notes.changes.push(
    (change.status === 'done' ? 'Completed ' : 'Missed ') + block.title + '. No study time has been logged.',
  )
  return a
}

export function removeTarget(state: AcademicState, id: string, notes: PreviewNotes) {
  const a = state.assessments.find((a) => a.id === id)
  ensure(a, 404, 'Check the assessment ID.')
  state.assessments = state.assessments.filter((t) => t.id !== id)
  state.blocks = state.blocks.filter((b) => b.assessmentId !== id)
  notes.changes.push(
    'Remove ' +
      a.title +
      ' and its reservations. Retain study history, linked tasks and any class submission.',
  )
}
