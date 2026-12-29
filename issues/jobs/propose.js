// The share action "propose": another app offers a next step as an issue. Given the record it
// came from, the offer references it both ways.

function clean(v, max) {
  if (v === undefined || v === null) return ""
  const s = String(v).trim()
  // By whole characters: half an emoji is a broken sign.
  return s.length > max ? Array.from(s).slice(0, max).join("") : s
}

export default async function (params, rev0) {
  const p = (params && (params.params || params.arguments)) || params || {}
  const title = clean(p.title, 300)
  if (!title) throw new Error("A proposal needs a title.")
  const body = clean(p.body, 20000)
  const source = clean(p.source, 200)
  await rev0.call("db.exec", {
    sql: "INSERT INTO proposal (title, body, source, status) VALUES (?1, ?2, ?3, 'new')",
    params: [title, body, source],
  })
  const { rows } = await rev0.call("db.query", { sql: "SELECT max(id) FROM proposal" })
  const id = rows && rows[0] ? rows[0][0] : null
  const record = clean(p.record, 600)
  if (id != null && record.indexOf("record:") === 0) {
    await rev0.call("references.add", { from: `record:issues/offers/${id}`, to: record }).catch(() => null)
  }
  await rev0.call("log", { text: `Offered: ${title}` })
  return { id, title, status: "new" }
}
