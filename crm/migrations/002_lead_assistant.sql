-- The lead assistant (the app's Settings turn it on): when it last read a new deal.
ALTER TABLE deal ADD COLUMN assisted_at TEXT;
