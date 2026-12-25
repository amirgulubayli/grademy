-- Keep legacy topic lists readable while assigning permanent, course-scoped references.
ALTER TABLE subjects ADD COLUMN outline TEXT NOT NULL DEFAULT '[]';
ALTER TABLE subjects ADD COLUMN materials TEXT NOT NULL DEFAULT '[]';
UPDATE subjects SET outline = (
 SELECT json_group_array(json_object('id',lower(hex(randomblob(16))),'label',value,
    'module','','aliases',json('[]'),'requires',json('[]')))
 FROM json_each(subjects.topics)
);
ALTER TABLE work ADD COLUMN details TEXT;
-- Optional overrides apply to one particular piece of evidence. New attempts supersede them.
CREATE TABLE study_schedule (
 owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 settings TEXT NOT NULL DEFAULT '{}',
 version INTEGER NOT NULL DEFAULT 1
);
ALTER TABLE submissions ADD COLUMN assessment TEXT;
