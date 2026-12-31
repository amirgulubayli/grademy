CREATE TABLE skill_maps (
 owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
 topic_key TEXT NOT NULL,
 topic TEXT NOT NULL,
 skills TEXT NOT NULL,
 evidence TEXT NOT NULL,
 version INTEGER NOT NULL,
 updated_at INTEGER NOT NULL,
 PRIMARY KEY(owner,subject_id,topic_key)
);
CREATE INDEX skill_latest ON skill_maps(owner,updated_at DESC);
