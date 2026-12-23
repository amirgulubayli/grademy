import type { Subject, Commitment, Work, PlanInput, Workspace } from '../domain/types'
import { plan } from '../domain/planner'
import { ensure, type Context } from './http'
import { paperEvidence, releasedQuestion } from './papers'

type CourseRow = Omit<Subject, 'topics' | 'archived'> & { topics: string; archived: number }
type Row = Omit<Work, 'choices' | 'visual' | 'correct' | 'reflection'> & {
  reflection: string | null
  choices: string | null
  visual: string | null
  correct: number | null
}
export const courseFields =
  'id,name,goal,source,topics,colour,deadline,archived,created_at as createdAt,updated_at as updatedAt,version'
// Never select keys, the worked solution or a hidden hint in a client-facing query.
const workFields =
  'id,subject_id as subjectId,topic,title,kind,mode,host,created_at as createdAt,updated_at as updatedAt,source,minutes,time_kind as timeKind,help,status,correct,marker,prompt,answer,feedback,version,choices,visual,next,key_origin as keyOrigin,CASE WHEN hint_shown=1 THEN hint END AS shownHint,first_answer as firstAnswer,first_help as firstHelp,first_at as firstAt,purpose,related_id as relatedId,correction,teaching_method as teachingMethod,reflection'
const asSubject = (s: CourseRow): Subject => ({ ...s, topics: JSON.parse(s.topics), archived: !!s.archived })
const asWork = (w: Row): Work => ({
  ...w,
  teachingMethod: w.teachingMethod ?? undefined,
  reflection: w.reflection ? JSON.parse(w.reflection) : undefined,
  shownHint: w.shownHint || undefined,
  firstAt: w.firstAt ?? undefined,
  relatedId: w.relatedId ?? undefined,
  choices: w.choices ? JSON.parse(w.choices) : undefined,
  visual: w.visual ? JSON.parse(w.visual) : undefined,
  keyMatch: w.marker === 'key' && w.correct !== null ? !!w.correct : undefined,
  correct: w.correct == null || (w.marker === 'key' && w.keyOrigin !== 'built-in') ? null : !!w.correct,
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
  if (id.length > 36) return releasedQuestion(ctx, id)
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
  return {
    subjects: (subjects.results as CourseRow[]).map(asSubject),
    commitments: (commitments.results as unknown as Commitment[]).map((c) => ({ ...c, done: !!c.done })),
    work: items.map(asWork),
  }
}
export async function workspace(
  ctx: Context,
  opts: Pick<PlanInput, 'subjectId' | 'minutes' | 'topic'> = {},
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
  ensure(!opts.topic || opts.subjectId, 400, 'Include the subject ID for this topic.')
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
  const rows = await ctx.db
    .prepare(
      'SELECT ' +
        workFields +
        ' FROM work WHERE owner=? AND (? IS NULL OR subject_id=?) AND instr(lower(title||char(10)||topic||char(10)||prompt||char(10)||host||char(10)||feedback||char(10)||answer||char(10)||first_answer),?)>0 ORDER BY updated_at DESC,id LIMIT ?',
    )
    .bind(ctx.user.id, subjectId || null, subjectId || null, q, limit)
    .all<Row>()
  const matches = rows.results.map(asWork)
  if (!includePapers) return matches
  const papers = (await paperEvidence(ctx)).filter(
    (p) =>
      p.status !== 'open' &&
      (!subjectId || p.subjectId === subjectId) &&
      [p.title, p.topic, p.prompt, p.answer, p.feedback].some((field) => field.toLowerCase().includes(q)),
  )
  return matches
    .concat(papers)
    .sort((a, b) => b.updatedAt - a.updatedAt || a.id.localeCompare(b.id))
    .slice(0, limit)
}
