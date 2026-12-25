-- The original return belongs to its exact submission revision, never to a
-- student's course. Keep a separate, removable learner-approved practice goal.
ALTER TABLE submissions ADD COLUMN returned_by TEXT;
ALTER TABLE submissions ADD COLUMN returned_at INTEGER;

CREATE TABLE classroom_goals (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  submission TEXT NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  step TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  FOREIGN KEY (subject_id,owner) REFERENCES subjects(id,owner) ON DELETE CASCADE
);
CREATE INDEX classroom_goals_owner ON classroom_goals(owner,subject_id,approved_at DESC);
