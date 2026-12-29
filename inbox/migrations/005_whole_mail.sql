-- Every mail, once, in the state it is in. A thread knows the last message somebody
-- else wrote (last_in), and which one you saw or marked done here, so a read of Gmail never
-- brings back what you dealt with: only a newer message does.
ALTER TABLE thread ADD COLUMN gmail_id TEXT NOT NULL DEFAULT ''; -- Gmail's id: two accounts may use the same one
ALTER TABLE thread ADD COLUMN noise INTEGER NOT NULL DEFAULT 0;
ALTER TABLE thread ADD COLUMN last_in TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN last_mail TEXT NOT NULL DEFAULT ''; -- the newest message: who, to whom, where answers go
ALTER TABLE thread ADD COLUMN first_at TEXT;                      -- when the thread first came here
ALTER TABLE thread ADD COLUMN seen_for TEXT;
ALTER TABLE thread ADD COLUMN seen_at TEXT;
ALTER TABLE thread ADD COLUMN done_for TEXT;
-- The same conversation in two of your accounts is one line, with both names.
ALTER TABLE thread ADD COLUMN root TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN last_ref TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN to_me INTEGER NOT NULL DEFAULT 0;
ALTER TABLE thread ADD COLUMN twin_of TEXT;
ALTER TABLE thread ADD COLUMN also TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN answer TEXT NOT NULL DEFAULT '';    -- what the page put in the answer's box: a draft, whom to

UPDATE thread SET
  gmail_id = COALESCE(id, ''),
  last_at = COALESCE(last_at, ''),
  from_email = lower(trim(from_email)),
  last_in = COALESCE(message_id, last_at, '');
UPDATE thread SET seen_for = last_in WHERE unread = 0;
UPDATE thread SET done_for = last_in WHERE done_at IS NOT NULL AND done_at >= last_at;
-- What Gmail files as promotions, social, updates or forums, and what robots write.
UPDATE thread SET noise = 1 WHERE
  labels LIKE '%CATEGORY_PROMOTIONS%' OR labels LIKE '%CATEGORY_SOCIAL%'
  OR labels LIKE '%CATEGORY_UPDATES%' OR labels LIKE '%CATEGORY_FORUMS%'
  OR from_email LIKE '%noreply%' OR from_email LIKE '%no-reply%' OR from_email LIKE '%donotreply%'
  OR from_email LIKE '%notification%@%' OR from_email LIKE '%newsletter%@%' OR from_email LIKE 'mailer-daemon@%'
  OR from_email LIKE 'notify@%' OR from_email LIKE 'news@%' OR from_email LIKE 'alert%@%' OR from_email LIKE 'marketing@%';

CREATE INDEX thread_from ON thread (from_email, last_at DESC);
CREATE INDEX thread_gmail ON thread (gmail_id);
CREATE INDEX thread_root ON thread (root) WHERE root != '';

-- How far each account is read: the newest page is looked at every time, the rest a few pages
-- a run. gap_*: what came between two reads; back_*: the way back in time, newest first.
CREATE TABLE reading (
  account_id TEXT PRIMARY KEY,           -- '' for a connection
  account TEXT NOT NULL DEFAULT '',
  query TEXT NOT NULL DEFAULT '',        -- the search this place belongs to
  floor TEXT NOT NULL DEFAULT '',        -- the day the first read goes back to
  newest TEXT NOT NULL DEFAULT '',
  oldest TEXT NOT NULL DEFAULT '',
  gap_query TEXT NOT NULL DEFAULT '',
  gap_token TEXT NOT NULL DEFAULT '',
  gap_to TEXT NOT NULL DEFAULT '',
  back_query TEXT NOT NULL DEFAULT '',
  back_token TEXT NOT NULL DEFAULT '',
  back_left INTEGER,                     -- pages still asked for; null: until its end
  older INTEGER NOT NULL DEFAULT 0,      -- 1 once "Read older mail" was pressed
  whole INTEGER NOT NULL DEFAULT 0,      -- 1: there is no older mail
  got INTEGER NOT NULL DEFAULT 0,
  total INTEGER,
  size INTEGER NOT NULL DEFAULT 40,
  check_token TEXT NOT NULL DEFAULT '',
  check_to TEXT NOT NULL DEFAULT '',
  checked_at TEXT NOT NULL DEFAULT '',
  calls INTEGER NOT NULL DEFAULT 0,      -- the AI calls spent catching up on calls_on
  calls_on TEXT NOT NULL DEFAULT '',
  asked_at TEXT,                         -- set while a page is asked for: a run cut there says so
  read_at TEXT,
  error TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT ''
);

-- Every mail sent from here, by the word that names it (tools.call's once), with what became
-- of it: it is written before it leaves, so it is there after a look at another app.
CREATE TABLE sent (
  once TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL DEFAULT '',    -- '' for a new mail
  answers TEXT NOT NULL DEFAULT '',      -- the message it answers
  account_id TEXT NOT NULL DEFAULT '',
  account TEXT NOT NULL DEFAULT '',
  to_list TEXT NOT NULL DEFAULT '[]',
  cc_list TEXT NOT NULL DEFAULT '[]',
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL CHECK (state IN ('sending', 'waiting', 'sent', 'failed', 'unsure', 'declined')),
  why TEXT NOT NULL DEFAULT '',
  outbox INTEGER,
  by_agent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  changed_at TEXT NOT NULL,
  closed INTEGER NOT NULL DEFAULT 0      -- 1 once you put it away
);
CREATE INDEX sent_thread ON sent (thread_id, created_at DESC);

-- The CRM's people by address, for Focus and the panel beside a mail.
CREATE TABLE contact (
  email TEXT PRIMARY KEY,
  record TEXT NOT NULL
);

-- One line of the Inbox: which view it is in, whether it is new to you, and whether it waits on
-- you. The list, its counts, the badge and the shared field `waits` all read this.
CREATE VIEW line AS
SELECT v.*,
  (v.open AND ((v.fresh AND v.kind != 'noise') OR (v.due AND COALESCE(v.seen_at, '') < v.remind_at))) AS waits
FROM (
  SELECT s.*, (NOT s.done AND NOT s.later) AS open,
    CASE WHEN s.important = 1 OR s.due OR s.contact IS NOT NULL THEN 'focus'
      WHEN s.noise = 1 THEN 'noise' ELSE 'signal' END AS kind
  FROM (
    SELECT t.*, c.record AS contact,
      (t.done_for IS NOT NULL AND t.done_for = t.last_in) AS done,
      (t.remind_at IS NOT NULL AND t.remind_at > strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) AS later,
      (t.remind_at IS NOT NULL AND t.remind_at <= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) AS due,
      (t.unread = 1 AND (t.seen_for IS NULL OR t.seen_for != t.last_in) AND (t.also = '' OR NOT EXISTS (
        SELECT 1 FROM thread b WHERE b.twin_of = t.id AND b.last_ref = t.last_ref AND b.unread = 0))) AS fresh
    FROM thread t LEFT JOIN contact c ON c.email = t.from_email
    WHERE t.twin_of IS NULL
  ) s
) v;
CREATE INDEX thread_twin ON thread (twin_of) WHERE twin_of IS NOT NULL;
