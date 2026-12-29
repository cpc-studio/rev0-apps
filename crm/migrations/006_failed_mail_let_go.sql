-- A mail to somebody who is deleted leaves the board's Outbox with them when it had failed too:
-- there it could still be sent. Before, only one that waited for a Send was let go of.
DROP TRIGGER draft_leaves;

CREATE TRIGGER draft_leaves BEFORE DELETE ON draft
  WHEN OLD.status IN ('waiting', 'failed') AND OLD.outbox_id IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO let_go_log (outbox_id) VALUES (OLD.outbox_id);
END;
