-- Focus, Signal and Noise: Gmail's labels of a thread, the people on it (From, To
-- and Cc, a JSON list of { name, email }), when you marked it done, and when it comes back
-- as a reminder (reminded_at: when the sync told you).
ALTER TABLE thread ADD COLUMN labels TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN people TEXT NOT NULL DEFAULT '[]';
ALTER TABLE thread ADD COLUMN done_at TEXT;
ALTER TABLE thread ADD COLUMN remind_at TEXT;
ALTER TABLE thread ADD COLUMN reminded_at TEXT;
