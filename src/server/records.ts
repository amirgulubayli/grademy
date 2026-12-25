import { emptySchedule, type Schedule } from '../domain/week'
import { readEffort } from './effort'
import { readPlacements } from './placement'
import { readAcademic } from './academic-records'
import { activeTopics, canonicalTopic, resolveWork } from '../domain/course'
import type { CourseObjective } from '../domain/types'
import type { Subject, Commitment, Work, PlanInput, Workspace } from '../domain/types'
import { plan, prerequisitePasses } from '../domain/planner'
import { ensure, type Context } from './http'
import { paperEvidence, releasedQuestion } from './papers'

type CourseRow = Omit<Subject, 'topics' | 'archived' | 'outline' | 'materials'> & {
  topics: string
  archived: number
  outline: string
  materials: string
}
type Row = Omit<Work, 'choices' | 'visual' | 'correct' | 'reflection' | 'details'> & {
  details: string | null
  reflection: string | null
  choices: string | null
  visual: string | null
  correct: number | null
}
export const courseFields =
  'id,name,goal,source,topics,outline,materials,colour,deadline,archived,created_at as createdAt,updated_at as updatedAt,version'
// Never select keys, the worked solution or a hidden hint in a client-facing query.
const workFields =
  'id,subject_id as subjectId,topic,title,kind,mode,host,created_at as createdAt,updated_at as updatedAt,source,minutes,time_kind as timeKind,help,status,correct,marker,prompt,answer,feedback,version,choices,visual,next,key_origin as keyOrigin,CASE WHEN hint_shown=1 THEN hint END AS shownHint,first_answer as firstAnswer,first_help as firstHelp,first_at as firstAt,purpose,related_id as relatedId,correction,teaching_method as teachingMethod,reflection,details'
