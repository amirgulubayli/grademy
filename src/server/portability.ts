import { outlineSchema, materialSchema, newObjective, validateCourse } from './outline'
import { activeTopics } from '../domain/course'
import { taskNames } from '../domain/tutor'
import { studyUpdate } from './sync'
import { z } from 'zod'
import { SIGNALS } from '../domain/types'
import { plan } from '../domain/planner'
import { topicKey } from '../domain/evidence'
import {
  course,
  commitment,
  record,
  activity,
  subjectId,
  steps,
  criteria,
  evaluation,
  languageFocus,
  calculation,
  diagramState,
} from './contracts'
import { version, string } from './identity'
import { ensure, id, json, type Context } from './http'
import { listStudy, readSchedule } from './records'
import { scheduleSchema } from './schedule'
import { weekDates, type Pin } from '../domain/week'
import { paperEvidence } from './papers'
import { placementDetails } from './contracts'
import { exportPlacements, placementBackup, restorePlacements } from './placement'
import { academicBackupSchema } from './academic-contracts'
import { exportAcademic, restoreAcademic } from './academic-backup'
import { exportEffort, effortBackup, restoreEffort } from './effort'
import { reminderRuleSchema, reminderTemplate, restoreReminderTemplate } from './checkin-store'

const time = z.int().min(0).max(8640000000000000)
const revision = { createdAt: time, updatedAt: time, version }
const subject = course.omit({ operationId: true }).extend({
  ...revision,
  id: subjectId,
  archived: z.boolean(),
  colour: course.shape.colour.unwrap(),
  goal: course.shape.goal.default(''),
  topics: z.array(string(130)).max(500).default([]),
  outline: outlineSchema.optional(),
  materials: materialSchema.optional(),
  source: course.shape.source.default(''),
  deadline: course.shape.deadline.default(''),
})
const deadline = commitment.omit({ operationId: true }).extend({ id: subjectId, version })
const item = record.omit({ operationId: true }).extend({
  ...revision,
  id: z
    .string()
    .refine(
      (s) => subjectId.safeParse(s.slice(0, 36)).success && /^(?:-[0-9]|-[1-8][0-9])?$/.test(s.slice(36)),
    ),
  originalTopic: z.string().max(160).optional(),
  details: z
    .strictObject({
      rehearsal: z.boolean().optional(),
      ...placementDetails,
      criterion: string(260).optional(),
      steps: steps.optional(),
      criteria: criteria.optional(),
      evaluation: z
        .union([
          evaluation,
          z
            .array(
              z.strictObject({
                criterion: string(260),
                result: z.enum(['met', 'revise', 'unclear']),
                evidence: string(800),
                next: z.string().max(300).optional(),
              }),
            )
            .length(1),
        ])
        .optional(),
      calculation: calculation.optional(),
      originalVisual: diagramState.visual,
      responses: diagramState.responses,
      sourceId: z.string().max(64).optional(),
      objectiveRef: z.string().max(64).optional(),
      task: z.enum(taskNames).optional(),
      languageFocus: languageFocus.optional(),
      languageReview: z.literal(true).optional(),
    })
    .optional(),
  answer: z.string().max(5000),
  keyMatch: z.boolean().optional(),
  keyOrigin: z
    .enum(['computed', 'built-in', 'legacy', 'assistant', 'learner', 'imported', 'none'])
    .optional(),
  shownHint: z.string().max(600).optional(),
  firstAnswer: z.string().max(5000).default(''),
  firstHelp: z.enum(['assisted', 'independent', 'unknown']).optional(),
  firstAt: time.optional(),
  correction: z.string().max(1200).default(''),
  // Private exports preserve the original report. Restore never promotes
  // imported notes to feedback, evidence or a method comparison.
  reflection: z
    .strictObject({
      signal: z.enum(SIGNALS),
      step: z.string().max(160).optional(),
      via: z.enum(['assistant', 'learner']),
      at: time,
    })
    .optional(),
  title: string(180),
  topic: string(160),
  host: z.string().max(512),
  status: z.enum(['open', 'submitted', 'completed', 'review']),
  marker: z.enum(['pending', 'key', 'model', 'self']),
  correct: z.boolean().nullable(),
  timeKind: z.enum(['reported', 'estimated', 'timed']),
  choices: activity.shape.choices,
})
const paper = item
  .extend({ kind: z.literal('paper'), paperId: subjectId, status: z.enum(['review', 'completed']) })
  .refine((p) => p.id.startsWith(p.paperId + '-'))
