-- What the person answered, whether the event takes their time, the meeting it is in every
-- account, the series it repeats, and its two ends as moments (milliseconds).
ALTER TABLE event ADD COLUMN answer TEXT NOT NULL DEFAULT '';
ALTER TABLE event ADD COLUMN free INTEGER NOT NULL DEFAULT 0;
ALTER TABLE event ADD COLUMN uid TEXT NOT NULL DEFAULT '';
ALTER TABLE event ADD COLUMN series TEXT NOT NULL DEFAULT '';
ALTER TABLE event ADD COLUMN starts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE event ADD COLUMN ends INTEGER NOT NULL DEFAULT 0;
UPDATE event SET
  starts = coalesce(CAST(strftime('%s', start_at) AS INTEGER), 0) * 1000,
  ends = coalesce(CAST(strftime('%s', coalesce(end_at, start_at)) AS INTEGER), 0) * 1000;
CREATE INDEX event_starts ON event (starts);
CREATE INDEX event_uid ON event (uid, starts);
CREATE INDEX event_series ON event (series, starts);

-- The days read of each account, from one moment to another, and when that read began.
CREATE TABLE days_read (
  id INTEGER PRIMARY KEY,
  account TEXT NOT NULL,
  starts INTEGER NOT NULL,
  ends INTEGER NOT NULL,
  began TEXT NOT NULL
);

-- One meeting, however many of the person's accounts hold it: the copy they answered. It
-- waits for them while their own answer is missing and it is not over, once for a series.
CREATE VIEW meeting AS
SELECT
  one.first_id AS id, title, start_at, end_at, all_day, location, description, attendees,
  organizer, url, accounts AS account, answer, free, uid, series, starts, ends,
  CASE WHEN answer = 'needsAction' AND ends > CAST(strftime('%s', 'now') AS INTEGER) * 1000
    AND NOT EXISTS (
      SELECT 1 FROM event AS before
      WHERE one.series <> '' AND before.series = one.series AND before.starts < one.starts
        AND before.account = one.account AND before.answer = 'needsAction'
        AND before.ends > CAST(strftime('%s', 'now') AS INTEGER) * 1000
    ) THEN 1 ELSE 0 END AS waits
FROM (
  SELECT event.*,
    min(id) OVER every AS first_id,
    group_concat(account, ', ') OVER every AS accounts,
    row_number() OVER (
      PARTITION BY CASE WHEN uid = '' THEN id ELSE uid || ' ' || starts END
      ORDER BY CASE answer WHEN 'accepted' THEN 0 WHEN 'tentative' THEN 1 WHEN 'declined' THEN 2
        WHEN 'needsAction' THEN 3 ELSE 4 END, id
    ) AS copy
  FROM event
  WINDOW every AS (
    PARTITION BY CASE WHEN uid = '' THEN id ELSE uid || ' ' || starts END
    ORDER BY id ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
  )
) AS one
WHERE one.copy = 1;
