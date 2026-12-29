-- What the CRM must never get wrong: a name found with or without its accents, a
-- number that is never given again, a change that says who made it, a deal that waits by one
-- clock, a mail that leaves once, and a person who is gone from every table. Nothing is
-- made again: new columns, small tables, triggers and a view.

-- ---------- a text folded for search ----------
-- `folded` is the text a search reads: small letters, no accents (fold), a phone number its
-- digits alone. No index can hold fold(), so the column is written with the row: by the
-- triggers below where the text is plain, else left empty until the app writes it, which it
-- does with each change of its own. The name comes first, so it is the order of a list too.

ALTER TABLE contact ADD COLUMN folded TEXT;
ALTER TABLE company ADD COLUMN folded TEXT;
ALTER TABLE deal ADD COLUMN folded TEXT;
ALTER TABLE contact_address ADD COLUMN folded TEXT;

UPDATE contact SET folded = fold(name || char(31) || coalesce(email, '') || char(31) || coalesce(title, ''));
UPDATE company SET folded = fold(name || char(31) || coalesce(website, ''));
UPDATE deal SET folded = fold(title);
UPDATE contact_address SET folded = fold(value) WHERE kind = 'email';
UPDATE contact_address SET folded =
  replace(replace(replace(replace(replace(replace(replace(replace(replace(value,
    ' ', ''), char(160), ''), char(8239), ''), '-', ''), '.', ''), '/', ''), '(', ''), ')', ''), '+', '')
  WHERE kind = 'phone';

CREATE INDEX contact_order ON contact (folded, id);
CREATE INDEX company_order ON company (folded, id);
CREATE INDEX deal_moved ON deal (stage, updated_at);
CREATE INDEX contact_unfolded ON contact (id) WHERE folded IS NULL;
CREATE INDEX company_unfolded ON company (id) WHERE folded IS NULL;
CREATE INDEX deal_unfolded ON deal (id) WHERE folded IS NULL;
CREATE INDEX contact_address_unfolded ON contact_address (id) WHERE folded IS NULL;

CREATE TRIGGER contact_address_added AFTER INSERT ON contact_address
BEGIN
  UPDATE contact_address SET folded = CASE
      WHEN kind = 'phone' THEN
        replace(replace(replace(replace(replace(replace(replace(replace(replace(value,
          ' ', ''), char(160), ''), char(8239), ''), '-', ''), '.', ''), '/', ''), '(', ''), ')', ''), '+', '')
      WHEN value NOT GLOB '*[^ -~]*' THEN lower(value) END
    WHERE id = NEW.id;
END;

CREATE TRIGGER contact_address_corrected AFTER UPDATE OF value ON contact_address
BEGIN
  UPDATE contact_address SET folded = CASE
      WHEN kind = 'phone' THEN
        replace(replace(replace(replace(replace(replace(replace(replace(replace(value,
          ' ', ''), char(160), ''), char(8239), ''), '-', ''), '.', ''), '/', ''), '(', ''), ')', ''), '+', '')
      WHEN value NOT GLOB '*[^ -~]*' THEN lower(value) END
    WHERE id = NEW.id;
END;

-- ---------- a number is never given again ----------
-- The highest number each kind ever had. A new row takes the next one, also after the last
-- row was deleted, so an old link (record:crm/leads/12) never opens somebody else.

CREATE TABLE number_state (what TEXT PRIMARY KEY, n INTEGER NOT NULL);
INSERT INTO number_state (what, n) SELECT 'contact', coalesce(max(id), 0) FROM contact;
INSERT INTO number_state (what, n) SELECT 'company', coalesce(max(id), 0) FROM company;
INSERT INTO number_state (what, n) SELECT 'deal', coalesce(max(id), 0) FROM deal;

-- The main email and phone of a new contact become its rows once it has its own number.
DROP TRIGGER contact_main_added;
CREATE TRIGGER contact_added AFTER INSERT ON contact
BEGIN
  UPDATE contact SET id = (SELECT n + 1 FROM number_state WHERE what = 'contact')
    WHERE id = NEW.id AND NEW.id <= (SELECT n FROM number_state WHERE what = 'contact')
      AND NOT EXISTS (SELECT 1 FROM contact WHERE id > NEW.id);
  UPDATE number_state SET n = max(n, (SELECT max(id) FROM contact)) WHERE what = 'contact';
  UPDATE contact SET folded =
      lower(name || char(31) || coalesce(email, '') || char(31) || coalesce(title, ''))
    WHERE id IN (NEW.id, (SELECT n FROM number_state WHERE what = 'contact')) AND folded IS NULL
      AND name || coalesce(email, '') || coalesce(title, '') NOT GLOB '*[^ -~]*';
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT id, 'email', trim(email), 1 FROM contact
    WHERE id IN (NEW.id, (SELECT n FROM number_state WHERE what = 'contact')) AND trim(coalesce(email, '')) != '';
  INSERT OR IGNORE INTO contact_address (contact_id, kind, value, main)
    SELECT id, 'phone', trim(phone), 1 FROM contact
    WHERE id IN (NEW.id, (SELECT n FROM number_state WHERE what = 'contact')) AND trim(coalesce(phone, '')) != '';
