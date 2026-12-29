-- One person across mail, WhatsApp and the calendar: a contact has several emails
-- and phone numbers. contact.email and contact.phone stay the main ones; every address,
-- the main ones too, is a row here, kept as typed (the page compares them in one normal
-- form, kit.people). The triggers keep the main rows equal to the contact's own columns,
-- whoever writes them (the form, a job, an agent's Update).

CREATE TABLE contact_address (
  id INTEGER PRIMARY KEY,
  contact_id INTEGER NOT NULL REFERENCES contact(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('email', 'phone')),
  value TEXT NOT NULL,
  main INTEGER NOT NULL DEFAULT 0 CHECK (main IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE UNIQUE INDEX contact_address_once ON contact_address (contact_id, kind, value COLLATE NOCASE);
CREATE INDEX contact_address_value ON contact_address (kind, value COLLATE NOCASE);

-- The people "Not a contact" left out of "People you talk to", never suggested again: key is
-- "email:<address>" or "phone:<number in its normal form>".
CREATE TABLE person_dismissed (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  dismissed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- The contacts' email and phone carried over as their main ones.
INSERT INTO contact_address (contact_id, kind, value, main, created_at)
  SELECT id, 'email', trim(email), 1, created_at FROM contact WHERE trim(coalesce(email, '')) != '';
INSERT INTO contact_address (contact_id, kind, value, main, created_at)
  SELECT id, 'phone', trim(phone), 1, created_at FROM contact WHERE trim(coalesce(phone, '')) != '';

CREATE TRIGGER contact_main_added AFTER INSERT ON contact
BEGIN
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT NEW.id, 'email', trim(NEW.email), 1 WHERE trim(coalesce(NEW.email, '')) != '';
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT NEW.id, 'phone', trim(NEW.phone), 1 WHERE trim(coalesce(NEW.phone, '')) != '';
END;

-- A new main email replaces the old main one; one the contact had already becomes the main.
CREATE TRIGGER contact_main_email AFTER UPDATE OF email ON contact
  WHEN coalesce(OLD.email, '') IS NOT coalesce(NEW.email, '')
BEGIN
  DELETE FROM contact_address WHERE contact_id = NEW.id AND kind = 'email' AND main = 1;
  UPDATE contact_address SET main = 1
    WHERE contact_id = NEW.id AND kind = 'email' AND value = trim(NEW.email) COLLATE NOCASE;
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT NEW.id, 'email', trim(NEW.email), 1 WHERE trim(coalesce(NEW.email, '')) != '';
END;

CREATE TRIGGER contact_main_phone AFTER UPDATE OF phone ON contact
  WHEN coalesce(OLD.phone, '') IS NOT coalesce(NEW.phone, '')
BEGIN
  DELETE FROM contact_address WHERE contact_id = NEW.id AND kind = 'phone' AND main = 1;
  UPDATE contact_address SET main = 1
    WHERE contact_id = NEW.id AND kind = 'phone' AND value = trim(NEW.phone) COLLATE NOCASE;
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT NEW.id, 'phone', trim(NEW.phone), 1 WHERE trim(coalesce(NEW.phone, '')) != '';
END;

-- A contact's addresses go with it (the app's database does not enforce foreign keys).
CREATE TRIGGER contact_gone AFTER DELETE ON contact
BEGIN
  DELETE FROM contact_address WHERE contact_id = OLD.id;
END;
