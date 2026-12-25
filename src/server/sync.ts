import type { SyncStatus } from '../domain/sync'
import type { Context } from './http'
import { digest } from './identity'

// Bind the learner and evaluation time, in that order. Private study revisions
// do not change on class submissions or a teacher’s return. Check the same
// membership state in a reminder's final guarded write as on the dashboard.
// The raw value is server-only. Expose only a digest on the sync endpoint.
export const classroomCursor = `coalesce((SELECT group_concat(token,',') FROM (
  SELECT m.id||'/'||ifnull(a.id,'')||'/'||ifnull(r.revision,0)||'/'||ifnull(r.returned_at,0)||'/'||ifnull(g.id,'') token
  FROM shares m JOIN classrooms c ON m.room=c.id AND c.owner=m.owner
  LEFT JOIN assignments a ON a.room=c.id
  LEFT JOIN submissions r ON r.assignment=a.id AND r.membership=m.id
  LEFT JOIN classroom_goals g ON g.submission=r.id AND g.owner=m.guest
  WHERE m.guest=? AND m.scope='class' AND m.approved=1 AND m.expires>? AND c.archived=0
  ORDER BY m.id,a.id,r.revision
)), '')`

// Place directly after the receipt or insert, inside the same transaction. A
// rejected version or idempotent retry must not appear as a new save.
export function studyUpdate(
  ctx: Context,
  action: string,
  source: 'dashboard' | 'assistant',
  condition: 'changed' | 'import' = 'changed',
) {
  return ctx.db
    .prepare(
      `INSERT INTO study_updates(owner,revision,saved_at,source,action)
     SELECT ?,1,?,?,? WHERE ${condition === 'changed' ? 'changes()=1' : '1'}
     ON CONFLICT(owner) DO UPDATE SET revision=revision+1,saved_at=excluded.saved_at,
       source=excluded.source,action=excluded.action`,
    )
    .bind(ctx.user.id, ctx.now, source, action)
}

// This endpoint is deliberately small. Never send answers, invite identifiers,
// connection keys, tasks or subject names when checking for changes.
export async function syncStatus(ctx: Context): Promise<SyncStatus> {
  const row = await ctx.db
    .prepare(
      `SELECT coalesce(s.revision,0) AS revision,s.saved_at AS at,s.source,s.action,
      (SELECT coalesce(sum(version),0) FROM papers WHERE owner=u.id) AS paperRevision,
      coalesce((SELECT revision FROM checkin_settings WHERE owner=u.id),0) AS checkInRevision,
      ${classroomCursor} AS classroom,
      (SELECT count(*) FROM shares WHERE owner=u.id AND guest IS NOT NULL
        AND approved=0 AND claim_until>? AND expires>?) AS awaitingApproval
     FROM (SELECT ? AS id) u LEFT JOIN study_updates s ON s.owner=u.id`,
    )
    .bind(ctx.user.id, ctx.now, ctx.now, ctx.now, ctx.user.id)
    .first<{
      revision: number
      at: number | null
      source: 'dashboard' | 'assistant'
      action: string
      paperRevision: number
      checkInRevision: number
      classroom: string
      awaitingApproval: number
    }>()
  if (!row) throw Error('Unable to read study status')
  return {
    revision: row.revision,
    profileVersion: ctx.user.version,
    paperRevision: row.paperRevision,
    checkInRevision: row.checkInRevision,
    ...(row.classroom && { classroomRevision: await digest(row.classroom) }),
    awaitingApproval: row.awaitingApproval,
    checkedAt: ctx.now,
    lastStudySave: row.at === null ? null : { at: row.at, source: row.source, action: row.action },
  }
}
