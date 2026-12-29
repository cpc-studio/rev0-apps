-- What a message is when it has no words (audio, image, video, document, sticker) and how long
-- it is when WhatsApp says so.
ALTER TABLE message ADD COLUMN kind TEXT;
ALTER TABLE message ADD COLUMN seconds INTEGER;

-- A message sent from here is a row before it leaves: sending, then sent, failed, unsure (it may
-- have left), waiting (for your Send) or declined. None: it is WhatsApp's own. `tries` counts the
-- times you asked for it, `answers` is the last word of theirs it answers, `heard_at` when its
-- state was last asked for. WhatsApp's own message takes its place: `sent_as` says for which.
ALTER TABLE message ADD COLUMN state TEXT;
ALTER TABLE message ADD COLUMN why TEXT;
ALTER TABLE message ADD COLUMN tries INTEGER NOT NULL DEFAULT 1;
ALTER TABLE message ADD COLUMN answers TEXT;
ALTER TABLE message ADD COLUMN heard_at TEXT;
ALTER TABLE message ADD COLUMN sent_as TEXT;
CREATE INDEX idx_message_state ON message (state) WHERE state IS NOT NULL;

-- The last word of theirs you answered or marked as replied; then the messages that are read
-- without a hole, from `read_from` (empty: from the first one) to `read_to`.
ALTER TABLE chat ADD COLUMN replied_to TEXT;
ALTER TABLE chat ADD COLUMN last_kind TEXT;
ALTER TABLE chat ADD COLUMN last_seconds INTEGER;
ALTER TABLE chat ADD COLUMN read_from TEXT;
ALTER TABLE chat ADD COLUMN read_to TEXT;

-- What was kept before today reads the same: a voice note was "[audio]", a reply sent from here
-- had an id of its own, a chat marked as replied had lost its needs_reply.
UPDATE message SET kind = substr(body, 2, length(body) - 2)
WHERE body IN ('[audio]', '[image]', '[video]', '[document]', '[sticker]');
UPDATE chat SET last_kind = substr(last_message_preview, 2, length(last_message_preview) - 2)
WHERE last_message_preview IN ('[audio]', '[image]', '[video]', '[document]', '[sticker]');
UPDATE message SET state = 'sent' WHERE id LIKE 'sent-%' AND sender_jid = 'me';
-- Its chat had the hour of this computer, a little later than WhatsApp's: the next read says it.
UPDATE chat SET last_message_at = strftime('%Y-%m-%dT%H:%M:%fZ', last_message_at, '-2 minutes')
WHERE EXISTS (SELECT 1 FROM message m WHERE m.chat_jid = chat.jid AND m.state = 'sent' AND m.timestamp = chat.last_message_at);
UPDATE chat SET replied_to = last_message_at
WHERE needs_reply = 0 AND is_group = 0 AND last_is_from_me = 0 AND last_message_preview IS NOT NULL;

-- The chats that wait for your reply, the one rule of the badge, of the view and of the share:
-- a direct chat where the last word is theirs, of the last seven days, not marked as replied.
CREATE VIEW waiting AS
SELECT jid, name, last_message_at FROM chat
WHERE is_group = 0 AND last_is_from_me = 0
  AND last_message_at >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-7 days')
  AND (replied_to IS NULL OR last_message_at > replied_to);
