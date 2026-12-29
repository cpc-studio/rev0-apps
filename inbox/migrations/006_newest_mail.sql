-- When somebody else last wrote (an answer of your own on top moves last_at, not this), and the
-- mails a thread is known to hold, by the name every mailbox gives them: the same conversation
-- in two accounts is one line only while the one in front holds the newest mail of the other.
ALTER TABLE thread ADD COLUMN last_in_at TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN refs TEXT NOT NULL DEFAULT '[]';

-- A mail that stood behind a line which does not have it was shown nowhere: it is a line again.
-- The next read puts back behind what the other really holds.
UPDATE thread SET twin_of = NULL WHERE twin_of IS NOT NULL
  AND (last_ref = '' OR last_ref IS NOT (SELECT f.last_ref FROM thread f WHERE f.id = thread.twin_of));
