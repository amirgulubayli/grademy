-- The sign-in provider verifies each Google identity. Study data stays in this database.
CREATE TABLE google_signins (
  subject_hash TEXT PRIMARY KEY NOT NULL,
  owner TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