export function asSubject(s: CourseRow): Subject {
  const outline: CourseObjective[] = JSON.parse(s.outline)
  return {
    ...s,
    topics: outline.length ? activeTopics(outline) : JSON.parse(s.topics),
    archived: !!s.archived,
    outline,
    materials: JSON.parse(s.materials),
  }
}
const asWork = (w: Row): Work => ({
  ...w,
  details: w.details ? JSON.parse(w.details) : undefined,
  teachingMethod: w.teachingMethod ?? undefined,
  reflection: w.reflection ? JSON.parse(w.reflection) : undefined,
  shownHint: w.shownHint || undefined,
  firstAt: w.firstAt ?? undefined,
  relatedId: w.relatedId ?? undefined,
  choices: w.choices ? JSON.parse(w.choices) : undefined,
  visual: w.visual ? JSON.parse(w.visual) : undefined,
  keyMatch: w.marker === 'key' && w.correct !== null ? !!w.correct : undefined,
  correct:
    w.correct == null || (w.marker === 'key' && w.keyOrigin !== 'built-in' && w.keyOrigin !== 'computed')
      ? null
      : !!w.correct,
})
export async function getSubject(ctx: Context, id: string) {
  const row = await ctx.db
    .prepare('SELECT ' + courseFields + ' FROM subjects WHERE id=? AND owner=?')
    .bind(id, ctx.user.id)
    .first<CourseRow>()
  ensure(row, 404, 'Subject not found.')
  return asSubject(row)
}
export async function getWork(ctx: Context, id: string) {
  if (id.length > 36) {
    const w = await releasedQuestion(ctx, id)
    return resolveWork(await getSubject(ctx, w.subjectId), w)
  }
  const row = await ctx.db
    .prepare('SELECT ' + workFields + ' FROM work WHERE id=? AND owner=?')
    .bind(id, ctx.user.id)
    .first<Row>()
  ensure(row, 404, 'Activity not found.')
  return resolveWork(await getSubject(ctx, row.subjectId), asWork(row))
}
export async function listStudy(ctx: Context, all = false) {
  const db = ctx.db,
    owner = ctx.user.id
  const [subjects, commitments, work] = await db.batch([
    db
      .prepare('SELECT ' + courseFields + ' FROM subjects WHERE owner=? ORDER BY created_at,name')
      .bind(owner),
    db
      .prepare(
        'SELECT id,subject_id as subjectId,title,date,minutes,done,topic,version FROM commitments WHERE owner=? ORDER BY done,date',
      )
      .bind(owner),
    db
      .prepare(
        'SELECT ' +
          workFields +
          ' FROM work WHERE owner=? ORDER BY updated_at DESC,id' +
          (all ? '' : ' LIMIT 750'),
      )
      .bind(owner),
  ])
  // The timeline window must not displace an open draft or all the evidence for a
  // less active subject. Fetch a separate tail per objective on large accounts.
  const items = work.results as Row[]
  if (!all && items.length === 750) {
    const older = await db
      .prepare(
        `SELECT ` +
          workFields +
          ` FROM work WHERE owner=? AND id IN (
        SELECT id FROM work WHERE owner=? AND status='open'
        UNION ALL
        SELECT id FROM (
          SELECT id,ROW_NUMBER() OVER(PARTITION BY subject_id,lower(trim(topic)) ORDER BY updated_at DESC,id) AS n
          FROM work WHERE owner=? AND status<>'open' AND kind IN ('lesson','graph','check')
        ) WHERE n<=32
      ) AND updated_at<=? ORDER BY updated_at DESC,id`,
      )
      .bind(owner, owner, owner, items[items.length - 1].updatedAt)
      .all<Row>()
    const seen = new Set(items.map((w) => w.id))
    items.push(...older.results.filter((w) => !seen.has(w.id)))
  }
  const courses = (subjects.results as CourseRow[]).map(asSubject)
  const lookup = new Map(courses.map((s) => [s.id, s]))
  return {
    subjects: courses,
    ...(!all && items.length >= 750 && { partialHistory: true }),
    commitments: (commitments.results as unknown as Commitment[]).map((c) => ({
      ...c,
      done: !!c.done,
      topic: c.topic && lookup.has(c.subjectId) ? canonicalTopic(lookup.get(c.subjectId)!, c.topic) : c.topic,
    })),
    work: items
      .map(asWork)
      .map((w) => (lookup.has(w.subjectId) ? resolveWork(lookup.get(w.subjectId)!, w) : w)),
  }
}
// A learner's early independent pass can precede years of later lessons.
// Reconstruct just the prerequisite inputs in stable order for a large
// history. Never return the archive of old answers to a client.
async function completePrerequisites(ctx: Context, subjects: Subject[], papers: Work[]) {
  const courses = subjects.filter((s) => !s.archived && s.outline?.some((n) => n.requires.length))
  if (!courses.length) return {}
  const ids = JSON.stringify(courses.map((c) => c.id))
  const history: Work[] = []
  let cursor = '',
    at = 0
  for (;;) {
    const batch = await ctx.db
      .prepare(
        `SELECT id,subject_id as subjectId,topic,kind,status,correct,marker,
      key_origin as keyOrigin,help,created_at as createdAt,updated_at as updatedAt,details,prompt,
      CASE WHEN length(trim(answer))>0 THEN 'x' ELSE '' END as answer,
      CASE WHEN length(correction)>0 THEN 'x' ELSE '' END as correction
      FROM work WHERE owner=? AND subject_id IN (SELECT value FROM json_each(?))
      AND kind IN ('check','graph','lesson') AND status<>'open'
      AND (updated_at,id)>(?,?) AND updated_at<=? ORDER BY updated_at,id LIMIT 500`,
      )
      .bind(ctx.user.id, ids, at, cursor, ctx.now)
      .all<Row>()
    history.push(...batch.results.map(asWork))
    if (batch.results.length < 500) break
    const last = batch.results.at(-1)!
    cursor = last.id
    at = last.updatedAt
  }
  history.push(...papers)
  history.sort((a, b) => a.updatedAt - b.updatedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return Object.assign({}, ...courses.map((course) => prerequisitePasses(course, history))) as Record<
    string,
    boolean
  >
}
export async function readSchedule(ctx: Context): Promise<Schedule> {
  const stored = await ctx.db
    .prepare('SELECT version,settings FROM study_schedule WHERE owner=?')
    .bind(ctx.user.id)
    .first<{ version: number; settings: string }>()
  return stored
    ? { ...emptySchedule(), ...JSON.parse(stored.settings), version: stored.version }
    : emptySchedule()
}
export async function workspace(
  ctx: Context,
  opts: Pick<PlanInput, 'subjectId' | 'minutes' | 'topic' | 'resumeId'> = {},
): Promise<Workspace> {
  const features = {
    decisions: ctx.options?.decisions !== false,
    placement: ctx.options?.placement !== false,
    academic: ctx.options?.academic !== false,
    classroom: ctx.options?.classroom !== false,
  }
  const [data, papers, schedule, effort, placements, academic] = await Promise.all([
    listStudy(ctx),
    paperEvidence(ctx),
    readSchedule(ctx),
    readEffort(ctx),
    features.placement ? readPlacements(ctx) : undefined,
    features.academic ? readAcademic(ctx) : undefined,
  ])
  const lookup = new Map(data.subjects.map((s) => [s.id, s]))
  const selected = opts.subjectId && lookup.get(opts.subjectId)
  if (opts.topic && selected) opts = { ...opts, topic: canonicalTopic(selected, opts.topic) }
  const work = [
    ...data.work,
    ...papers.map((w) => (lookup.has(w.subjectId) ? resolveWork(lookup.get(w.subjectId)!, w) : w)),
  ].sort((a, b) => b.updatedAt - a.updatedAt)
  const shared = {
    ...data,
    features,
    commitments: data.commitments.map((c) => {
      const linked = academic?.assessments.find((a) => a.commitmentId === c.id && a.subjectId === c.subjectId)
      if (!linked) return c
      if (linked.submission === 'submitted' || linked.status === 'done') return { ...c, done: true }
      if (linked.submission === 'returned') return { ...c, done: false, minutes: linked.remaining }
      return c
    }),
    effort,
    placements,
    academic,
    schedule,
    adaptive: ctx.options?.adaptive !== false,
    profile: ctx.user,
    work,
    now: ctx.now,
    prerequisiteEvidence: data.partialHistory
      ? await completePrerequisites(ctx, data.subjects, papers)
      : undefined,
  }
  if (opts.resumeId) {
    const pending = work.find((w) => w.id === opts.resumeId && w.status === 'open')
    ensure(
      pending &&
        !lookup.get(pending.subjectId)?.archived &&
        (!opts.subjectId || opts.subjectId === pending.subjectId) &&
        (!opts.topic || pending.topic === opts.topic),
      404,
      'Open draft not found in this course.',
    )
    opts = { ...opts, subjectId: pending.subjectId }
  }
  if (opts.subjectId)
    ensure(
      data.subjects.some((s) => s.id === opts.subjectId),
      404,
      'Subject not found.',
    )
  ensure(!opts.topic || opts.subjectId, 400, 'Include the subject ID for this topic.')
  // Edits belong to one particular effort. A newer attempt, archived subject or
  // consumed recall must never leave an obsolete dismissal in the restore menu.
  if (schedule.reviews.length) {
    const eligible = new Set(plan({ ...shared, schedule: emptySchedule() }).reviews.map((r) => r.workId))
    schedule.reviews = schedule.reviews.filter((r) => eligible.has(r.workId))
  }
  const next = plan({ ...shared, ...opts })
  ensure(!opts.topic || next.objectives.length, 404, 'Check the topic in the course outline or saved work.')
  return { ...shared, plan: next }
}
export async function findWork(
  ctx: Context,
  { query, subjectId, limit }: { query?: string; subjectId?: string; limit: number },
  includePapers = false,
) {
  const q = (query || '').toLowerCase()
  const courses = await ctx.db
    .prepare('SELECT ' + courseFields + ' FROM subjects WHERE owner=? AND (? IS NULL OR id=?)')
    .bind(ctx.user.id, subjectId ?? null, subjectId ?? null)
    .all<CourseRow>()
  const lookup = new Map(courses.results.map(asSubject).map((s) => [s.id, s]))
  const searchNames = [...lookup.values()].flatMap(
    (s) =>
      s.outline
        ?.filter((o) => q && [o.label, ...o.aliases].some((a) => a.toLowerCase().includes(q)))
        .flatMap((o) => [o.label, ...o.aliases].map((name) => [s.id, name.toLowerCase()])) ?? [],
  )
  const resolve = (w: Work) => (lookup.has(w.subjectId) ? resolveWork(lookup.get(w.subjectId)!, w) : w)
  const rows = await ctx.db
    .prepare(
      'SELECT ' +
        workFields +
        " FROM work WHERE owner=? AND (? IS NULL OR subject_id=?) AND (instr(lower(title||char(10)||topic||char(10)||prompt||char(10)||host||char(10)||feedback||char(10)||answer||char(10)||first_answer),?)>0 OR (subject_id,lower(topic)) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?))) ORDER BY updated_at DESC,id LIMIT ?",
    )
    .bind(ctx.user.id, subjectId || null, subjectId || null, q, JSON.stringify(searchNames), limit)
    .all<Row>()
  const matches = rows.results.map(asWork).map(resolve)
  if (!includePapers) return matches
  const papers = (await paperEvidence(ctx))
    .map(resolve)
    .filter(
      (p) =>
        p.status !== 'open' &&
        (!subjectId || p.subjectId === subjectId) &&
        [
          p.title,
          p.topic,
          p.originalTopic ?? '',
          ...(lookup.get(p.subjectId)?.outline?.find((o) => o.id === p.details?.objectiveRef)?.aliases ?? []),
          p.prompt,
          p.answer,
          p.feedback,
        ].some((field) => field.toLowerCase().includes(q)),
    )
  return matches
    .concat(papers)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
    .slice(0, limit)
}
