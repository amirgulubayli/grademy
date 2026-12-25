import { z } from 'zod'
import { topicKey } from '../domain/evidence'
import type { Assignment, ClassReview, Link, Room, Submission } from '../domain/sharing'
import { commitChange } from './changes'
import { operationId, subjectId } from './contracts'
import { ensure, id, type Context } from './http'
import { string, version } from './identity'
import { getSubject } from './records'

// Only data already visible to the teacher enters this computation. A returned
// attempt is history as soon as a newer answer arrives, even if still unmarked.
export function classReviews(
  rooms: Room[],
  links: Link[],
  tasks: Assignment[],
  rows: Submission[],
): ClassReview[] {
  const classes = new Map(rooms.filter((r) => !r.archived).map((r) => [r.id, new Set<string>()]))
  for (const link of links)
    if (link.mine && link.approved && link.scope === 'class' && link.room)
      classes.get(link.room)?.add(link.id)
  const assignments = new Map(
    tasks
      .filter((t) => classes.has(t.room))
      .map((t) => [
        t.id,
        {
          members: classes.get(t.room)!,
          latest: new Map<string, Submission>(),
        },
      ]),
  )
  for (const row of rows) {
    const task = assignments.get(row.assignment)
    if (!task?.members.has(row.membership)) continue
    const previous = task.latest.get(row.membership)
    if (!previous || previous.revision < row.revision) task.latest.set(row.membership, row)
  }
  return Array.from(assignments, ([assignment, { members, latest }]) => {
    let reviewed = 0
    const groups = new Map<string, ClassReview['criteria'][number]>()
    for (const answer of latest.values()) {
      if (answer.feedback === null) continue
      reviewed++
      const verdict = answer.assessment
      if (!verdict) continue
      const key = topicKey(verdict.criterion)
      const group = groups.get(key) ?? { criterion: verdict.criterion, met: 0, revise: 0, unclear: 0 }
      if (verdict.decision === 'met') group.met++
      else if (verdict.decision === 'revise') group.revise++
      else group.unclear++
      groups.set(key, group)
    }
    return {
      assignment,
      members: members.size,
      submitted: latest.size,
      reviewed,
      missing: members.size - latest.size,
      awaiting: latest.size - reviewed,
      criteria: [...groups.values()].sort(
        (a, b) => b.revise - a.revise || a.criterion.localeCompare(b.criterion),
      ),
    }
  })
}

export const useReturn = z.object({
  action: z.literal('use_return'),
  actor: subjectId,
  operationId,
  confirm: z.literal(true),
  submission: subjectId,
  subjectId,
  subjectVersion: version,
  topic: string(160),
  step: string(240).refine((v) => !/[\u0000-\u001f]/u.test(v), 'Use a single line for your next step.'),
})
export const removeReturn = z.object({
  action: z.literal('remove_return'),
  actor: subjectId,
  operationId,
  confirm: z.literal(true),
  id: subjectId,
})

const available = `JOIN shares g ON g.id=r.membership AND g.scope='class'
  JOIN assignments a ON a.id=r.assignment AND a.room=g.room
  JOIN classrooms c ON c.id=a.room AND c.owner=g.owner AND c.archived=0`
const approved = `g.approved=1 AND g.expires>? AND r.feedback IS NOT NULL`

// Recheck recipient, membership and source on every read, including MCP reads.
// A goal does not contain a copy of the student's answer, review or class.
export function classroomGoals(ctx: Context) {
  return ctx.db
    .prepare(
      `SELECT p.id,p.subject_id AS subjectId,p.submission,r.revision,p.topic,p.step,p.approved_at AS approvedAt
   FROM classroom_goals p JOIN submissions r ON r.id=p.submission ${available}
   JOIN subjects s ON s.id=p.subject_id AND s.owner=p.owner AND s.archived=0
   WHERE p.owner=? AND g.guest=p.owner AND ${approved}
   ORDER BY p.approved_at DESC,p.rowid DESC`,
    )
    .bind(ctx.user.id, ctx.now)
}

const unavailable = 'This review or course changed. Refresh Sharing before picking a next step.'
export function changeClassroomGoal(
  ctx: Context,
  input: z.infer<typeof useReturn> | z.infer<typeof removeReturn>,
) {
  const owner = ctx.user.id
  ensure(input.actor === owner, 409, 'Account changed. Refresh Sharing first.')
  return commitChange(ctx, input.action, 'dashboard', input, unavailable, async () => {
    if (input.action === 'remove_return') {
      const statement = ctx.db
        .prepare('DELETE FROM classroom_goals WHERE owner=? AND id=?')
        .bind(owner, input.id)
      return { batch: [statement], receipt: { id: input.id, version: 2, savedAt: ctx.now } }
    }
    const subject = await getSubject(ctx, input.subjectId)
    ensure(!subject.archived && subject.version === input.subjectVersion, 409, unavailable)
    const topic = (subject.topics.length ? subject.topics : [subject.name]).find(
      (t) => topicKey(t) === topicKey(input.topic),
    )
    ensure(topic, 400, 'Choose a topic in your selected subject.')
    const goalId = id()
    const statement = ctx.db
      .prepare(
        `INSERT OR IGNORE INTO classroom_goals(id,owner,subject_id,submission,topic,step,approved_at)
      SELECT ?,g.guest,s.id,r.id,?,?,? FROM submissions r ${available}
      JOIN subjects s ON s.owner=g.guest AND s.id=? AND s.version=? AND s.archived=0
      WHERE g.guest=? AND r.id=? AND ${approved}
      AND NOT EXISTS(SELECT 1 FROM papers WHERE owner=g.guest AND started IS NOT NULL AND sealed IS NULL AND deadline>?)`,
      )
      .bind(
        goalId,
        topic,
        input.step,
        ctx.now,
        subject.id,
        subject.version,
        owner,
        input.submission,
        ctx.now,
        ctx.now,
      )
    return { batch: [statement], receipt: { id: goalId, version: 1, savedAt: ctx.now } }
  })
}
