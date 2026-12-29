-- What needs the human, as the gather job last read it from the apps Home uses. An item's id
-- is the record it stands for (record:<app>/<share>/<key>), or ticket:<id> for a ticket.
CREATE TABLE item (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('mail', 'invite', 'follow_up', 'issue', 'ticket')),
  lane TEXT NOT NULL DEFAULT 'today' CHECK (lane IN ('today', 'later')),
  title TEXT NOT NULL DEFAULT '',
  who TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  at TEXT,
  link TEXT,
  email TEXT,
  seen_at TEXT NOT NULL
);

CREATE INDEX item_source ON item (source);

-- What the human decided on an item: done, or remind later (back at `until`).
CREATE TABLE triage (
  id TEXT PRIMARY KEY,
  state TEXT NOT NULL CHECK (state IN ('done', 'later')),
  until TEXT,
  decided_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- The last read: last_read_at, and missing (the apps the board does not have, comma separated).
CREATE TABLE state (
  key TEXT PRIMARY KEY,
  value TEXT
);