END;

CREATE TRIGGER company_added AFTER INSERT ON company
BEGIN
  UPDATE company SET id = (SELECT n + 1 FROM number_state WHERE what = 'company')
    WHERE id = NEW.id AND NEW.id <= (SELECT n FROM number_state WHERE what = 'company')
      AND NOT EXISTS (SELECT 1 FROM company WHERE id > NEW.id);
  UPDATE number_state SET n = max(n, (SELECT max(id) FROM company)) WHERE what = 'company';
  UPDATE company SET folded = lower(name || char(31) || coalesce(website, ''))
    WHERE id IN (NEW.id, (SELECT n FROM number_state WHERE what = 'company')) AND folded IS NULL
      AND name || coalesce(website, '') NOT GLOB '*[^ -~]*';
END;

CREATE TRIGGER deal_added AFTER INSERT ON deal
BEGIN
  UPDATE deal SET id = (SELECT n + 1 FROM number_state WHERE what = 'deal')
    WHERE id = NEW.id AND NEW.id <= (SELECT n FROM number_state WHERE what = 'deal')
      AND NOT EXISTS (SELECT 1 FROM deal WHERE id > NEW.id);
  UPDATE number_state SET n = max(n, (SELECT max(id) FROM deal)) WHERE what = 'deal';
  UPDATE deal SET folded = lower(title)
    WHERE id IN (NEW.id, (SELECT n FROM number_state WHERE what = 'deal')) AND folded IS NULL
      AND title NOT GLOB '*[^ -~]*';
END;

-- ---------- who changed a field, and when ----------
-- The last change of each field, for the form that finds one made since it opened: never what
-- it said before. `who` is written by whoever made it ('page' or 'agent'), empty otherwise.

CREATE TABLE change_log (
  what TEXT NOT NULL,
  id INTEGER NOT NULL,
  field TEXT NOT NULL,
  who TEXT NOT NULL DEFAULT '',
  at TEXT NOT NULL,
  PRIMARY KEY (what, id, field)
);

CREATE TRIGGER contact_changed AFTER UPDATE OF name, email, phone, title, company_id ON contact
BEGIN
  DELETE FROM change_log WHERE what = 'contact' AND id = NEW.id AND (
    (field = 'name' AND OLD.name IS NOT NEW.name) OR (field = 'email' AND OLD.email IS NOT NEW.email)
    OR (field = 'phone' AND OLD.phone IS NOT NEW.phone) OR (field = 'title' AND OLD.title IS NOT NEW.title)
    OR (field = 'company_id' AND OLD.company_id IS NOT NEW.company_id));
  INSERT OR IGNORE INTO change_log (what, id, field, at)
    SELECT 'contact', NEW.id, 'name', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.name IS NOT NEW.name
    UNION ALL SELECT 'contact', NEW.id, 'email', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.email IS NOT NEW.email
    UNION ALL SELECT 'contact', NEW.id, 'phone', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.phone IS NOT NEW.phone
    UNION ALL SELECT 'contact', NEW.id, 'title', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.title IS NOT NEW.title
    UNION ALL SELECT 'contact', NEW.id, 'company_id', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.company_id IS NOT NEW.company_id;
  UPDATE contact SET folded = CASE WHEN name || coalesce(email, '') || coalesce(title, '') NOT GLOB '*[^ -~]*'
      THEN lower(name || char(31) || coalesce(email, '') || char(31) || coalesce(title, '')) END
    WHERE id = NEW.id AND (OLD.name IS NOT NEW.name OR OLD.email IS NOT NEW.email OR OLD.title IS NOT NEW.title);
END;

