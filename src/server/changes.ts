import { ensure, type Context } from './http'
import { digest } from './identity'
import { studyUpdate } from './sync'

// Only the first successful write advances the cursor. Replaying after a lost
// response returns the same receipt even if a later edit has already landed.
export async function commitChange<T extends { version: number; savedAt: number }>(
  ctx: Context,
  action: string,
  via: 'assistant' | 'dashboard',
  input: { operationId: string },
  stale: string,
  prepare: () => Promise<{ batch: D1PreparedStatement[]; receipt: T }>,
) {
  const { db, user, now } = ctx
  const op = input.operationId
  const fingerprint = await digest(JSON.stringify([action, via, input]))
  const prior = async () => {
    const r = await db
      .prepare('SELECT fingerprint,result FROM receipts WHERE owner=? AND operation_id=?')
      .bind(user.id, op)
      .first<{ fingerprint: string; result: string }>()
    ensure(!r || r.fingerprint === fingerprint, 409, 'This change identifier has already been used.')
    return r ? (JSON.parse(r.result) as T) : null
  }
  const priorResult = await prior()
  if (priorResult) return priorResult
  try {
    const { batch, receipt } = await prepare()
    // A missed optimistic write must roll the transaction back. The receipt's
    // NOT NULL constraint covers every preceding statement chained by changes().
    batch.push(
      db
        .prepare(
          'INSERT INTO receipts(owner,operation_id,fingerprint,result,created_at) VALUES(?,?,?,CASE WHEN changes()=1 THEN ? END,?)',
        )
        .bind(user.id, op, fingerprint, JSON.stringify(receipt), now),
      studyUpdate(ctx, action, via),
    )
    await db.batch(batch)
    return receipt
  } catch (err) {
    const raced = await prior()
    if (raced) return raced
    if (String(err).includes('receipts.result')) ensure(false, 409, stale)
    throw err
  }
}
