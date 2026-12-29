-- The chats the sync job keeps, their messages as a chat opens, the CRM contact you linked a
-- chat to, and the sync's own state (when it last read, what went wrong).
CREATE TABLE IF NOT EXISTS chat (
  jid TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  is_group INTEGER NOT NULL DEFAULT 0,
  last_message_at TEXT,
  last_message_preview TEXT,
  last_sender_display TEXT,
  last_is_from_me INTEGER NOT NULL DEFAULT 0,
  needs_reply INTEGER NOT NULL DEFAULT 0,
  summary TEXT,
  assisted_at TEXT,
  filed_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_last_message_at ON chat (last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_needs_reply ON chat (needs_reply, last_message_at DESC);

CREATE TABLE IF NOT EXISTS message (
  id TEXT PRIMARY KEY,
  chat_jid TEXT NOT NULL,
  sender_jid TEXT,
  sender_display TEXT,
  is_from_me INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL DEFAULT '',
  timestamp TEXT,
  meeting_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_message_chat_ts ON message (chat_jid, timestamp ASC);

CREATE TABLE IF NOT EXISTS chat_crm_link (
  chat_jid TEXT PRIMARY KEY,
  crm_key TEXT NOT NULL,
  crm_name TEXT NOT NULL DEFAULT '',
  crm_email TEXT NOT NULL DEFAULT '',
  linked_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
