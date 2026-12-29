// The share action "update" on a lead: changes what is given of the contact whose id is the
// record's key, and nothing else. An empty text clears that field.

const FIELDS = { name: 200, email: 320, phone: 60, title: 200 }
const GONE = "This person is no longer in the CRM, so nothing was written."
const COMPANY = "(SELECT id FROM company WHERE fold(name) = fold(?) ORDER BY id LIMIT 1)"
const MAKE_COMPANY =
  "INSERT INTO company (id, name) SELECT (SELECT n + 1 FROM number_state WHERE what = 'company'), ?1 " +
  "WHERE NOT EXISTS (SELECT 1 FROM company WHERE fold(name) = fold(?1)) AND EXISTS (SELECT 1 FROM contact WHERE id = ?2)"
// The texts a search reads, where one has accents (migration 005).
const FOLDED = [
  "UPDATE contact SET folded = fold(name || char(31) || coalesce(email, '') || char(31) || coalesce(title, '')) WHERE folded IS NULL",
  "UPDATE company SET folded = fold(name || char(31) || coalesce(website, '')) WHERE folded IS NULL",
  "UPDATE contact_address SET folded = fold(value) WHERE folded IS NULL",
].map((sql) => ({ sql }))

function text(v, max) {
  return Array.from(String(v).trim()).slice(0, max).join("")
}

export default async function (params, rev0) {
  const p = params || {}
  const id = Number(p.key)
  if (!Number.isInteger(id) || id <= 0) throw new Error("Update needs a contact: the record's key is missing.")
  const sets = []
  const values = []
  const fields = []
  for (const [field, max] of Object.entries(FIELDS)) {
    if (p[field] === undefined || p[field] === null) continue
    const v = text(p[field], max)
    if (field === "name" && !v) throw new Error("A contact keeps a name.")
    if (field === "email" && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) throw new Error(`"${v}" is not an email.`)
    sets.push(`${field} = ?`)
    values.push(v ? (field === "email" ? v.toLowerCase() : v) : null)
    fields.push(field)
  }
  const statements = []
  if (p.company != null) {
    const name = text(p.company, 200)
    if (name) statements.push({ sql: MAKE_COMPANY, params: [name, id] })
    sets.push(name ? `company_id = ${COMPANY}` : "company_id = ?")
    values.push(name || null)
    fields.push("company_id")
  }
  if (!fields.length) throw new Error("Give at least one of name, email, phone, title or company.")
  const at = statements.length
  statements.push(
    { sql: `UPDATE contact SET ${sets.join(", ")} WHERE id = ?`, params: values.concat([id]) },
    {
      sql: `UPDATE change_log SET who = 'agent' WHERE what = 'contact' AND id = ? AND who = '' AND field IN (${fields.map(() => "?").join(", ")})`,
      params: [id].concat(fields),
    },
  )
  const { results } = await rev0.call("db.batch", { statements: statements.concat(FOLDED) })
  if (!results[at].changes) throw new Error(GONE)
  await rev0.call("log", { text: `Contact ${id} updated: ${fields.join(", ")}` })
  return { contact: id, changed: fields.length }
}
