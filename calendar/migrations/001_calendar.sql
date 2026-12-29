-- The week read through the calendar role, replaced window by window by the sync job.
CREATE TABLE event (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  start_at TEXT NOT NULL,
  end_at TEXT,
  all_day INTEGER NOT NULL DEFAULT 0,
  location TEXT,
  description TEXT,
  attendees TEXT NOT NULL DEFAULT '[]',
  organizer TEXT,
  url TEXT,
  synced_at TEXT
);

CREATE INDEX event_start ON event (start_at);

-- The last read: last_run, last_ok, last_count and last_error.
CREATE TABLE state (
  key TEXT PRIMARY KEY,
  value TEXT
);
