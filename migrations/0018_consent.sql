-- Temporary permission for lesson notes. Never store the lesson or bearer credentials here.
CREATE TABLE routine_permissions (
  owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  connection TEXT NOT NULL,
  session_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY(owner,connection)
);

-- Resuming saves must never restore an earlier permission.
CREATE TRIGGER end_routine_permissions_on_pause AFTER UPDATE OF preferences ON users
WHEN json_extract(NEW.preferences, '$.pauseSaves') = 1
BEGIN
  DELETE FROM routine_permissions WHERE owner=NEW.id;
END;
