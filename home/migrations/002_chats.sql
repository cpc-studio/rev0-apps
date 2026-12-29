-- WhatsApp chats waiting for a reply join the list (source 'chat'). The item table is what the
-- gather job last read, so it is made again with the new source allowed and the next read
-- fills it; the human's decisions (triage) stay.
DROP TABLE item;

CREATE TABLE item (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('mail', 'invite', 'follow_up', 'issue', 'chat', 'ticket')),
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
