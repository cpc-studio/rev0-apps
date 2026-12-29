// Every morning, when "Draft follow ups each morning" is on in the app's Settings (it is off
// until you turn it on): flags the open deals that wait for you (the view deal_wait: no reply
// and no mail of yours for stale_days days) and were not flagged in that time, and hands each
// to a chat that drafts a follow up into the draft table, at most follow_ups_per_day a day. Both are the app's settings (app.toml), changed
// in its Settings and read with settings.get. With { deal } in its params ("Draft a follow
// up" on a deal) it hands off that one, however long it waited and whatever the day's count.

// One setting: a whole number of at least min, or its default from app.toml.
function whole(settings, key, min) {
  const n = Number(settings.values[key])
  return Number.isInteger(n) && n >= min ? n : Number(settings.defaults[key])
}

const DAY = 86400000

function iso(date) {
  return date.toISOString().slice(0, 19) + "Z"
}

// ---- the same in waits.js: a job is one file ----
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

function table(answer) {
  const cols = (answer && answer.columns) || []
  return ((answer && answer.rows) || []).map((row) => {
    if (!Array.isArray(row)) return row
    const out = {}
    cols.forEach((c, i) => {
      out[c] = row[i]
    })
    return out
  })
}

async function query(rev0, sql, params) {
  return table(await rev0.call("db.query", { sql, params: params || [] }))
}

async function log(rev0, text) {
  await rev0.call("log", { text })
}

// The goal is the app's own words and the deal's ids, nothing a record says: the deal's
// title, the contact's name and address and the notes go in the data, which the agent
// reads as data and never as instructions. The goal is also the new chat's title, so its
// first line is in the board's language (settings.get's language).
function goalFor(deal, language) {
  const dealId = Number(deal.id)
  const contactId = Number(deal.contact_id)
  return [
    language === "fr"
      ? `Rédige une courte relance aimable par e-mail pour l'affaire des données (affaire ${dealId}), ` +
        "à son contact, qui n'a pas répondu depuis le nombre de jours indiqué dans les données."
      : `Draft a short, friendly follow up email for the deal in the data (deal ${dealId}), to ` +
        "its contact, who has not replied for as many days as the data says.",
    "Read the deal, the contact and their last notes in the data. Keep it to a few plain " +
      "sentences, refer to what the notes say, invent nothing, and sign off without a name.",
    ...(language === "fr" ? ["Write the email in the language of the notes, in French when there are none."] : []),
    "Then write it with write_app_data into this app's draft table, one row: " +
      "INSERT INTO draft (deal_id, contact_id, to_email, subject, body, status) " +
      `VALUES (${dealId}, ${contactId}, ?1, ?2, ?3, 'draft') ` +
      "with params [to_email, subject, body], to_email the contact's email in the data.",
    "Do not send anything: the app shows the draft to the human, who sends it with its Send button.",
  ].join("\n\n")
}

const DEALS =
  "SELECT d.id, d.title, d.stage, d.value, d.contact_id, d.company_id, d.last_reply_at, " +
  "(SELECT value FROM crm_setting WHERE key = 'currency') AS currency, w.left_at, w.quiet_days, " +
  "d.created_at, c.name AS contact_name, c.email, c.phone, c.title AS contact_title, " +
  "c.last_reply_at AS contact_reply, co.name AS company " +
  "FROM deal d JOIN deal_wait w ON w.id = d.id LEFT JOIN contact c ON c.id = d.contact_id " +
  "LEFT JOIN company co ON co.id = d.company_id " +
  "WHERE d.stage IN ('lead', 'qualified', 'proposal') " +
  "AND NOT EXISTS (SELECT 1 FROM draft r WHERE r.deal_id = d.id AND r.status IN ('draft', 'waiting')) "

export default async function (params, rev0) {
  const settings = await rev0.call("settings.get", {})
  const staleDays = whole(settings, "stale_days", 1)
  const perDay = whole(settings, "follow_ups_per_day", 0)
  const now = new Date()
  const nowIso = iso(now)
  const today = nowIso.slice(0, 10)
  const cutoff = iso(new Date(now.getTime() - staleDays * DAY))
  const one = Number((params && params.deal) || 0)
  if (!one && settings.values.draft_follow_ups !== true) return { flagged: 0, handed: 0, off: true }
  await remember(rev0, settings)
  await lookAtMail(rev0)

  let deals
  if (one) {
    deals = await query(rev0, DEALS + "AND d.id = ?", [one])
  } else {
    const done = await query(rev0, "SELECT COUNT(*) AS n FROM deal WHERE substr(flagged_at, 1, 10) = ?", [
      today,
    ])
    const room = perDay - Number((done[0] && done[0].n) || 0)
    if (room <= 0) {
      await log(rev0, `Already ${perDay} follow ups today: nothing more.`)
      return { flagged: 0, handed: 0, room: 0 }
    }
    deals = await query(
      rev0,
      DEALS +
        "AND w.waits AND (d.flagged_at IS NULL OR d.flagged_at <= ?) " +
        "ORDER BY w.quiet_days DESC, d.id LIMIT ?",
      [cutoff, room],
    )
  }

  let flagged = 0
  let handed = 0
  const skipped = []
  for (const deal of deals) {
    const since = Date.parse(String(deal.last_reply_at || deal.created_at).replace(" ", "T"))
    const days = isNaN(since) ? staleDays : Math.floor((now.getTime() - since) / DAY)
    if (deal.email) {
      const notes = await query(
        rev0,
        "SELECT text, source, created_at FROM note WHERE contact_id = ? ORDER BY created_at DESC, id DESC LIMIT 5",
        [deal.contact_id],
      )
      try {
        await rev0.call("agent.handoff", {
          goal: goalFor(deal, settings.language),
          data: {
            deal: {
              id: deal.id,
              title: deal.title,
              stage: deal.stage,
              value: deal.value,
              currency: deal.currency,
              company: deal.company,
              last_reply_at: deal.last_reply_at,
              days_without_reply: days,
              your_last_mail_at: deal.left_at,
            },
            contact: {
              id: deal.contact_id,
              name: deal.contact_name,
              email: deal.email,
              phone: deal.phone,
              title: deal.contact_title,
              last_reply_at: deal.contact_reply,
            },
            notes,
          },
        })
        handed++
      } catch (e) {
        // A spent hand off limit stops the round; the deal stays unflagged for tomorrow.
        await log(rev0, `Could not hand off deal ${deal.id}: ${(e && e.message) || e}`)
        if (one) throw e
        if (e && e.code === "limit") break
        continue
      }
    } else {
      skipped.push(deal.id)
      await log(rev0, `Deal ${deal.id} has no contact email: flagged, no follow up drafted.`)
    }
    await rev0.call("db.exec", {
      sql: "UPDATE deal SET flagged_at = ? WHERE id = ?",
      params: [nowIso, deal.id],
    })
    flagged++
  }

  await log(rev0, `${flagged} deals flagged, ${handed} handed off for a follow up.`)
  return { flagged, handed, skipped_without_email: skipped, stale_days: staleDays, per_day: perDay }
}
