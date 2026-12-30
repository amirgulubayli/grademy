CREATE TABLE moodle_calendar (
 owner TEXT NOT NULL, feed TEXT NOT NULL, due INTEGER NOT NULL,
 refreshed INTEGER, failed INTEGER, deadlines TEXT NOT NULL DEFAULT '[]',
 PRIMARY KEY(owner,feed),
 FOREIGN KEY(owner,feed) REFERENCES calendar_feeds(owner,id) ON DELETE CASCADE
);
CREATE INDEX moodle_calendar_due ON moodle_calendar(due);
