-- The app's agent (its Settings turn each part on): a thread's summary, whether it looks
-- important and why, and when the agent last read it.
ALTER TABLE thread ADD COLUMN summary TEXT;
ALTER TABLE thread ADD COLUMN important INTEGER;
ALTER TABLE thread ADD COLUMN why TEXT;
ALTER TABLE thread ADD COLUMN assisted_at TEXT;