const savedWeek = scheduleSchema.pick({ days: true, pins: true }).required()
const backup = z.strictObject({
  format: z.literal('grademy-study/1'),
  exportedAt: time,
  subjects: z.array(subject).max(100),
  commitments: z.array(deadline),
  work: z.array(item),
  papers: z.array(paper).default([]),
  week: savedWeek.optional(),
  placements: placementBackup.optional(),
  academic: academicBackupSchema.optional(),
  effort: effortBackup.optional(),
  reminder: reminderRuleSchema.optional(),
  // Legacy downloads include both. Never apply either to the destination.
  profile: z.unknown().optional(),
  plan: z.unknown().optional(),
})
type Table = 'subjects' | 'commitments' | 'work'
type Link = { id: string; origin: string | null }

async function origins(ctx: Context, table: Table) {
  const rows = await ctx.db
    .prepare(
      'SELECT id,import_origin AS origin FROM ' + table + ' WHERE owner=? AND import_origin IS NOT NULL',
    )
    .bind(ctx.user.id)
    .all<Link>()
  return new Map(rows.results.map((r) => [r.id, r.origin!]))
}

async function download(ctx: Context) {
  const [data, evidence, subjects, commitments, work, schedule] = await Promise.all([
    listStudy(ctx, true),
    paperEvidence(ctx),
    origins(ctx, 'subjects'),
    origins(ctx, 'commitments'),
    origins(ctx, 'work'),
    readSchedule(ctx),
  ])
  // Keep original references across moves so a round trip remains idempotent.
  const ref = (key: string) => subjects.get(key) ?? key
  const papers = evidence
    .filter((p) => p.status !== 'open')
    .map((p) => ({ ...p, subjectId: ref(p.subjectId) }))
  const study = {
    subjects: data.subjects.map((s) => ({ ...s, id: ref(s.id) })),
    commitments: data.commitments.map((c) => ({
      ...c,
      id: commitments.get(c.id) ?? c.id,
      subjectId: ref(c.subjectId),
    })),
    work: data.work.map((w) => ({
      ...w,
      details: w.details
        ? {
            ...w.details,
            parentId: w.details.parentId ? (work.get(w.details.parentId) ?? w.details.parentId) : undefined,
          }
        : undefined,
      id: work.get(w.id) ?? w.id,
      relatedId: w.relatedId ? (work.get(w.relatedId) ?? w.relatedId) : undefined,
      subjectId: ref(w.subjectId),
      host: w.host === 'grademy' || w.host === 'Imported (unverified)' ? w.host : 'Assistant',
    })),
  }
  const dates = weekDates(ctx.now, ctx.user.timezone)
  const days = schedule.days.filter((d) => dates.includes(d.date))
  const pins = schedule.pins
    .filter((p) => dates.includes(p.date))
    .map((p) => ({ ...p, commitmentId: commitments.get(p.commitmentId) ?? p.commitmentId }))
  const adjustments = schedule.reviews.map((r) => ({ ...r, workId: work.get(r.workId) ?? r.workId }))
  const [placements, academic, effort, reminder] = await Promise.all([
    exportPlacements(ctx, ref),
    exportAcademic(ctx, subjects, commitments),
    exportEffort(ctx, subjects, commitments, work),
    reminderTemplate(ctx),
  ])
  return json({
    ...(placements.length && { placements }),
    academic,
    effort,
    reminder,
    ...(days.length && { week: { days, pins } }),
    format: 'grademy-study/1',
    exportedAt: ctx.now,
    ...study,
    papers,
    plan: plan({
      ...study,
      schedule: { ...schedule, days, pins, reviews: adjustments },
      adaptive: ctx.options?.adaptive !== false,
      work: [...study.work, ...papers],
      now: ctx.now,
      profile: ctx.user,
    }),
  })
}

