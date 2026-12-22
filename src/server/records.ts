import type { Subject, Commitment, Work, PlanInput, Workspace } from '../domain/types'
import { plan } from '../domain/planner'
import { ensure, type Context } from './http'
import { paperEvidence } from './papers'

type CourseRow = Omit<Subject, 'topics' | 'archived'> & { topics: string; archived: number }
type Row = Omit<Work, 'choices' | 'visual' | 'correct'> & {
  choices: string | null
  visual: string | null
  correct: number | null
}
export const courseFields =
  'id,name,goal,source,topics,colour,deadline,archived,created_at as createdAt,updated_at as updatedAt,version'
// Never select keys, the worked solution or a hidden hint in a client-facing query.
const workFields =
  'id,subject_id as subjectId,topic,title,kind,mode,host,created_at as createdAt,updated_at as updatedAt,source,minutes,time_kind as timeKind,help,status,correct,marker,prompt,answer,feedback,version,choices,visual,next'
const asSubject = (s: CourseRow): Subject => ({ ...s, topics: JSON.parse(s.topics), archived: !!s.archived })
const asWork = (w: Row): Work => ({
  ...w,
  choices: w.choices ? JSON.parse(w.choices) : undefined,
  visual: w.visual ? JSON.parse(w.visual) : undefined,
  correct: w.correct == null ? null : !!w.correct,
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
  const row = await ctx.db
    .prepare('SELECT ' + workFields + ' FROM work WHERE id=? AND owner=?')
    .bind(id, ctx.user.id)
    .first<Row>()
  ensure(row, 404, 'Activity not found.')
  return asWork(row)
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
        'SELECT id,subject_id as subjectId,title,date,minutes,done,version FROM commitments WHERE owner=? ORDER BY done,date',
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
  return {
    subjects: (subjects.results as CourseRow[]).map(asSubject),
    commitments: (commitments.results as unknown as Commitment[]).map((c) => ({ ...c, done: !!c.done })),
    work: (work.results as Row[]).map(asWork),
  }
}
export async function workspace(
  ctx: Context,
  opts: Pick<PlanInput, 'subjectId' | 'minutes'> = {},
): Promise<Workspace> {
  const [data, papers] = await Promise.all([listStudy(ctx), paperEvidence(ctx)])
  const work = [...data.work, ...papers].sort((a, b) => b.updatedAt - a.updatedAt)
  const shared = { ...data, profile: ctx.user, work, now: ctx.now }
  if (opts.subjectId)
    ensure(
      data.subjects.some((s) => s.id === opts.subjectId),
      404,
      'Subject not found.',
    )
  return { ...shared, plan: plan({ ...shared, ...opts }) }
}
export async function findWork(
  ctx: Context,
  { query, subjectId, limit }: { query?: string; subjectId?: string; limit: number },
) {
  const q = (query || '').toLowerCase()
  const rows = await ctx.db
    .prepare(
      'SELECT ' +
        workFields +
        ' FROM work WHERE owner=? AND (? IS NULL OR subject_id=?) AND instr(lower(title||char(10)||topic||char(10)||prompt||char(10)||host||char(10)||feedback),?)>0 ORDER BY updated_at DESC,id LIMIT ?',
    )
    .bind(ctx.user.id, subjectId || null, subjectId || null, q, limit)
    .all<Row>()
  return rows.results.map(asWork)
}
