// The agent tool add_company: a company, or the one of that name with what is given added.
// The name is compared without its accents and its capitals.

const NEXT = "(SELECT n + 1 FROM number_state WHERE what = 'company')"
// The text a search reads, where the name has accents (migration 005).
const FOLDED = "UPDATE company SET folded = fold(name || char(31) || coalesce(website, '')) WHERE folded IS NULL"

function text(v, max) {
  const s = String(v == null ? "" : v).trim()
  return s ? Array.from(s).slice(0, max).join("") : null
}

export default async function (params, rev0) {
  const p = params || {}
  const name = text(p.name, 200)
  if (!name) throw new Error("A company needs a name.")
  const website = text(p.website, 300)
  const notes = text(p.notes, 4000)
  const found = await rev0.call("db.query", {
    sql: "SELECT id FROM company WHERE fold(name) = fold(?) ORDER BY id LIMIT 1",
    params: [name],
  })
  const row = found.rows && found.rows[0]
  const { results } = await rev0.call("db.batch", {
    statements: row
      ? [
          {
            sql: "UPDATE company SET website = COALESCE(?, website), notes = COALESCE(?, notes) WHERE id = ?",
            params: [website, notes, row[0]],
          },
          {
            sql: "UPDATE change_log SET who = 'agent' WHERE what = 'company' AND id = ? AND who = '' AND field IN ('website', 'notes')",
            params: [row[0]],
          },
          { sql: FOLDED },
        ]
      : [
          { sql: `INSERT INTO company (id, name, website, notes) VALUES (${NEXT}, ?, ?, ?)`, params: [name, website, notes] },
          { sql: FOLDED },
        ],
  })
  const id = row ? row[0] : results[0].last_id
  await rev0.call("log", { text: `Company ${id} ${row ? "updated" : "added"}` })
  return { company: id, created: !row, link: `/companies/${id}` }
}
