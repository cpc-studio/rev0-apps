-- An issue made here (made_at) is in the list though nobody is assigned to it, and is read again
-- in its turn (looked_at); service says whose it is, and waits is 1 while an issue assigned to the person is not finished.
ALTER TABLE issue ADD COLUMN made_at TEXT;
ALTER TABLE issue ADD COLUMN looked_at TEXT;
ALTER TABLE issue ADD COLUMN service TEXT NOT NULL DEFAULT '';
ALTER TABLE issue ADD COLUMN waits INTEGER NOT NULL DEFAULT 0;
UPDATE issue SET waits = 1 WHERE lower(coalesce(state, '')) IN ('', 'open', 'todo', 'to do', 'in progress', 'in review', 'backlog');

-- What is on its way to the service: the new issue's form ('issue'), an offer ('offer:<id>'),
-- an issue's comment ('comment:<id>'). `once` names the very message; left_at is set while it
-- may have left without a clear answer.
CREATE TABLE leaving (
  key TEXT PRIMARY KEY,
  once TEXT NOT NULL DEFAULT '',
  words TEXT NOT NULL DEFAULT '',
  left_at TEXT
);
