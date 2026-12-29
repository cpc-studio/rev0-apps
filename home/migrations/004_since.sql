-- Since when an item waits, as its app says: a deal's last reply stays the same while its clock
-- starts again. The days are counted from it and a decision is compared with it. Empty for an app
-- that does not say; `at` stands in for it then.
ALTER TABLE item ADD COLUMN since TEXT;

-- The lines of a read on their way into `item`: a few thousand are more than one write holds, and
-- the page never sees half a list.
CREATE TABLE came (
  began TEXT NOT NULL,
  id TEXT NOT NULL,
  line TEXT NOT NULL,
  PRIMARY KEY (began, id)
) WITHOUT ROWID;
