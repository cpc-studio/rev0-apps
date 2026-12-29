// The agent tool add_contact: a contact, at a company found by its name or made for it. A
// contact who already has that email (their main one or another, contact_address) is
// updated with what is given instead, their main email kept. All of it is written, or none.

// The company of a name, compared without its accents and its capitals, made when there is none.
const COMPANY = "(SELECT id FROM company WHERE fold(name) = fold(?) ORDER BY id LIMIT 1)"
const MAKE_COMPANY =
  "INSERT INTO company (id, name) SELECT (SELECT n + 1 FROM number_state WHERE what = 'company'), ?1 " +
  "WHERE NOT EXISTS (SELECT 1 FROM company WHERE fold(name) = fold(?1))"
// The texts a search reads, where one has accents (migration 005).
const FOLDED = [
  "UPDATE contact SET folded = fold(name || char(31) || coalesce(email, '') || char(31) || coalesce(title, '')) WHERE folded IS NULL",
  "UPDATE company SET folded = fold(name || char(31) || coalesce(website, '')) WHERE folded IS NULL",
  "UPDATE contact_address SET folded = fold(value) WHERE folded IS NULL",
].map((sql) => ({ sql }))

async function first(rev0, sql, params) {
  const answer = await rev0.call("db.query", { sql, params })
  return (answer.rows && answer.rows[0]) || null
}

function text(v, max) {
  const s = String(v == null ? "" : v).trim()
  return s ? Array.from(s).slice(0, max).join("") : null
}

export default async function (params, rev0) {
  const p = params || {}
  const name = text(p.name, 200)
  if (!name) throw new Error("A contact needs a name.")
  const email = text(p.email, 320)
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error(`"${email}" is not an email.`)
  const company = text(p.company, 200)
  const given = [name, email && email.toLowerCase(), text(p.phone, 60), text(p.title, 200)]
  const same = email
    ? await first(rev0, "SELECT contact_id FROM contact_address WHERE kind = 'email' AND fold(value) = fold(?) ORDER BY main DESC LIMIT 1", [email])
    : null
  const statements = company ? [{ sql: MAKE_COMPANY, params: [company] }] : []
  const at = statements.length
  if (same) {
    statements.push(
      {
        sql:
          "UPDATE contact SET name = ?, email = COALESCE(email, ?), phone = COALESCE(?, phone), " +
          `title = COALESCE(?, title), company_id = COALESCE(${COMPANY}, company_id) WHERE id = ?`,
        params: given.concat([company, same[0]]),
      },
      { sql: "UPDATE change_log SET who = 'agent' WHERE what = 'contact' AND id = ? AND who = ''", params: [same[0]] },
    )
  } else {
    statements.push({
      sql:
        "INSERT INTO contact (id, name, email, phone, title, company_id) " +
        `VALUES ((SELECT n + 1 FROM number_state WHERE what = 'contact'), ?, ?, ?, ?, ${COMPANY})`,
      params: given.concat([company]),
    })
  }
  const { results } = await rev0.call("db.batch", { statements: statements.concat(FOLDED) })
  const id = same ? same[0] : results[at].last_id
  const row = await first(rev0, "SELECT company_id FROM contact WHERE id = ?", [id])
  await rev0.call("log", { text: `Contact ${id} ${same ? "updated" : "added"}` })
  return { contact: id, created: !same, company: row ? row[0] : null, link: `/contacts/${id}`, record: `crm/leads/${id}` }
}
