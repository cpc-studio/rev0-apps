-- The meetings the sync filed on their CRM contact, once each: the event table is
-- replaced window by window, so what was filed is kept apart.
CREATE TABLE filed (
  event_id TEXT PRIMARY KEY,
  contact_key TEXT,
  filed_at TEXT NOT NULL
);