CREATE TRIGGER company_changed AFTER UPDATE OF name, website, notes ON company
BEGIN
  DELETE FROM change_log WHERE what = 'company' AND id = NEW.id AND (
    (field = 'name' AND OLD.name IS NOT NEW.name) OR (field = 'website' AND OLD.website IS NOT NEW.website)
    OR (field = 'notes' AND OLD.notes IS NOT NEW.notes));
  INSERT OR IGNORE INTO change_log (what, id, field, at)
    SELECT 'company', NEW.id, 'name', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.name IS NOT NEW.name
    UNION ALL SELECT 'company', NEW.id, 'website', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.website IS NOT NEW.website
    UNION ALL SELECT 'company', NEW.id, 'notes', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.notes IS NOT NEW.notes;
  UPDATE company SET folded = CASE WHEN name || coalesce(website, '') NOT GLOB '*[^ -~]*'
      THEN lower(name || char(31) || coalesce(website, '')) END
    WHERE id = NEW.id AND (OLD.name IS NOT NEW.name OR OLD.website IS NOT NEW.website);
END;

CREATE TRIGGER deal_changed AFTER UPDATE OF title, contact_id, company_id, stage, value ON deal
BEGIN
  DELETE FROM change_log WHERE what = 'deal' AND id = NEW.id AND (
    (field = 'title' AND OLD.title IS NOT NEW.title) OR (field = 'contact_id' AND OLD.contact_id IS NOT NEW.contact_id)
    OR (field = 'company_id' AND OLD.company_id IS NOT NEW.company_id) OR (field = 'stage' AND OLD.stage IS NOT NEW.stage)
    OR (field = 'value' AND OLD.value IS NOT NEW.value));
  INSERT OR IGNORE INTO change_log (what, id, field, at)
    SELECT 'deal', NEW.id, 'title', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.title IS NOT NEW.title
    UNION ALL SELECT 'deal', NEW.id, 'contact_id', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.contact_id IS NOT NEW.contact_id
    UNION ALL SELECT 'deal', NEW.id, 'company_id', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.company_id IS NOT NEW.company_id
    UNION ALL SELECT 'deal', NEW.id, 'stage', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.stage IS NOT NEW.stage
    UNION ALL SELECT 'deal', NEW.id, 'value', strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE OLD.value IS NOT NEW.value;
  UPDATE deal SET folded = CASE WHEN title NOT GLOB '*[^ -~]*' THEN lower(title) END
    WHERE id = NEW.id AND OLD.title IS NOT NEW.title;
END;

-- ---------- a mail leaves once ----------
-- `once` names the mail for the board, which never lets it leave twice; its own word, never
-- made of the draft's number, which SQLite gives again. `doubt` is 1 when it may have left.
-- `asked_at` is when the board last said what became of it.

ALTER TABLE draft ADD COLUMN once TEXT;
ALTER TABLE draft ADD COLUMN doubt INTEGER NOT NULL DEFAULT 0;
ALTER TABLE draft ADD COLUMN asked_at TEXT;
UPDATE draft SET once = 'crm:' || lower(hex(randomblob(12))) WHERE status = 'draft';
CREATE INDEX draft_deal ON draft (deal_id, status);
CREATE INDEX draft_contact ON draft (contact_id, status);

CREATE TRIGGER draft_added AFTER INSERT ON draft WHEN NEW.once IS NULL
BEGIN
  UPDATE draft SET once = 'crm:' || lower(hex(randomblob(12))) WHERE id = NEW.id;
END;

-- ---------- a person who is deleted ----------
-- Nothing of them stays, whoever deletes them. A mail that waits for a Send is in the board's
-- Outbox too: its number is kept here until the app has thrown it away there.

CREATE TABLE let_go_log (outbox_id TEXT PRIMARY KEY);

CREATE TRIGGER draft_leaves BEFORE DELETE ON draft
  WHEN OLD.status = 'waiting' AND OLD.outbox_id IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO let_go_log (outbox_id) VALUES (OLD.outbox_id);
END;

CREATE TRIGGER contact_leaves BEFORE DELETE ON contact
BEGIN
  DELETE FROM draft WHERE contact_id = OLD.id OR (contact_id IS NULL AND lower(to_email) IN (
    SELECT lower(value) FROM contact_address WHERE contact_id = OLD.id AND kind = 'email'));
  DELETE FROM person_dismissed WHERE EXISTS (
    SELECT 1 FROM contact_address a WHERE a.contact_id = OLD.id AND (
      (a.kind = 'email' AND person_dismissed.key = 'email:' || lower(a.value))
      OR (a.kind = 'phone' AND person_dismissed.key LIKE 'phone:%' AND length(ltrim(a.folded, '0')) >= 8
        AND substr(person_dismissed.key, -length(ltrim(a.folded, '0'))) = ltrim(a.folded, '0'))));
  DELETE FROM note WHERE contact_id = OLD.id;
  DELETE FROM contact_address WHERE contact_id = OLD.id;
  DELETE FROM change_log WHERE what = 'contact' AND id = OLD.id;
