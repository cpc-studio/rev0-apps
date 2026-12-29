// The share action "update" on a deal: its stage, value or title, as given, and nothing else.

const STAGES = ["lead", "qualified", "proposal", "won"]

export default async function (params, rev0) {
  const p = params || {}
  const id = Number(p.key)
  if (!Number.isInteger(id) || id <= 0) throw new Error("Update needs a deal: the record's key is missing.")
  const given = {}
  if (p.stage != null) {
    if (!STAGES.includes(p.stage)) throw new Error(`The stage "${p.stage}" is not one of ${STAGES.join(", ")}.`)
    given.stage = p.stage
  }
  if (p.value != null) {
    given.value = Number(p.value)
    if (!isFinite(given.value) || given.value < 0) throw new Error("A deal's value is a number of at least 0.")
  }
  if (p.title != null) {
    given.title = Array.from(String(p.title).trim()).slice(0, 300).join("")
    if (!given.title) throw new Error("A deal keeps a title.")
  }
  const fields = Object.keys(given)
  if (!fields.length) throw new Error("Give at least one of stage, value or title.")
  const { results } = await rev0.call("db.batch", {
    statements: [
      {
        sql: `UPDATE deal SET ${fields.map((f) => `${f} = ?`).join(", ")}, updated_at = ? WHERE id = ?`,
        params: fields.map((f) => given[f]).concat([new Date().toISOString().slice(0, 19) + "Z", id]),
      },
      {
        sql: `UPDATE change_log SET who = 'agent' WHERE what = 'deal' AND id = ? AND who = '' AND field IN (${fields.map(() => "?").join(", ")})`,
        params: [id].concat(fields),
      },
      { sql: "UPDATE deal SET folded = fold(title) WHERE folded IS NULL" },
    ],
  })
  if (!results[0].changes) throw new Error("This deal is no longer in the CRM, so nothing was written.")
  await rev0.call("log", { text: `Deal ${id} updated` })
  return { deal: id, link: `/deals/${id}` }
}
