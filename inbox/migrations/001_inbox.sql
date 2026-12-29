CREATE TABLE thread (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  from_name TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  last_at TEXT,
  unread INTEGER NOT NULL DEFAULT 0 CHECK (unread IN (0, 1)),
  message_id TEXT,
  message_count INTEGER NOT NULL DEFAULT 1,
  url TEXT,
  filed_at TEXT,
  synced_at TEXT
);

CREATE INDEX thread_last_at ON thread (last_at DESC);

CREATE TABLE state (
  key TEXT PRIMARY KEY,
  value TEXT
);
