-- One optimistic revision per learner keeps an approved timetable, target scope
-- and its reservations together. Draft previews live only on the caller.
CREATE TABLE academic_plans (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK(version > 0),
  updated_at INTEGER NOT NULL,
  state TEXT NOT NULL
);
