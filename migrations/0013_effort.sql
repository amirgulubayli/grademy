-- One optimistic cursor per learner serialises timers, manual reports and edits.
-- A booking has no entry here. Device intervals are measured on the server.
CREATE TABLE effort_state (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  timer TEXT
);
CREATE TABLE effort_entries (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  ended_at INTEGER NOT NULL,
  entry TEXT NOT NULL,
  PRIMARY KEY(owner,id),
  FOREIGN KEY(subject_id,owner) REFERENCES subjects(id,owner) ON DELETE CASCADE
);
CREATE INDEX effort_recent ON effort_entries(owner,ended_at DESC);
