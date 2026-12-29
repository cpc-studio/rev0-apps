-- The CRM's own tables. Times are ISO text in UTC, such as 2026-12-16T15:30:00Z.

CREATE TABLE company (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  website TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE contact (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  title TEXT,
  company_id INTEGER REFERENCES company(id) ON DELETE SET NULL,
  last_reply_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE deal (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  contact_id INTEGER REFERENCES contact(id) ON DELETE SET NULL,
  company_id INTEGER REFERENCES company(id) ON DELETE SET NULL,
  stage TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead', 'qualified', 'proposal', 'won')),
  value REAL NOT NULL DEFAULT 0,
  last_reply_at TEXT,
  flagged_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE note (
  id INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  deal_id INTEGER REFERENCES deal(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'note' CHECK (source IN ('note', 'mail', 'call')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE draft (
  id INTEGER PRIMARY KEY,
  deal_id INTEGER REFERENCES deal(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contact(id) ON DELETE SET NULL,
  to_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'waiting', 'sent', 'declined', 'failed', 'discarded')),
  outbox_id TEXT,
  -- When the Outbox item was sent, declined or failed, and what went wrong (outbox.list).
  decided_at TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX contact_company ON contact(company_id);
CREATE INDEX deal_contact ON deal(contact_id);
CREATE INDEX deal_company ON deal(company_id);
CREATE INDEX deal_stage ON deal(stage);
CREATE INDEX note_contact ON note(contact_id, created_at);
CREATE INDEX draft_status ON draft(status);
