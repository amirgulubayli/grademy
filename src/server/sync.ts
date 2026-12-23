import type { SyncStatus } from '../domain/sync'
import type { Context } from './http'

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
      (SELECT count(*) FROM shares WHERE owner=u.id AND guest IS NOT NULL
        AND approved=0 AND claim_until>? AND expires>?) AS awaitingApproval
     FROM (SELECT ? AS id) u LEFT JOIN study_updates s ON s.owner=u.id`,
    )
    .bind(ctx.now, ctx.now, ctx.user.id)
    .first<{
      revision: number
      at: number | null
      source: 'dashboard' | 'assistant'
      action: string
      paperRevision: number
      awaitingApproval: number
    }>()
  if (!row) throw Error('Unable to read study status')
  return {
    revision: row.revision,
    profileVersion: ctx.user.version,
    paperRevision: row.paperRevision,
    awaitingApproval: row.awaitingApproval,
    checkedAt: ctx.now,
    lastStudySave: row.at === null ? null : { at: row.at, source: row.source, action: row.action },
  }
}
