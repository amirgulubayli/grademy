const day = 86_400_000

// Safe to run with or without outbound delivery. No credentials or network operations.
export function checkInCleanup(db: D1Database, now: number) {
  return [
    db
      .prepare(
        'DELETE FROM checkin_dispatch WHERE id IN (SELECT id FROM checkin_dispatch WHERE expires_at<? ORDER BY expires_at LIMIT 100)',
      )
      .bind(now - 45 * day),
    db
      .prepare(
        'DELETE FROM checkin_responses WHERE rowid IN (SELECT rowid FROM checkin_responses WHERE expires_at<? ORDER BY expires_at LIMIT 100)',
      )
      .bind(now - 7 * day),
  ]
}