// Only static column lists reach SQL. Bound JSON keeps each insert below D1's
// parameter limit and all inserts in one atomic batch.
function inserts(ctx: Context, table: Table, columns: string, rows: unknown[][]) {
  const statements: D1PreparedStatement[] = []
  const fields = columns
    .split(',')
    .map((_, i) => "json_extract(value,'$[" + i + "]')")
    .join(',')
  for (let i = 0; i < rows.length; i += 20) {
    statements.push(
      ctx.db
        .prepare('INSERT INTO ' + table + '(owner,' + columns + ') SELECT ?,' + fields + ' FROM json_each(?)')
        .bind(ctx.user.id, JSON.stringify(rows.slice(i, i + 20))),
    )
  }
  return statements
}

async function known(ctx: Context, table: 'commitments' | 'work', ids: string[]) {
  const keys = JSON.stringify(ids)
  const rows = await ctx.db
    .prepare(
      'SELECT id,import_origin AS origin,subject_id AS subjectId,topic FROM ' +
        table +
        ' WHERE owner=? AND (id IN (SELECT value FROM json_each(?)) OR import_origin IN (SELECT value FROM json_each(?)))',
    )
    .bind(ctx.user.id, keys, keys)
    .all<Link & { subjectId: string; topic: string }>()
  const found = new Map<string, { id: string; subjectId: string; topic: string }>()
  for (const row of rows.results) {
    found.set(row.id, row)
    if (row.origin) found.set(row.origin, row)
  }
  return found
}

// Time is transferable, evidence is not. Restore valid pins only for new tasks.
// Never attach a reservation to a previously imported task which the learner may have edited.
function restoreWeek(
  week: z.infer<typeof savedWeek>,
  dates: string[],
  tasks: Map<string, { id: string; minutes: number; date: string }>,
) {
  const days = week.days.filter((d) => dates.includes(d.date))
  const room = new Map(days.map((d) => [d.date, d.minutes]))
  ensure(room.size === days.length, 400, 'This backup repeats a day of availability.')
  const pins: Pin[] = []
  for (const pin of week.pins) {
    const task = tasks.get(pin.commitmentId)
    const free = room.get(pin.date) ?? 0
    if (
      !task ||
      pin.date > task.date ||
      pin.minutes > free ||
      pin.minutes > task.minutes ||
      pins.some((p) => p.date === pin.date && p.commitmentId === task.id)
    )
      continue
    pins.push({ ...pin, commitmentId: task.id })
    room.set(pin.date, free - pin.minutes)
    task.minutes -= pin.minutes
  }
  return { days, pins, reviews: [] }
}

