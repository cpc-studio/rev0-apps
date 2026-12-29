// After a write to the draft table: each draft whose status is draft is readied through the
// mail connection (mode ask). Nobody clicked for it, so the board keeps it for the human's
// Send: the draft is then waiting (ready to send) with the board's item id, and the Follow
// ups page shows it with Send and Discard. Each draft gives its own word (`once`), so a run
// that was stopped and starts again finds the same mail: it never leaves twice.

function parse(value) {
  if (typeof value !== "string") return value
  try {
    return JSON.parse(value)
  } catch (e) {
    return value
  }
}

// tools.call answers { result, text }; result may be the tool's JSON, a JSON string or MCP
// content [{ type: "text", text }] holding JSON. One that did not clearly leave holds
// { outbox, state }; one that left is what the service said.
function outboxOf(value, depth) {
  if (value == null || depth > 4) return null
  value = parse(value)
  if (Array.isArray(value)) {
    for (const part of value) {
      const found = outboxOf(part && part.type === "text" ? part.text : part, depth + 1)
      if (found) return found
    }
    return null
  }
  if (typeof value !== "object") return null
  if (value.outbox != null && typeof value.outbox !== "object") return { id: String(value.outbox), state: value.state || "waiting" }
  if (value.outbox_id != null) return { id: String(value.outbox_id), state: value.state || "waiting" }
  return outboxOf(value.result, depth + 1) || outboxOf(value.content, depth + 1) || outboxOf(value.outbox, depth + 1)
}

const STATUS = { sent: "sent", failed: "failed", declined: "discarded" }

export default async function (params, rev0) {
  const answer = await rev0.call("db.query", {
    sql: "SELECT id, to_email, subject, body, once FROM draft WHERE status = 'draft' ORDER BY id LIMIT 200",
    params: [],
  })
  let queued = 0
  const failed = []
  for (const [id, to, subject, body, once] of answer.rows) {
    if (!to || !String(to).includes("@")) {
      failed.push({ draft: id, error: "It has no email address to send to." })
      continue
    }
    try {
      const kept = outboxOf(
        await rev0.call("tools.call", {
          role: "mail",
          tool: "send_message",
          arguments: { to: [String(to)], subject: String(subject || ""), body: String(body || "") },
          once,
        }),
        0,
      )
      const now = new Date().toISOString()
      const status = kept ? STATUS[kept.state] || "waiting" : "sent"
      const statements = [
        {
          sql:
            "UPDATE draft SET status = ?, outbox_id = ?, doubt = ?, asked_at = ?, decided_at = ? " +
            "WHERE once = ? AND status = 'draft'",
          params: [status, kept && kept.id, kept && kept.state === "unsure" ? 1 : 0, now, status === "waiting" ? null : now, once],
        },
      ]
      // Deleted or thrown away while it was readied: the app lets go of the mail there too.
      if (kept && status === "waiting") {
        statements.push({
          sql: "INSERT OR IGNORE INTO let_go_log (outbox_id) SELECT ?1 WHERE NOT EXISTS (SELECT 1 FROM draft WHERE outbox_id = ?1 AND status = 'waiting')",
          params: [kept.id],
        })
      }
      await rev0.call("db.batch", { statements })
      queued++
    } catch (e) {
      const message = (e && e.message) || String(e)
      failed.push({ draft: id, error: message })
      await rev0.call("log", { text: `Draft ${id} stays a draft: ${message}` })
    }
  }
  await rev0.call("log", { text: `${queued} follow ups are ready to send, ${failed.length} could not be readied.` })
  return { queued, failed }
}
