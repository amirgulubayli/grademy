-- All timestamps are milliseconds since 1970 UTC. Deadlines are local calendar days.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'Learner',
  role TEXT NOT NULL DEFAULT 'student',
  timezone TEXT NOT NULL DEFAULT 'UTC',
  preferences TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  recovery_hash TEXT UNIQUE,
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_owner ON sessions(owner);
CREATE INDEX sessions_expiry ON sessions(expires_at);
CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  transports TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_owner ON passkeys(owner);
CREATE TABLE challenges (
  token_hash TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  purpose TEXT NOT NULL,
  owner TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX challenges_expiry ON challenges(expires_at);
CREATE TABLE subjects (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  goal TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  topics TEXT NOT NULL DEFAULT '[]',
  colour INTEGER NOT NULL DEFAULT 0,
  deadline TEXT NOT NULL DEFAULT '',
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE (id,owner)
);
CREATE UNIQUE INDEX subject_names ON subjects(owner, name COLLATE NOCASE) WHERE archived=0;
CREATE TABLE commitments (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  minutes INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  FOREIGN KEY (subject_id,owner) REFERENCES subjects(id,owner) ON DELETE CASCADE
);
CREATE INDEX commitments_by_day ON commitments(owner,date);
CREATE TABLE work (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject_id TEXT NOT NULL,
  topic TEXT NOT NULL,
  title TEXT NOT NULL,
  kind TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'practice',
  host TEXT NOT NULL DEFAULT 'grademy',
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT '',
  minutes INTEGER NOT NULL DEFAULT 0,
  time_kind TEXT NOT NULL DEFAULT 'reported',
  help TEXT NOT NULL DEFAULT 'unknown',
  status TEXT NOT NULL DEFAULT 'open',
  correct INTEGER,
  marker TEXT NOT NULL DEFAULT 'pending',
  prompt TEXT NOT NULL DEFAULT '',
  answer TEXT NOT NULL DEFAULT '',
  feedback TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  choices TEXT,
  visual TEXT,
  next TEXT NOT NULL DEFAULT '',
  answer_key TEXT,
  explanation TEXT,
  hint TEXT,
  hint_shown INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (subject_id,owner) REFERENCES subjects(id,owner) ON DELETE CASCADE
);
CREATE INDEX work_recent ON work(owner,updated_at DESC);
CREATE INDEX work_by_subject ON work(owner,subject_id,updated_at DESC);
CREATE TABLE receipts (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  result TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(owner,operation_id)
);
CREATE TABLE oauth_store (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  expires INTEGER,
  metadata TEXT
);
CREATE INDEX oauth_expiry ON oauth_store(expires);
CREATE TABLE limits (
  bucket TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX limits_expiry ON limits(expires);
CREATE TABLE counters (
  week TEXT NOT NULL,
  event TEXT NOT NULL,
  total INTEGER NOT NULL,
  PRIMARY KEY(week,event)
);
CREATE TABLE access_keys (
  token_hash TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  can_write INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_used INTEGER,
  id TEXT NOT NULL UNIQUE
);
CREATE INDEX key_by_owner ON access_keys(owner);
