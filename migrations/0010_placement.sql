-- An optional starting point and a class position belong to the learner.
-- Results and drafts remain in work. No ability or permission is backfilled.
CREATE TABLE study_placements (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  settings TEXT NOT NULL CHECK(json_valid(settings)),
  version INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (owner,subject_id),
  FOREIGN KEY (subject_id,owner) REFERENCES subjects(id,owner) ON DELETE CASCADE
);
