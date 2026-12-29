// The number beside the CRM: the open deals that wait for you, by the one clock of the view
// deal_wait (migration 005), which the Deals page and the share's field `waits` read too.
// Every hour, for a deal starts to wait by itself, and after a change of a deal, a follow up
// or the settings. First it writes the days of the settings where SQL reads them, and asks
// the board what became of the follow ups ready to send: one sent from the app's menu counts
// before anybody opens the CRM.

// ---- the same in stale.js: a job is one file ----
async function remember(rev0, settings) {
  const n = Number(settings.values.stale_days)
  const days = String(Number.isInteger(n) && n >= 1 ? n : Number(settings.defaults.stale_days))
  const had = await rev0.call("db.query", { sql: "SELECT value FROM crm_setting WHERE key = 'stale_days'", params: [] })
  if (had.rows[0] && had.rows[0][0] === days) return
  await rev0.call("db.exec", { sql: "INSERT OR REPLACE INTO crm_setting (key, value) VALUES ('stale_days', ?)", params: [days] })
}

function stateOf(value, depth) {
  if (typeof value === "string") {
    try {
      value = JSON.parse(value)
    } catch (e) {
      return null
    }
  }
  if (value == null || typeof value !== "object" || depth > 4) return null
  if (Array.isArray(value)) return value.map((v) => stateOf(v && v.type === "text" ? v.text : v, depth + 1)).find(Boolean) || null
  if (value.outbox != null) return value.state || "waiting"
  return stateOf(value.result, depth + 1) || stateOf(value.content, depth + 1)
}

// A job has no list of the Outbox. Asked again with its word and nobody there, a mail only
// says its state and never leaves. The board forgets the word of a sent one after a day, so a
// draft it was not asked about since then is left to the page, which reads the list.
async function lookAtMail(rev0) {
  const day = new Date(Date.now() - 82800000).toISOString()
  const drafts = await rev0.call("db.query", {
    sql:
      "SELECT once, to_email, subject, body, doubt, asked_at FROM draft WHERE status = 'waiting' AND once IS NOT NULL " +
      "AND asked_at > ? ORDER BY id DESC LIMIT 50",
    params: [day],
  })
  const statements = []
  const soon = new Date(Date.now() - 1800000).toISOString()
  for (const [once, to, subject, body, doubt, asked] of drafts.rows) {
    try {
      const answer = await rev0.call("tools.call", {
        role: "mail",
        tool: "send_message",
        arguments: { to: [String(to)], subject: String(subject || ""), body: String(body || "") },
        once,
      })
      const state = stateOf(answer, 0) || "sent"
      const now = new Date().toISOString()
      const status = { sent: "sent", failed: "failed", declined: "discarded" }[state] || "waiting"
      const unsure = state === "unsure" ? 1 : 0
      // Nothing new and asked a moment ago: no write, for each one wakes the jobs of drafts.
      if (status === "waiting" && unsure === doubt && asked > soon) continue
      statements.push({
        sql: "UPDATE draft SET status = ?, doubt = ?, asked_at = ?, decided_at = CASE WHEN ? = 'waiting' THEN decided_at ELSE ? END WHERE once = ? AND status = 'waiting'",
        params: [status, unsure, now, status, now, once],
      })
    } catch (e) {
      await rev0.call("log", { text: `A follow up could not be asked about: ${(e && e.message) || e}` })
      break
    }
  }
  if (statements.length) await rev0.call("db.batch", { statements })
}

// ---- to here ----

export default async function (params, rev0) {
  await remember(rev0, await rev0.call("settings.get", {}))
  await lookAtMail(rev0)
  const answer = await rev0.call("db.query", { sql: "SELECT count(*) FROM deal_wait WHERE waits", params: [] })
  const count = answer.rows[0][0]
  await rev0.call("badge.set", { count: Math.min(count, 9999) })
  await rev0.call("log", { text: `${count} deals wait for you` })
  return { waits: count }
}
