-- One short-lived subject handover per learner. No passphrase or study text here.
CREATE TABLE study_passes (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  subject_id TEXT NOT NULL,
  pass_hash TEXT NOT NULL,
  brief_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (subject_id, owner) REFERENCES subjects(id, owner) ON DELETE CASCADE
);
CREATE INDEX study_pass_expiry ON study_passes(expires_at);
