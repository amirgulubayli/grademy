-- A topic is optional for general assignments. Old keys have no reliable provenance.
ALTER TABLE commitments ADD COLUMN topic TEXT NOT NULL DEFAULT '';
ALTER TABLE work ADD COLUMN key_origin TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE work ADD COLUMN first_answer TEXT NOT NULL DEFAULT '';
ALTER TABLE work ADD COLUMN first_help TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE work ADD COLUMN first_at INTEGER;
ALTER TABLE work ADD COLUMN purpose TEXT NOT NULL DEFAULT 'practice';
ALTER TABLE work ADD COLUMN related_id TEXT;
ALTER TABLE work ADD COLUMN correction TEXT NOT NULL DEFAULT '';
ALTER TABLE papers ADD COLUMN key_origin TEXT NOT NULL DEFAULT 'legacy';
CREATE INDEX work_open_by_subject ON work(owner,subject_id,updated_at DESC) WHERE status='open';
CREATE INDEX work_followup ON work(owner,related_id) WHERE related_id IS NOT NULL;

-- Show only the latest successful context read and save per connection.
CREATE TABLE connection_status (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection TEXT NOT NULL,
  read_at INTEGER NOT NULL DEFAULT 0,
  saved_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(owner,connection)
);
CREATE INDEX connection_status_expiry ON connection_status(max(read_at,saved_at));
