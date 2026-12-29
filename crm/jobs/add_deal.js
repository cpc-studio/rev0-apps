// The agent tool add_deal: a deal with a contact of the CRM (by id, or by an email the CRM
// has), at that contact's company unless another is named. The same file is the share action
// "add" on deals: given the record it came from, the deal references it both ways.

const STAGES = ["lead", "qualified", "proposal", "won"]
const GONE = "This person is no longer in the CRM, so nothing was written."
// The texts a search reads, where one has accents (migration 005).
const FOLDED = [
  "UPDATE deal SET folded = fold(title) WHERE folded IS NULL",
  "UPDATE company SET folded = fold(name || char(31) || coalesce(website, '')) WHERE folded IS NULL",
].map((sql) => ({ sql }))

async function first(rev0, sql, params) {
  const answer = await rev0.call("db.query", { sql, params })
  return (answer.rows && answer.rows[0]) || null
}

function text(v, max) {
  return Array.from(String(v == null ? "" : v).trim()).slice(0, max).join("")
}

async function contactOf(rev0, p) {
  if (p.contact_id != null && p.contact_id !== "") {
    const found = await first(rev0, "SELECT id FROM contact WHERE id = ?", [Number(p.contact_id)])
    if (!found) throw new Error(GONE)
    return found[0]
  }
  const email = String(p.contact_email || "").trim()
  if (!email) return null
  const found = await first(rev0, "SELECT contact_id FROM contact_address WHERE kind = 'email' AND fold(value) = fold(?) ORDER BY main DESC LIMIT 1", [email])
  if (!found) throw new Error(`No contact of the CRM has the email ${email}: add them with add_contact first.`)
  return found[0]
}

export default async function (params, rev0) {
  const p = params || {}
  const title = text(p.title, 300)
  if (!title) throw new Error("A deal needs a title.")
  const stage = p.stage == null || p.stage === "" ? "lead" : String(p.stage)
  if (!STAGES.includes(stage)) throw new Error(`The stage "${stage}" is not one of ${STAGES.join(", ")}.`)
  const value = p.value == null || p.value === "" ? 0 : Number(p.value)
  if (!isFinite(value) || value < 0) throw new Error("A deal's value is a number of at least 0.")
  const contact = await contactOf(rev0, p).catch((e) => {
    if (p.record) return null
    throw e
  })
  const named = text(p.company, 200)
  // One write: the company it names, made when there is none, and the deal.
  const statements = named
    ? [
        {
          sql:
            "INSERT INTO company (id, name) SELECT (SELECT n + 1 FROM number_state WHERE what = 'company'), ?1 " +
            "WHERE NOT EXISTS (SELECT 1 FROM company WHERE fold(name) = fold(?1))",
          params: [named],
        },
      ]
    : []
  const at = statements.length
  statements.push({
    sql:
      "INSERT INTO deal (id, title, contact_id, company_id, stage, value, last_reply_at) " +
      "VALUES ((SELECT n + 1 FROM number_state WHERE what = 'deal'), ?1, ?2, " +
      "CASE WHEN ?3 = '' THEN (SELECT company_id FROM contact WHERE id = ?2) " +
      "ELSE (SELECT id FROM company WHERE fold(name) = fold(?3) ORDER BY id LIMIT 1) END, " +
      "?4, ?5, (SELECT last_reply_at FROM contact WHERE id = ?2))",
    params: [title, contact, named, stage, value],
  })
  const { results } = await rev0.call("db.batch", { statements: statements.concat(FOLDED) })
  const id = results[at].last_id
  const made = await first(rev0, "SELECT company_id FROM deal WHERE id = ?", [id])
  const record = String(p.record || "").trim()
  if (record.indexOf("record:") === 0) {
    await rev0.call("references.add", { from: `record:crm/deals/${id}`, to: record }).catch(() => null)
  }
  await rev0.call("log", { text: `Deal ${id} added (${stage})` })
  return { deal: id, stage, contact, company: made ? made[0] : null, link: `/deals/${id}` }
}
