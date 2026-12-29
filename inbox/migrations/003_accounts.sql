-- Multi-account support: which connected account each thread belongs to.
ALTER TABLE thread ADD COLUMN account TEXT NOT NULL DEFAULT '';
ALTER TABLE thread ADD COLUMN account_id TEXT NOT NULL DEFAULT '';
