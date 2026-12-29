-- Multi-account support: which connected account each event belongs to.
ALTER TABLE event ADD COLUMN account TEXT NOT NULL DEFAULT '';
