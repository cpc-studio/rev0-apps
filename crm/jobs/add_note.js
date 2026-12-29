// The share action "add_note" on a lead: files a note on the contact whose id is the
// record's key. A mail also moves the contact's last reply, and that of its open deals,
// forward to `at` (or now). The Inbox files mail this way and Calls files its notes. Given
// the record it came from, the note keeps it and the contact references it both ways, so the
// contact's page opens it and that record lists the contact.

const SOURCES = ["note", "mail", "call", "chat", "meeting"]

function iso(date) {
  return date.toISOString().slice(0, 19) + "Z"
}

export default async function (params, rev0) {
  const p = params || {}
  const id = Number(p.key)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error("Add note needs a contact: the record's key is missing.")
  }
  const text = String(p.text == null ? "" : p.text).trim()
  if (!text) throw new Error("The note is empty: give it a text.")
  const source = SOURCES.includes(p.source) ? p.source : "note"
  if (p.source != null && p.source !== "" && !SOURCES.includes(p.source)) {
    throw new Error(`The source "${p.source}" is not one of ${SOURCES.join(", ")}.`)
  }
  let at = iso(new Date())
  if (p.at != null && p.at !== "") {
    const when = new Date(String(p.at))
    if (isNaN(when.getTime())) throw new Error(`"${p.at}" is not a date and time.`)
    at = iso(when)
  }

  const record = String(p.record || "").trim()
  if (record && !/^record:[^/]+\/[^/]+\/.+/.test(record)) {
    throw new Error(`"${record}" is not a record: record:<app>/<share>/<key>.`)
  }

  const found = await rev0.call("db.query", { sql: "SELECT id FROM contact WHERE id = ?", params: [id] })
  if (!(found.rows && found.rows.length)) throw new Error(`There is no contact ${id} in the CRM.`)

  // One write: the note, and for a mail the last reply of the contact and of their open deals.
  const statements = [
    {
      sql: "INSERT INTO note (contact_id, deal_id, text, source, record, created_at) VALUES (?, NULL, ?, ?, ?, ?)",
      params: [id, text, source, record || null, at],
    },
  ]
  if (source === "mail") {
    statements.push(
      {
        sql: "UPDATE contact SET last_reply_at = ? WHERE id = ? AND (last_reply_at IS NULL OR last_reply_at < ?)",
        params: [at, id, at],
      },
      {
        sql:
          "UPDATE deal SET last_reply_at = ?, updated_at = ? WHERE contact_id = ? " +
          "AND stage IN ('lead', 'qualified', 'proposal') " +
          "AND (last_reply_at IS NULL OR last_reply_at < ?)",
        params: [at, iso(new Date()), id, at],
      },
    )
  }
  const { results } = await rev0.call("db.batch", { statements })
  if (record) {
    await rev0.call("references.add", { from: `record:crm/leads/${id}`, to: record }).catch(() => null)
  }
  const note = results[0].last_id
  const deals = results[2] ? results[2].changes : 0

  await rev0.call("log", { text: `Note ${note} (${source}) on contact ${id}` })
  return { note, contact: id, source, at, deals_moved: deals }
}
