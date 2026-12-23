-- Only the most recent study change is kept. Older grants stay count-only.
CREATE TABLE study_updates (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  saved_at INTEGER NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('assistant','dashboard')),
  action TEXT NOT NULL
);
ALTER TABLE shares ADD COLUMN weekly INTEGER NOT NULL DEFAULT 0 CHECK(weekly IN (0,1));
-- A fresh reference binds the recipient to one request, without exposing their account ID.
ALTER TABLE shares ADD COLUMN request_id TEXT;
