// The share action "draft_email" on a lead: an email to the contact, kept in the draft
// table. The queue job then keeps it as a draft, where it waits for the human's Send, and
// the app's Follow ups show it beside the drafted follow ups.

const GONE = "This person is no longer in the CRM, so nothing was written."

function text(v, max) {
  return Array.from(String(v == null ? "" : v).trim()).slice(0, max).join("")
}

export default async function (params, rev0) {
  const p = params || {}
  const id = Number(p.key)
  if (!Number.isInteger(id) || id <= 0) throw new Error("Draft email needs a contact: the record's key is missing.")
  const subject = text(p.subject, 300)
  const body = text(p.body, 20000)
  if (!subject || !body) throw new Error("An email needs a subject and a body.")
  const found = await rev0.call("db.query", {
    sql:
      "SELECT c.email, (SELECT d.id FROM deal d WHERE d.contact_id = c.id AND d.stage IN ('lead', 'qualified', 'proposal') " +
      "ORDER BY d.created_at DESC, d.id DESC LIMIT 1) AS deal FROM contact c WHERE c.id = ?",
    params: [id],
  })
  const row = found.rows && found.rows[0]
  if (!row) throw new Error(GONE)
  if (!row[0]) throw new Error("This contact has no email: add one with the action Update first.")
  const made = await rev0.call("db.exec", {
    sql: "INSERT INTO draft (deal_id, contact_id, to_email, subject, body, status) VALUES (?, ?, ?, ?, ?, 'draft')",
    params: [row[1], id, String(row[0]), subject, body],
  })
  await rev0.call("log", { text: `Draft ${made.last_id} to contact ${id}` })
  return { draft: made.last_id, contact: id, waits: "as a draft in the app for the human's Send", link: "/follow-ups" }
}
