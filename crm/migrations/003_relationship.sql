-- The relationship timeline: a note may come from a chat or a meeting too, and
-- keeps the record it came from (record:<app>/<share>/<key>, such as the Inbox thread it
-- files), so the contact's page opens it. SQLite cannot widen a CHECK in place: the table
-- is made again with its rows.

CREATE TABLE note_next (
  id INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  deal_id INTEGER REFERENCES deal(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'note' CHECK (source IN ('note', 'mail', 'call', 'chat', 'meeting')),
  record TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

INSERT INTO note_next (id, contact_id, deal_id, text, source, created_at)
  SELECT id, contact_id, deal_id, text, source, created_at FROM note;

DROP TABLE note;
ALTER TABLE note_next RENAME TO note;
CREATE INDEX note_contact ON note(contact_id, created_at);
