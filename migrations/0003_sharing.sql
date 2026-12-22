CREATE TABLE classrooms (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX classrooms_owner ON classrooms(owner);
CREATE TABLE shares (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guest TEXT REFERENCES users(id) ON DELETE CASCADE,
  digest TEXT UNIQUE,
  claim_until INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  scope TEXT NOT NULL CHECK(scope IN ('friend','family','tutor','class')),
  subject TEXT REFERENCES subjects(id) ON DELETE CASCADE,
  attempt TEXT REFERENCES work(id) ON DELETE CASCADE,
  room TEXT REFERENCES classrooms(id) ON DELETE CASCADE,
  snapshot TEXT NOT NULL,
  suggestion TEXT,
  CHECK(guest IS NULL OR guest <> owner)
);
CREATE INDEX shares_owner ON shares(owner);
CREATE INDEX shares_guest ON shares(guest);
CREATE INDEX shares_room ON shares(room);
CREATE TABLE assignments (
  id TEXT PRIMARY KEY,
  room TEXT NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
  topic TEXT NOT NULL,
  question TEXT NOT NULL,
  due TEXT NOT NULL
);
CREATE INDEX assignments_room ON assignments(room);
CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  assignment TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  membership TEXT NOT NULL REFERENCES shares(id) ON DELETE CASCADE,
  revision INTEGER NOT NULL,
  answer TEXT NOT NULL,
  feedback TEXT,
  UNIQUE(assignment,membership,revision)
);
CREATE INDEX submissions_member ON submissions(membership);