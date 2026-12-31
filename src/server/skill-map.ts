import { z } from 'zod'
import { competency, type SkillEvidence } from '../domain/competency'
import { teach, mistakeKinds, type TeachingIntent } from '../domain/socratic'
import { topicKey } from '../domain/evidence'
import { byName } from '../domain/course'
import type { Subject } from '../domain/types'
import { ensure, type Context } from './http'
import { getSubject } from './records'
import { commitChange } from './changes'
import type { RegisterTool } from './tool'

const label = z.string().trim().min(1).max(120)
export const skillList = z
  .array(label)
  .min(1)
  .max(10)
  .refine((a) => new Set(a.map(topicKey)).size === a.length, 'Use distinct skills.')
export const intentSchema = z.enum(['learn', 'explain', 'harder', 'easier', 'review'])
type Row = {
  subject_id: string
  topic_key: string
  topic: string
  skills: string
  evidence: string
  version: number
  updated_at: number
}
function objective(s: Subject, name: string) {
  const o = byName(s, name)
  if (s.archived || o?.retired) return
  const topic = o?.label ?? s.topics.find((t) => topicKey(t) === topicKey(name))
  if (topic) return { topic, key: o ? '@' + o.id : topicKey(topic) }
}
function unpack(row?: Row): { names: string[]; history: SkillEvidence[] } {
  return row
    ? { names: JSON.parse(row.skills), history: JSON.parse(row.evidence) }
    : { names: [], history: [] }
}
async function find(ctx: Context, s: Subject, topic: string) {
  const ref = objective(s, topic)
  if (!ref) return
  const row = await ctx.db
    .prepare('SELECT * FROM skill_maps WHERE owner=? AND subject_id=? AND topic_key=?')
    .bind(ctx.user.id, s.id, ref.key)
    .first<Row>()
  return { ...ref, row: row ?? undefined }
}
export async function studentMaps(ctx: Context, subjects: Subject[]) {
  const rows = await ctx.db
    .prepare('SELECT * FROM skill_maps WHERE owner=? ORDER BY updated_at DESC')
    .bind(ctx.user.id)
    .all<Row>()
  return rows.results.flatMap((row) => {
    const s = subjects.find((x) => x.id === row.subject_id)
    const ref = s && objective(s, row.topic)
    if (!ref || ref.key !== row.topic_key) return []
    const { names, history } = unpack(row)
    return [
      {
        subjectId: row.subject_id,
        topic: ref.topic,
        version: row.version,
        updatedAt: row.updated_at,
        ...competency(names, history, ctx.now),
      },
    ]
  })
}
export async function skillPlan(
  ctx: Context,
  s: Subject | undefined,
  topic: string,
  skills?: string[],
  intent?: TeachingIntent,
) {
  const ref = s && (await find(ctx, s, topic))
  const { names, history } = unpack(ref?.row)
  const list = names.length ? names : (skills ?? [])
  return {
    topic: ref?.topic ?? topic,
    subjectId: ref ? s?.id : undefined,
    version: ref?.row?.version ?? 0,
    ...competency(list, history, ctx.now),
    next: teach(list, history, ctx.now, intent),
  }
}
const scope = {
  subjectId: z.string().uuid(),
  topic: z.string().trim().min(1).max(260),
  skills: skillList.optional(),
}
export function registerSkillTools(tool: RegisterTool, ctx: Context) {
  tool(
    'get_skill_map',
    'Before teaching, break the objective into 1–10 observable skills in prerequisite order using the learner’s material. Supply them as skills. A saved map takes precedence. Follow next and ask one question at a time. Omit subjectId for private planning.',
    z.strictObject({ ...scope, subjectId: scope.subjectId.optional(), intent: intentSchema.optional() }),
    true,
    async (input) => {
      const s = input.subjectId ? await getSubject(ctx, input.subjectId) : undefined
      ensure(!s || objective(s, input.topic), 400, 'Choose an active topic in this subject.')
      return skillPlan(ctx, s, input.topic, input.skills, input.intent)
    },
  )
  const stale = 'The skill map changed. Read get_skill_map again.'
  tool(
    'record_skill_check',
    'Only with explicit approval, record one observed skill check. Include skills on version zero. Use a short question description without the learner response. Count hints as assisted. Use mixed only for a final independent mixed assessment. Follow next.',
    z.strictObject({
      ...scope,
      version: z.number().int().nonnegative(),
      operationId: z.string().uuid(),
      confirm: z.literal(true),
      skill: label,
      question: z.string().trim().min(1).max(500),
      outcome: z.enum(['correct', 'partial', 'incorrect', 'unsure']),
      help: z.enum(['independent', 'assisted', 'unknown']),
      check: z.enum(['diagnostic', 'practice', 'recall', 'transfer', 'explain', 'mixed']),
      mistake: z.enum(mistakeKinds).optional(),
    }),
    false,
    async (input) =>
      commitChange(ctx, 'record_skill_check', 'assistant', input, stale, async () => {
        const s = await getSubject(ctx, input.subjectId)
        const ref = await find(ctx, s, input.topic)
        ensure(ref, 400, 'Choose an active topic in this subject.')
        ensure((ref.row?.version ?? 0) === input.version, 409, stale)
        const { names, history } = unpack(ref.row)
        const list = names.length ? names : (input.skills ?? [])
        const skill = list.find((n) => topicKey(n) === topicKey(input.skill))
        ensure(skill, 400, 'Include the skill in the initial map or choose an existing skill.')
        ensure(history.length < 512, 400, 'This topic has reached its check limit.')
        const { question, outcome, help, check, mistake } = input
        history.push({ at: ctx.now, skill, question, outcome, help, check, mistake })
        const guard = ' EXISTS (SELECT 1 FROM subjects WHERE id=? AND owner=? AND version=? AND archived=0)'
        const ids = [ctx.user.id, s.id, ref.key]
        const params = [s.id, ctx.user.id, s.version]
        const stmt = ref.row
          ? ctx.db
              .prepare(
                'UPDATE skill_maps SET evidence=?,version=version+1,updated_at=? WHERE owner=? AND subject_id=? AND topic_key=? AND version=? AND' +
                  guard,
              )
              .bind(JSON.stringify(history), ctx.now, ...ids, input.version, ...params)
          : ctx.db
              .prepare(
                'INSERT OR IGNORE INTO skill_maps(owner,subject_id,topic_key,topic,skills,evidence,version,updated_at) SELECT ?,?,?,?,?,?,1,? WHERE' +
                  guard,
              )
              .bind(...ids, ref.topic, JSON.stringify(list), JSON.stringify(history), ctx.now, ...params)
        return {
          batch: [stmt],
          receipt: {
            version: input.version + 1,
            savedAt: ctx.now,
            skill,
            topic: ref.topic,
            basis: 'tutor-reported',
            next: teach(list, history, ctx.now),
          },
        }
      }),
  )
}
