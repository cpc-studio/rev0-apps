-- The notes of a call line by line, each with the moment it last changed: two windows and an
-- agent write in one room, and nobody writes over another. `place` orders them.
CREATE TABLE note_line (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES room (id) ON DELETE CASCADE,
  place REAL NOT NULL,
  text TEXT NOT NULL DEFAULT '',
  changed_at TEXT NOT NULL
);
CREATE INDEX note_line_place ON note_line (room_id, place);

-- The next steps of a call, one row each.
CREATE TABLE next_step (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES room (id) ON DELETE CASCADE,
  place REAL NOT NULL,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  offered_at TEXT,
  changed_at TEXT NOT NULL
);
CREATE INDEX next_step_place ON next_step (room_id, place);

-- The saves of the last day, each by its mark. A page that never heard whether one was written
-- puts the mark here itself: then it was not, and cannot be any more, or it finds it here.
CREATE TABLE note_save (
  mark TEXT PRIMARY KEY,
  at TEXT NOT NULL
);

-- A deleted room is kept a month with its notes: Undo brings it back.
ALTER TABLE room ADD COLUMN deleted_at TEXT;

-- The whole text of a room, from its lines. call_note keeps it beside them, written with every
-- change: the list of rooms reads it there, and so does the version of Calls before this one.
CREATE VIEW room_text (room_id, notes, next_steps) AS
SELECT r.id,
  COALESCE((SELECT group_concat(text, char(10)) FROM (SELECT text FROM note_line WHERE room_id = r.id ORDER BY place, id)), ''),
  (SELECT json_group_array(json_object('text', text, 'done', json(iif(done, 'true', 'false')), 'offered_at', offered_at))
    FROM (SELECT text, done, offered_at FROM next_step WHERE room_id = r.id ORDER BY place, id))
FROM room r;

-- And the other way: what call_note holds, cut into lines and steps.
CREATE VIEW cut_line (room_id, n, text, changed_at) AS
WITH RECURSIVE cut (room_id, n, line, rest, at) AS (
  SELECT room_id, 0, NULL, replace(notes, char(13), '') || char(10), updated_at FROM call_note WHERE trim(notes) <> ''
  UNION ALL
  SELECT room_id, n + 1, substr(rest, 1, instr(rest, char(10)) - 1), substr(rest, instr(rest, char(10)) + 1), at FROM cut WHERE rest <> ''
)
SELECT room_id, n, line, at FROM cut WHERE n > 0;

CREATE VIEW cut_step (room_id, n, text, done, offered_at, changed_at) AS
SELECT c.room_id, s.key + 1, json_extract(s.value, '$.text'), COALESCE(json_extract(s.value, '$.done'), 0) = 1,
  json_extract(s.value, '$.offered_at'), c.updated_at
FROM call_note c, json_each(CASE WHEN json_valid(c.next_steps) THEN c.next_steps ELSE '[]' END) s
WHERE s.type = 'object' AND json_type(s.value, '$.text') = 'text';

-- What was kept before today.
INSERT INTO note_line (id, room_id, place, text, changed_at)
SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, changed_at FROM cut_line;
INSERT INTO next_step (id, room_id, place, text, done, offered_at, changed_at)
SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, done, offered_at, changed_at FROM cut_step;

-- The version before this one, put back for a while, writes the whole text alone. Its words are
-- then the last ones, and the lines follow them.
CREATE VIEW text_apart (room_id) AS
SELECT c.room_id FROM call_note c JOIN room_text t ON t.room_id = c.room_id
WHERE replace(c.notes, char(13), '') <> t.notes
  OR (SELECT json_group_array(json_array(text, done, offered_at)) FROM (SELECT * FROM cut_step WHERE room_id = c.room_id ORDER BY n))
  <> (SELECT json_group_array(json_array(text, done, offered_at)) FROM (SELECT * FROM next_step WHERE room_id = c.room_id ORDER BY place, id));

CREATE TRIGGER whole_text_changed AFTER UPDATE OF notes, next_steps ON call_note
WHEN EXISTS (SELECT 1 FROM text_apart WHERE room_id = NEW.room_id) BEGIN
  DELETE FROM note_line WHERE room_id = NEW.room_id;
  DELETE FROM next_step WHERE room_id = NEW.room_id;
  INSERT INTO note_line (id, room_id, place, text, changed_at)
  SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, changed_at FROM cut_line WHERE room_id = NEW.room_id;
  INSERT INTO next_step (id, room_id, place, text, done, offered_at, changed_at)
  SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, done, offered_at, changed_at FROM cut_step WHERE room_id = NEW.room_id;
END;

CREATE TRIGGER whole_text_made AFTER INSERT ON call_note
WHEN EXISTS (SELECT 1 FROM text_apart WHERE room_id = NEW.room_id) BEGIN
  INSERT INTO note_line (id, room_id, place, text, changed_at)
  SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, changed_at FROM cut_line WHERE room_id = NEW.room_id;
  INSERT INTO next_step (id, room_id, place, text, done, offered_at, changed_at)
  SELECT 'o-' || lower(hex(randomblob(8))), room_id, n, text, done, offered_at, changed_at FROM cut_step WHERE room_id = NEW.room_id;
END;