END;

CREATE TRIGGER company_leaves BEFORE DELETE ON company
BEGIN
  DELETE FROM change_log WHERE what = 'company' AND id = OLD.id;
END;

CREATE TRIGGER deal_leaves BEFORE DELETE ON deal
BEGIN
  DELETE FROM change_log WHERE what = 'deal' AND id = OLD.id;
END;

-- Whoever still works on a person who is gone reads why nothing is written.
CREATE TRIGGER note_for_nobody BEFORE INSERT ON note
  WHEN NOT EXISTS (SELECT 1 FROM contact WHERE id = NEW.contact_id)
BEGIN
  SELECT RAISE(ABORT, 'This person is no longer in the CRM, so nothing was written.');
END;

CREATE TRIGGER address_for_nobody BEFORE INSERT ON contact_address
  WHEN NOT EXISTS (SELECT 1 FROM contact WHERE id = NEW.contact_id)
BEGIN
  SELECT RAISE(ABORT, 'This person is no longer in the CRM, so nothing was written.');
END;

CREATE TRIGGER draft_for_nobody BEFORE INSERT ON draft
  WHEN NEW.contact_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contact WHERE id = NEW.contact_id)
BEGIN
  SELECT RAISE(ABORT, 'This person is no longer in the CRM, so nothing was written.');
END;

CREATE TRIGGER deal_for_nobody BEFORE INSERT ON deal
  WHEN NEW.contact_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contact WHERE id = NEW.contact_id)
BEGIN
  SELECT RAISE(ABORT, 'This person is no longer in the CRM, so nothing was written.');
END;

CREATE TRIGGER deal_to_nobody BEFORE UPDATE OF contact_id ON deal
  WHEN NEW.contact_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM contact WHERE id = NEW.contact_id)
BEGIN
  SELECT RAISE(ABORT, 'This person is no longer in the CRM, so nothing was written.');
END;

-- ---------- an amount ----------

CREATE TRIGGER deal_amount_added BEFORE INSERT ON deal WHEN NEW.value < 0
BEGIN
  SELECT RAISE(ABORT, 'An amount cannot be under zero.');
END;

CREATE TRIGGER deal_amount_changed BEFORE UPDATE OF value ON deal
  WHEN NEW.value < 0 AND NEW.value IS NOT OLD.value
BEGIN
  SELECT RAISE(ABORT, 'An amount cannot be under zero.');
END;

-- ---------- what the person picked, and what waits ----------
-- `currency` once they picked one, and `stale_days`, the app's setting as SQL can read it.

CREATE TABLE crm_setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- The one clock of a deal, for the badge, the list, the share's `waits` and the morning job:
-- the whole days since the latest of the last reply, the last mail that left from here for
-- the deal or its contact, and the day the deal was added. It waits when it is open and has
-- been quiet for the days in the settings. A mail that waits, failed, was thrown away or may
-- have left moves nothing.
-- Two looks, each through its own index (draft_deal, draft_contact): one look with an OR reads
-- every mail for every deal.
CREATE VIEW deal_quiet AS
  SELECT d.id AS id, d.stage AS stage, d.last_reply_at AS last_reply_at, d.created_at AS created_at,
    nullif(max(
      coalesce((SELECT max(datetime(coalesce(f.decided_at, f.created_at))) FROM draft f
        WHERE f.deal_id = d.id AND f.status = 'sent'), ''),
      coalesce((SELECT max(datetime(coalesce(f.decided_at, f.created_at))) FROM draft f
        WHERE f.contact_id = d.contact_id AND f.status = 'sent'), '')), '') AS left_at
  FROM deal d;

CREATE VIEW deal_wait AS
  SELECT id, left_at, quiet_days,
    (stage IN ('lead', 'qualified', 'proposal') AND quiet_days >=
      coalesce((SELECT CAST(value AS INTEGER) FROM crm_setting WHERE key = 'stale_days'), 14)) AS waits
  FROM (SELECT id, stage, left_at, CAST(julianday('now') - max(coalesce(julianday(last_reply_at), 0),
      coalesce(julianday(left_at), 0), coalesce(julianday(created_at), 0)) AS INTEGER) AS quiet_days
    FROM deal_quiet);
