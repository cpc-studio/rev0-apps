CREATE TABLE issue (
  id TEXT PRIMARY KEY,
  number TEXT,
  title TEXT NOT NULL DEFAULT '',
  url TEXT,
  project TEXT,
  state TEXT,
  labels TEXT NOT NULL DEFAULT '[]',
  updated_at TEXT,
  synced_at TEXT
);

CREATE INDEX issue_project ON issue (project, updated_at);

CREATE TABLE proposal (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'waiting', 'dismissed')),
  outbox_id TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE state (
  key TEXT PRIMARY KEY,
  value TEXT
);
