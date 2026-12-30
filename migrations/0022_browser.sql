CREATE TABLE browser_links (
 owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 session TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
 credential TEXT NOT NULL UNIQUE,
 observed INTEGER NOT NULL DEFAULT 0,
 courses TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX browser_links_observed ON browser_links(observed);
