// The share action "log_notes" on a room, for agents: adds the notes under the room's own, line
// by line, and each next step to its list, where the page offers it to Issues. Nothing that is
// there is touched, so whoever types in the room meanwhile loses nothing. Nothing is filed in
// the CRM: the page's "File the notes in the CRM" does it.

export default async function (params, rev0) {
  const p = params || {}
  const id = String(p.key || "").trim()
  if (!id) throw new Error("Log notes needs a room: the record's key is missing.")
  const notes = String(p.notes == null ? "" : p.notes).replace(/\r/g, "").trim()
  const steps = (Array.isArray(p.next_steps) ? p.next_steps : [])
    .map((s) => String(s == null ? "" : s).trim())
    .filter(Boolean)
  if (!notes && !steps.length) throw new Error("Give the notes or at least one next step.")

  const found = await rev0.call("db.query", { sql: "SELECT id FROM room WHERE id = ?1 AND deleted_at IS NULL", params: [id] })
  if (!found.rows.length) throw new Error("There is no room " + JSON.stringify(id) + " in Calls.")
  const now = new Date().toISOString()
  const under = (table) => "COALESCE((SELECT MAX(place) FROM " + table + " WHERE room_id = ?1), 0) + key + 1"
  await rev0.call("db.batch", { statements: [
    // An empty line first, where words stand already: its key is 0, and the notes start at 1.
    { sql: "INSERT INTO note_line (id, room_id, place, text, changed_at) SELECT 'a-' || lower(hex(randomblob(8))), ?1, " + under("note_line") +
      ", value, ?3 FROM json_each(?2) WHERE key > 0 OR EXISTS (SELECT 1 FROM note_line WHERE room_id = ?1 AND trim(text) <> '')",
      params: [id, JSON.stringify(notes ? [""].concat(notes.split("\n")) : []), now] },
    { sql: "INSERT INTO next_step (id, room_id, place, text, changed_at) SELECT 'a-' || lower(hex(randomblob(8))), ?1, " + under("next_step") +
      ", value, ?3 FROM json_each(?2)", params: [id, JSON.stringify(steps), now] },
    // The whole text beside its lines, for the list of rooms (the same as ui/lines.js).
    { sql: "INSERT INTO call_note (room_id, notes, next_steps, updated_at) SELECT room_id, notes, next_steps, ?2 FROM room_text WHERE room_id = ?1 " +
      "ON CONFLICT (room_id) DO UPDATE SET notes = excluded.notes, next_steps = excluded.next_steps, updated_at = excluded.updated_at", params: [id, now] },
  ] })
  const all = await rev0.call("db.query", {
    sql: "SELECT length(notes), json_array_length(next_steps) FROM call_note WHERE room_id = ?1", params: [id],
  })
  await rev0.call("log", { text: "Notes logged on room " + id + ", " + steps.length + " next steps added." })
  return { room: id, notes_chars: all.rows[0][0], next_steps: all.rows[0][1], link: "/rooms/" + id }
}
