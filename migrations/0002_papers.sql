CREATE TABLE papers (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL,
  blueprint TEXT NOT NULL,
  created INTEGER NOT NULL,
  started INTEGER,
  deadline INTEGER,
  sealed INTEGER,
  draft TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(owner, operation_id)
);
CREATE INDEX paper_history ON papers(owner, created DESC);
CREATE INDEX paper_subject ON papers(subject_id);
