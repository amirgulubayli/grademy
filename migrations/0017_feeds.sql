-- The private subscription URL is encrypted with an instance secret held outside D1.
-- Neither calendar responses nor pending review tickets are stored in this table.
CREATE TABLE calendar_feeds (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('Moodle','University')),
  host TEXT NOT NULL,
  secret TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  auto INTEGER NOT NULL DEFAULT 0 CHECK(auto IN (0,1)),
  checked INTEGER NOT NULL,
  PRIMARY KEY(owner,id),
  UNIQUE(owner,fingerprint)
);
