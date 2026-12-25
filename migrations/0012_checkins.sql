-- Study evidence and delivery are independent. A scheduled time never adds minutes.
CREATE TABLE checkin_settings (
  owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  rule TEXT NOT NULL,
  timezone TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  schedule_version INTEGER NOT NULL DEFAULT 0,
  pause_until TEXT,
  skip_day TEXT,
  last_response INTEGER NOT NULL DEFAULT 0,
  agenda_version INTEGER NOT NULL DEFAULT 0,
  refill_at INTEGER,
  template TEXT
);
CREATE INDEX checkin_refill ON checkin_settings(refill_at) WHERE refill_at IS NOT NULL;
CREATE INDEX checkin_agenda_changes ON academic_plans(updated_at);

-- The browser session is the upper bound on device consent. Switching accounts,
-- signing out and revoking sessions all remove the destination via this FK.
CREATE TABLE checkin_devices (
  owner TEXT PRIMARY KEY REFERENCES checkin_settings(owner) ON DELETE CASCADE,
  installation TEXT NOT NULL UNIQUE,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  endpoint_hash TEXT NOT NULL UNIQUE,
  subscription TEXT NOT NULL,
  origin TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX checkin_device_session ON checkin_devices(session_hash);

CREATE TABLE checkin_responses (
  owner TEXT NOT NULL REFERENCES checkin_settings(owner) ON DELETE CASCADE,
  occurrence TEXT NOT NULL,
  action TEXT NOT NULL,
  responded_at INTEGER NOT NULL,
  snooze_until INTEGER,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (owner,occurrence)
);
CREATE INDEX checkin_response_expiry ON checkin_responses(expires_at);

-- A delivery row references an opaque occurrence, never raw work, an answer or a key.
-- generation 0 is routine, 1 is a single requested snooze, 2 is a deliberate test.
CREATE TABLE checkin_dispatch (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES checkin_settings(owner) ON DELETE CASCADE,
  installation TEXT NOT NULL,
  schedule_version INTEGER NOT NULL,
  local_day TEXT NOT NULL,
  occurrence TEXT NOT NULL,
  generation INTEGER NOT NULL,
  due_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending',
  ready_at INTEGER,
  lease TEXT,
  handled_at INTEGER,
  prompt TEXT,
  response_deadline INTEGER,
  UNIQUE(owner,installation,schedule_version,occurrence,generation)
);
CREATE INDEX checkin_dispatch_due ON checkin_dispatch(ready_at) WHERE ready_at IS NOT NULL;
CREATE INDEX checkin_dispatch_owner ON checkin_dispatch(owner,handled_at);
CREATE INDEX checkin_dispatch_expiry ON checkin_dispatch(expires_at);
CREATE INDEX checkin_pending_expiry ON checkin_dispatch(expires_at) WHERE state IN ('pending','leased');
CREATE UNIQUE INDEX checkin_daily_budget ON checkin_dispatch(owner,local_day,generation)
  WHERE generation IN (0,1) AND state IN ('sending','accepted','ambiguous');
