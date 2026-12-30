-- One opt-in, read-only connection per account. Snapshots contain a bounded
-- selection of visible metadata, never student submissions or downloaded files.
CREATE TABLE moodle_connections (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  host TEXT NOT NULL,
  secret TEXT NOT NULL,
  snapshot TEXT NOT NULL,
  checked INTEGER NOT NULL,
  failed INTEGER NOT NULL DEFAULT 0,
  next_check INTEGER NOT NULL,
  lease TEXT
);
CREATE INDEX moodle_connections_due ON moodle_connections(next_check);
