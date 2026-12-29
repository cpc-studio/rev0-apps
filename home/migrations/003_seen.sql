-- What the human had seen of an item when they decided on it: its `at` of that moment. Something
-- newer than this brings the item back. A decision made before this column has none, and the
-- moment it was made stands in for it.
ALTER TABLE triage ADD COLUMN seen TEXT;

-- The series an invite repeats: what was decided on one of its meetings holds for the next.
ALTER TABLE item ADD COLUMN series TEXT NOT NULL DEFAULT '';
