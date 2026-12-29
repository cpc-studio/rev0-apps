// The agent tool create_event: puts an event in your calendar through the calendar role.
// The role is in ask mode: asked for in a chat with you it is made at once, and an agent working
// on its own leaves it as a draft in the app for your Send. meet adds a Google Meet link.
// A time without an offset is the human's own: the board names their time zone beside it.

const DAY = 86400000
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

// A local date time as the calendar takes it: 2026-12-18T10:30:00, or with its offset.
function moment(value, what) {
  const text = String(value == null ? "" : value).trim()
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(text)) {
    throw new Error(`The ${what} "${text}" is not a date and time such as 2026-12-18T10:30:00.`)
  }
  return /T\d{2}:\d{2}$/.test(text) ? text + ":00" : text
}

// The first `max` characters, whole ones: half an emoji is a broken sign.
const cut = (value, max) => Array.from(String(value == null ? "" : value)).slice(0, max).join("")

// The word that names this very event (FNV 1a in base 36): asked for again, it is not made twice.
function word(invite) {
  let h = 0x811c9dc5
  for (const c of JSON.stringify(invite)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0
  return "event:" + h.toString(36)
}

// When the event of this word was made, or null. The board answers a word it knows as it did the
// first time, so the app remembers by itself which ones it made: for as long as the board does.
async function madeAt(rev0, once) {
  const found = await rev0.call("db.query", { sql: "SELECT value FROM state WHERE key = ?1 AND value > ?2", params: ["made:" + once, new Date(Date.now() - DAY).toISOString()] })
  return (found && found.rows && found.rows[0] && found.rows[0][0]) || null
}

function remember(rev0, once) {
  const now = Date.now()
  return rev0.call("db.batch", { statements: [
    { sql: "DELETE FROM state WHERE key LIKE 'made:%' AND value <= ?1", params: [new Date(now - DAY).toISOString()] },
    { sql: "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value", params: ["made:" + once, new Date(now).toISOString()] },
  ] })
}

// What the event came to when the calendar did not simply take it.
const STATES = {
  waiting: { ok: true, waiting: true, said: "An event waits as a draft for your Send." },
  sending: { ok: true, said: "The event is on its way to the calendar." },
  sent: { ok: true, said: "This event was created already: it is not made twice." },
  unsure: { ok: false, said: "It may have been created: the calendar never answered. Look in the calendar before you try again." },
  failed: { ok: false, said: "The calendar did not take the event. It is kept in the app, where the human can try it again." },
  declined: { ok: false, said: "The human discarded this event." },
}

export default async function (params, rev0) {
  const p = params || {}
  const summary = cut(String(p.title == null ? "" : p.title).trim(), 300)
  if (!summary) throw new Error("An event needs a title.")
  const startTime = moment(p.start, "start")
  const endTime = moment(p.end, "end")
  if (Date.parse(endTime) <= Date.parse(startTime)) throw new Error("The end must come after the start.")
  const guests = (Array.isArray(p.guests) ? p.guests : []).map((g) => String(g || "").trim()).filter(Boolean)
  const bad = guests.filter((g) => !EMAIL.test(g))
  if (bad.length) throw new Error(`These do not look like emails: ${bad.join(", ")}`)
  const invite = {
    summary,
    startTime,
    endTime,
    attendees: guests.map((email) => ({ email })),
    description: cut(p.description, 8000),
  }
  if (p.location) invite.location = cut(p.location, 300)
  if (p.meet === true) invite.addGoogleMeetUrl = true
  const once = word(invite) + (p.again === true ? ":" + Date.now().toString(36) : "")
  const before = await madeAt(rev0, once)
  let answer
  try {
    answer = await rev0.call("tools.call", { role: "calendar", tool: "create_event", arguments: invite, once })
  } catch (e) {
    const message = (e && e.message) || String(e)
    await rev0.call("log", { text: "Not sent: " + message })
    if (e && e.code === "not_allowed") return { ok: false, refused: true, error: message }
    throw e
  }
  if (!answer || answer.outbox == null) {
    const event = answer && answer.result !== undefined ? answer.result : answer
    if (before) {
      const note = `This event was created already, at ${before}: nothing new was made. If it is gone from the calendar and wanted again, ask once more with again set to true.`
      await rev0.call("log", { text: "Asked for again: the event was made before." })
      return { ok: true, waiting: false, outbox: null, event, note }
    }
    await remember(rev0, once)
    await rev0.call("log", { text: "The calendar took an event at once." })
    return { ok: true, waiting: false, outbox: null, event }
  }
  const state = STATES[answer.state] ? answer.state : "waiting"
  const { ok, waiting, said } = STATES[state]
  await rev0.call("log", { text: said })
  return { ok, waiting: Boolean(waiting), outbox: String(answer.outbox), state, event: null, [ok ? "note" : "error"]: said }
}