export async function portabilityRoute(req: Request, ctx: Context): Promise<Response> {
  const path = new URL(req.url).pathname
  if (path === '/api/export') {
    ensure(req.method === 'GET', 405, 'Use GET to download.')
    return download(ctx)
  }
  ensure(path === '/api/import' && req.method === 'POST', 405, 'Use POST to import.')
  const raw = await req.text()
  ensure(new TextEncoder().encode(raw).length <= 2_900_000, 413, 'Choose a backup up to 2.8 MB.')
  const input = z
    .strictObject({ backup: z.record(z.string(), z.unknown()), confirm: z.boolean().default(false) })
    .parse(JSON.parse(raw))
  ensure(
    new TextEncoder().encode(JSON.stringify(input.backup)).length <= 2_800_000,
    413,
    'Choose a backup up to 2.8 MB.',
  )
  const total = ['subjects', 'commitments', 'work', 'papers'].reduce((n, k) => {
    const a = input.backup[k]
    return n + (Array.isArray(a) ? a.length : 0)
  }, 0)
  ensure(total <= 500, 413, 'Import up to 500 entries at a time.')
  const data = backup.parse(input.backup)
  const items = [...data.work, ...data.papers]
  const owner = ctx.user.id
  const [existing, existingDates, notes, sealed] = await Promise.all([
    ctx.db
      .prepare('SELECT id,import_origin AS origin,name,archived FROM subjects WHERE owner=?')
      .bind(owner)
      .all<Link & { name: string; archived: number }>(),
    known(
      ctx,
      'commitments',
      data.commitments.map((c) => c.id),
    ),
    known(
      ctx,
      'work',
      items.flatMap((w) => [
        w.id,
        ...(w.relatedId ? [w.relatedId] : []),
        ...(w.details?.parentId ? [w.details.parentId] : []),
      ]),
    ),
    ctx.db
      .prepare(
        'SELECT id FROM papers WHERE owner=? AND sealed IS NOT NULL AND id IN (SELECT value FROM json_each(?))',
      )
      .bind(owner, JSON.stringify(items.filter((w) => w.id.length > 36).map((w) => w.id.slice(0, 36))))
      .all<{ id: string }>(),
  ])
  const dates = new Set(existingDates.keys())
  const originalPapers = new Set(sealed.results.map((r) => r.id))
  const names = new Set(existing.results.filter((s) => !s.archived).map((s) => s.name.toLowerCase()))
  const refs = new Map<string, string>()
  const subjects: unknown[][] = [],
    commitments: unknown[][] = [],
    work: unknown[][] = []
  const renamed: string[] = []
  for (const s of data.subjects) {
    ensure(!refs.has(s.id), 400, 'Repeated subject identifier.')
    const match = existing.results.find((r) => r.id === s.id || r.origin === s.id)
    const key = match?.id ?? id()
    refs.set(s.id, key)
    if (match) continue
    let name = s.name
    if (!s.archived) {
      for (let n = 1; names.has(name.toLowerCase()); n++) name = s.name.slice(0, 76) + ' (import ' + n + ')'
      names.add(name.toLowerCase())
      if (name !== s.name) renamed.push(name)
    }
    const outline = s.outline?.length ? s.outline : s.topics.map(newObjective)
    validateCourse(outline, s.materials ?? [])
    ensure(
      JSON.stringify(activeTopics(outline)) === JSON.stringify(s.topics),
      400,
      'The outline and active topics disagree.',
    )
    subjects.push([
      key,
      s.id,
      name,
      s.goal,
      s.source,
      JSON.stringify(s.topics.slice(0, 80)),
      JSON.stringify(outline),
      JSON.stringify(s.materials ?? []),
      s.colour,
      s.deadline,
      +s.archived,
      Math.min(ctx.now, s.createdAt),
      Math.min(ctx.now, s.updatedAt),
    ])
  }
  ensure(existing.results.length + subjects.length <= 100, 409, 'This import would exceed 100 subjects.')
  const openTasks = new Map<string, { id: string; minutes: number; date: string }>()
  const archived = new Set([
    ...existing.results.filter((s) => s.archived).map((s) => s.id),
    ...subjects.filter((row) => row[10]).map((row) => String(row[0])),
  ])
  for (const c of data.commitments) {
    ensure(refs.has(c.subjectId), 400, 'Missing subject for a commitment.')
    if (dates.has(c.id)) continue
    dates.add(c.id)
    const newId = id()
    if (!c.done && !archived.has(refs.get(c.subjectId)!))
      openTasks.set(c.id, { id: newId, minutes: c.minutes ?? 30, date: c.date })
    commitments.push([
      newId,
      c.id,
      refs.get(c.subjectId),
      c.title,
      c.date,
      c.minutes ?? 30,
      Number(c.done ?? false),
      c.topic ?? '',
    ])
  }
  // Allocate local IDs before resolving links. A later attempt may precede its
  // parent in a download, or the parent may already be here from an earlier import.
  const pending = items.filter((w) => {
    const subjectId = refs.get(w.subjectId)
    ensure(subjectId, 400, 'Missing subject for a study item.')
    if (notes.has(w.id) || (w.id.length > 36 && originalPapers.has(w.id.slice(0, 36)))) return false
    notes.set(w.id, { id: id(), subjectId, topic: w.topic })
    return true
  })
  for (const w of pending) {
    const current = notes.get(w.id)!
    const prior = w.relatedId && notes.get(w.relatedId)
    const parent = w.details?.parentId ? notes.get(w.details.parentId) : undefined
    const related =
      prior &&
      prior.id !== current.id &&
      prior.subjectId === current.subjectId &&
      topicKey(prior.topic) === topicKey(w.topic)
        ? prior.id
        : null
    // Historical text only. Never mint attempts, trusted assessments or timers.
    work.push([
      current.id,
      w.id,
      refs.get(w.subjectId),
      w.topic,
      w.title,
      'note',
      w.mode,
      'Imported (unverified)',
      Math.min(ctx.now, w.createdAt),
      Math.min(ctx.now, w.updatedAt),
      w.source,
      0,
      'estimated',
      'unknown',
      'completed',
      'pending',
      w.prompt,
      w.answer,
      w.feedback,
      w.choices ? JSON.stringify(w.choices) : null,
      w.visual ? JSON.stringify(w.visual) : null,
      w.next,
      'imported',
      w.firstAnswer,
      w.correction,
      w.firstHelp ?? 'unknown',
      w.firstAt === undefined ? null : Math.min(ctx.now, w.firstAt),
      w.shownHint ?? '',
      Number(!!w.shownHint),
      w.purpose ?? 'practice',
      related,
      w.details
        ? JSON.stringify({
            ...w.details,
            parentId:
              parent && parent.id !== current.id && parent.subjectId === current.subjectId
                ? parent.id
                : undefined,
          })
        : null,
    ])
  }
  const week =
    data.week && !(await readSchedule(ctx)).version
      ? restoreWeek(data.week, weekDates(ctx.now, ctx.user.timezone), openTasks)
      : undefined
  const commitmentRefs = new Map([...existingDates].map(([key, value]) => [key, value.id]))
  for (const row of commitments) commitmentRefs.set(String(row[1]), String(row[0]))
  const academic = await restoreAcademic(
    ctx,
    data.academic,
    refs,
    commitmentRefs,
    new Map(data.commitments.filter((c) => !existingDates.has(c.id)).map((c) => [c.id, c.version])),
  )
  const effort = await restoreEffort(ctx, data.effort, refs, commitmentRefs, notes, academic)
  const positions = restorePlacements(ctx, data.placements, refs, subjects)
  const preference =
    data.reminder &&
    !(await ctx.db.prepare('SELECT 1 FROM checkin_settings WHERE owner=?').bind(owner).first())
      ? restoreReminderTemplate(ctx, data.reminder)
      : undefined
  if (input.confirm) {
    const statements = [
      ...inserts(
        ctx,
        'subjects',
        'id,import_origin,name,goal,source,topics,outline,materials,colour,deadline,archived,created_at,updated_at',
        subjects,
      ),
      ...inserts(
        ctx,
        'commitments',
        'id,import_origin,subject_id,title,date,minutes,done,topic',
        commitments,
      ),
      ...inserts(
        ctx,
        'work',
        'id,import_origin,subject_id,topic,title,kind,mode,host,created_at,updated_at,source,minutes,time_kind,help,status,marker,prompt,answer,feedback,choices,visual,next,key_origin,first_answer,correction,first_help,first_at,hint,hint_shown,purpose,related_id,details',
        work,
      ),
    ]
    // A competing edit aborts the whole batch instead of replacing an existing week.
    statements.push(...positions, ...effort.batch)
    if (academic.statement) statements.push(academic.statement)
    if (preference) statements.push(preference)
    if (week?.days.length)
      statements.push(
        ctx.db
          .prepare('INSERT INTO study_schedule (owner,version,settings) VALUES (?,1,?)')
          .bind(owner, JSON.stringify(week)),
      )
    if (statements.length)
      await ctx.db.batch([...statements, studyUpdate(ctx, 'import', 'dashboard', 'import')])
  }
  return json({
    confirmed: input.confirm,
    positions: (data.placements ?? []).filter((p) => subjects.some((row) => row[1] === p.subjectId)).length,
    assessments: academic.assessments,
    rules: academic.rules,
    blocks: academic.blocks,
    effort: effort.count,
    reminder: !!preference,
    ...(data.week && {
      week: {
        days: week?.days.length ?? 0,
        pins: week?.pins.length ?? 0,
        ignored: data.week.pins.length - (week?.pins.length ?? 0),
      },
    }),
    subjects: subjects.length,
    commitments: commitments.length,
    notes: work.length,
    skipped: total - subjects.length - commitments.length - work.length,
    renamed,
  })
}
