CREATE TABLE room (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 80 AND id NOT GLOB '*[^a-z0-9-]*'),
  title TEXT NOT NULL,
  with_name TEXT,
  with_email TEXT,
  lead_key TEXT,
  starts_at TEXT,
  secret TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX room_starts_at ON room (starts_at);

CREATE TABLE call_note (
  id INTEGER PRIMARY KEY,
  room_id TEXT NOT NULL UNIQUE REFERENCES room (id) ON DELETE CASCADE,
  notes TEXT NOT NULL DEFAULT '',
  next_steps TEXT NOT NULL DEFAULT '[]',
  filed_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
