// The CRM's people by address, kept beside the mail: Focus holds the mail they write, and the
// panel beside a mail shows their record. It runs when the CRM's people change, and each hour.
// On a board with no CRM, or one that does not share its people, the Inbox simply has none.

const PAGE = 100
const PAGES = 50

/** Every address of a contact, in one form. */
function addresses(fields) {
  const all = [].concat(fields.emails || [], fields.email || []).flatMap((v) => String(v).split(/[,;\s]+/))
  return all.map((v) => v.replace(/^mailto:/i, "").trim().toLowerCase()).filter((v) => /^[^@]+@[^@]+\.[^@]+$/.test(v))
}

async function people(rev0) {
  const found = new Map()
  for (let page = 0; page < PAGES; page++) {
    const { records } = await rev0.call("shares.find", { share: "crm.leads", query: "", limit: PAGE, page })
    for (const r of records || []) {
      for (const email of addresses(r.fields || {})) {
        if (!found.has(email)) found.set(email, JSON.stringify({ key: r.key, title: r.title, fields: r.fields }))
      }
    }
    if ((records || []).length < PAGE) break
  }
  return found
}

export default async function (params, rev0) {
  let found
  try {
    found = await people(rev0)
  } catch (e) {
    // Busy, or being updated: what is kept stays until the next run.
    if (!e || !["not_found", "not_allowed"].includes(e.code)) return { ok: true, later: true }
    found = null
  }
  const { rows } = await rev0.call("db.query", { sql: "SELECT email, record FROM contact" })
  const here = new Map(rows)
  const statements = [...(found || [])].filter(([email, record]) => here.get(email) !== record)
    .map(([email, record]) => ({ sql: "REPLACE INTO contact (email, record) VALUES (?1, ?2)", params: [email, record] }))
  for (const email of here.keys()) {
    if (!found || !found.has(email)) statements.push({ sql: "DELETE FROM contact WHERE email = ?1", params: [email] })
  }
  const crm = found ? "1" : ""
  statements.push({ sql: "INSERT INTO state (key, value) VALUES ('crm', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value WHERE value != excluded.value", params: [crm] })
  for (let at = 0; at < statements.length; at += 1000) await rev0.call("db.batch", { statements: statements.slice(at, at + 1000) })
  return { ok: true, people: found ? found.size : 0 }
}
