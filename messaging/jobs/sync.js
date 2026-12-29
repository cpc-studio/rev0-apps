// Reads WhatsApp through its connection and keeps a copy. Three jobs run this file: the timer
// (sync) and the page's Read (refresh) read the chats, their badge and what became of the
// messages sent from here; fetch-chat, given a chat_jid, reads that chat's messages. Nothing
// here marks a chat read on WhatsApp, and nothing is sent.

const PAGE = 200 // the most chats the connection gives at a time
const MINUTE = 60000
const DAY = 24 * 60 * MINUTE

/* ---------- what the connection answers ---------- */

// One JSON object for each text part, or several objects in one text.
function parseObjects(text) {
  const s = String(text || "")
  try {
    const v = JSON.parse(s)
    return Array.isArray(v) ? v : [v]
  } catch (e) {}
  const out = []
  let depth = 0, start = -1, inside = false, escaped = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (inside) {
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inside = false
    } else if (ch === '"') inside = true
    else if (ch === "{") {
      if (depth++ === 0) start = i
    } else if (ch === "}" && --depth === 0 && start >= 0) {
      try { out.push(JSON.parse(s.slice(start, i + 1))) } catch (e) {}
      start = -1
    }
  }
  return out
}

function asList(v, key) {
  if (v == null) return []
  if (Array.isArray(v)) return v
  if (typeof v === "string") return parseObjects(v)
  if (Array.isArray(v.content)) {
    return v.content.flatMap((part) => (part && typeof part.text === "string" ? parseObjects(part.text) : []))
      .flatMap((o) => (Array.isArray(o) ? o : o && Array.isArray(o[key]) ? o[key] : [o]))
  }
  if (v.structuredContent) return asList(v.structuredContent, key)
  if (v.result !== undefined) return asList(v.result, key)
  return Array.isArray(v[key]) ? v[key] : [v]
}

function isoTime(v) {
  if (v == null || v === "") return null
  const n = typeof v === "number" ? v : /^\d+$/.test(String(v).trim()) ? Number(v) : NaN
  if (!Number.isNaN(n)) return new Date(n < 1e12 ? n * 1000 : n).toISOString()
  const at = Date.parse(String(v).trim())
  return Number.isNaN(at) ? null : new Date(at).toISOString()
}

/* ---------- the tables ---------- */

async function rows(rev0, sql, params) {
  const answer = await rev0.call("db.query", { sql, params: params || [] })
  const cols = (answer && answer.columns) || []
  return ((answer && answer.rows) || []).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])))
}

async function write(rev0, statements) {
  for (let i = 0; i < statements.length; i += 500) {
    await rev0.call("db.batch", { statements: statements.slice(i, i + 500) })
  }
}

const getMeta = async (rev0, key) => ((await rows(rev0, "SELECT value FROM sync_meta WHERE key = ?1", [key]))[0] || {}).value || ""

const setMeta = (rev0, values) => write(rev0, Object.entries(values).map(([key, value]) => ({
  sql: "INSERT INTO sync_meta (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  params: [key, String(value)],
})))

/* ---------- the chats ---------- */

// The number of a chat, when its id is one. A newer id (@lid) looks like a number and is none.
function phoneOf(jid) {
  if (jid.endsWith("@g.us")) return "Group"
  const m = /^(\d{7,15})@s\.whatsapp\.net$/.exec(jid)
  return m ? "+" + m[1] : ""
}

function nameOf(c, jid) {
  const name = String(c.name || "").trim()
  return name && !/^\+?\d+$/.test(name) && name !== "Unknown Chat" ? name : phoneOf(jid)
}

// The first `n` characters, none of them cut in two: half an emoji is no text to the board.
const first = (text, n) => Array.from(String(text == null ? "" : text).trim()).slice(0, n).join("")

// A chat's line. Never back to an older one: a read that took long ends after a quicker one.
const CHAT = "INSERT INTO chat (jid, name, phone, is_group, last_message_at, last_message_preview, last_sender_display, " +
  "last_is_from_me, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) ON CONFLICT (jid) DO UPDATE SET " +
  "name = excluded.name, phone = excluded.phone, is_group = excluded.is_group, last_sender_display = excluded.last_sender_display, " +
  "last_message_preview = CASE WHEN excluded.last_message_at IS chat.last_message_at " +
  "THEN COALESCE(excluded.last_message_preview, chat.last_message_preview) ELSE excluded.last_message_preview END, " +
  "last_kind = CASE WHEN excluded.last_message_at IS chat.last_message_at THEN chat.last_kind END, " +
  "last_seconds = CASE WHEN excluded.last_message_at IS chat.last_message_at THEN chat.last_seconds END, " +
  "assisted_at = CASE WHEN excluded.last_message_at IS chat.last_message_at THEN chat.assisted_at END, " +
  "last_is_from_me = excluded.last_is_from_me, last_message_at = excluded.last_message_at, updated_at = excluded.updated_at " +
  "WHERE chat.last_message_at IS NULL OR excluded.last_message_at >= chat.last_message_at"

function lineOf(c, now) {
  const jid = String(c.jid)
  const mine = c.last_is_from_me === true || c.last_is_from_me === 1
  const words = first(c.last_message, 300) || null
  // Something that is no message moved the chat: a new one is kept, a known one keeps its line.
  const known = c.last_is_from_me != null
  return {
    sql: known ? CHAT : CHAT.replace(/ON CONFLICT[\s\S]*$/, "ON CONFLICT (jid) DO NOTHING"),
    params: [jid, nameOf(c, jid), phoneOf(jid), c.is_group || jid.endsWith("@g.us") ? 1 : 0, isoTime(c.last_message_time), words,
      mine ? "Me" : String(c.last_sender == null ? "" : c.last_sender), mine || !known ? 1 : 0, now],
  }
}

// All the pages of chats, the newest first. The clock's read stops at the first page whose last
// chat it knows as it is: everything after it is older. One that ran out of time goes on where
// it was at the next read; a press reads every page again, unless all of them are known.
async function readChats(rev0, { manual, groups, until }) {
  const now = new Date().toISOString()
  const sign = groups ? "with groups" : "without groups"
  const whole = (await getMeta(rev0, "all_read")) === sign
  let on = Number(await getMeta(rev0, "read_on")) || 0
  const mirrored = new Set()
  let kept = 0, met = false
  for (let page = 0; ; page++) {
    const list = asList(await rev0.call("tools.call", {
      server: "whatsapp", tool: "list_chats", arguments: { limit: PAGE, page, include_last_message: true },
    }), "chats")
    const said = list.filter((c) => c && c.jid && isoTime(c.last_message_time))
    // A newer WhatsApp id (@lid) can mirror a phone chat: keep the phone one, which takes a reply.
    const mark = (c) => c.last_message_time + "|" + (c.last_message || "")
    said.filter((c) => String(c.jid).endsWith("@s.whatsapp.net")).forEach((c) => mirrored.add(mark(c)))
    const mine = said.filter((c) => (groups || !(c.is_group || String(c.jid).endsWith("@g.us"))) &&
      !(String(c.jid).endsWith("@lid") && mirrored.has(mark(c))))
    const last = mine[mine.length - 1]
    const was = last && (await rows(rev0, "SELECT last_message_at AS at FROM chat WHERE jid = ?1", [String(last.jid)]))[0]
    await write(rev0, mine.map((c) => lineOf(c, now)))
    kept += mine.length
    if (list.length < PAGE) return setMeta(rev0, { all_read: sign, read_on: "" }).then(() => kept)
    if (was && was.at >= isoTime(last.last_message_time)) {
      met = true
      if (whole && !manual) return kept
      if (on > page) {
        page = on - 1
        on = 0
        continue
      }
    }
    if (Date.now() > until) return whole && met ? kept : setMeta(rev0, { all_read: "", read_on: page + 1 }).then(() => kept)
  }
}

/* ---------- the messages of a chat ---------- */

const KINDS = ["audio", "image", "video", "document", "sticker"]

function messageOf(m, jid, now) {
  if (!m || typeof m !== "object" || m.reaction_to_message_id || m.media_type === "reaction") return null
  const at = isoTime(m.timestamp) || now
  const body = String(m.content || "").trim()
  const kind = m.media_type ? (KINDS.includes(m.media_type) ? m.media_type : "other") : null
  if (!body && !kind) return null
  const mine = m.is_from_me === true || m.is_from_me === 1 ? 1 : 0
  const seconds = Math.round(Number(m.duration_seconds || m.duration || m.seconds)) || null
  return { id: String(m.id || jid + ":" + at), sender: String(m.sender_jid || ""), name: mine ? "Me" : String(m.sender_name || m.sender_display || m.sender_phone || ""), mine, body, at, kind, seconds }
}

// A message that a second chat of the same person has too stands in both, there under an id of its own.
const MESSAGE = "INSERT INTO message (id, chat_jid, sender_jid, sender_display, is_from_me, body, timestamp, created_at, kind, seconds) " +
  "VALUES (CASE WHEN EXISTS (SELECT 1 FROM message WHERE id = ?1 AND chat_jid <> ?2) THEN ?2 || ':' || ?1 ELSE ?1 END, " +
  "?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT (id) DO UPDATE SET " +
  "body = excluded.body, sender_display = excluded.sender_display, timestamp = excluded.timestamp, kind = excluded.kind, " +
  "seconds = COALESCE(excluded.seconds, message.seconds)"

// One page of a chat, the newest first: how many the connection gave, and from when to when.
async function readMessages(rev0, jid, page, limit) {
  const list = asList(await rev0.call("tools.call", {
    server: "whatsapp", tool: "list_messages", arguments: { chat_jid: jid, limit, page, include_context: false },
  }), "messages")
  const now = new Date().toISOString()
  // The oldest first. WhatsApp's connection gives the newest first, but those of one second in
  // the order they were said, and they keep it.
  const said = list.map((m) => messageOf(m, jid, now)).filter(Boolean).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  const times = list.map((m) => isoTime(m && m.timestamp)).filter(Boolean).sort()
  const last = said.reduce((a, m) => (!a || m.at >= a.at ? m : a), null)
  await write(rev0, said.map((m) => ({
    sql: MESSAGE, params: [m.id, jid, m.sender, m.name, m.mine, m.body, m.at, now, m.kind, m.seconds],
  })).concat(last ? [{
    sql: "UPDATE chat SET last_message_at = ?2, last_message_preview = ?3, last_is_from_me = ?4, last_kind = ?5, last_seconds = ?6, " +
      "assisted_at = CASE WHEN last_message_at IS ?2 THEN assisted_at END, updated_at = ?7 WHERE jid = ?1 AND (last_message_at IS NULL OR last_message_at <= ?2)",
    params: [jid, last.at, first(last.body, 300) || null, last.mine, last.kind, last.seconds, now],
  }] : [], await taken(rev0, jid)))
  return { count: list.length, oldest: times[0] || "", newest: times[times.length - 1] || "" }
}

// What came since the chat was last read, back until it meets what is kept; or, with `older`,
// one step further back than that. Out of time it answers `more` and where to go on: the page
// asks again, and until then the chat says that messages in between are missing.
async function fetchChat(rev0, p, until) {
  const jid = String(p.chat_jid).trim()
  const chat = (await rows(rev0, "SELECT read_from, read_to FROM chat WHERE jid = ?1", [jid]))[0] || {}
  const older = p.older === true && chat.read_to
  let page = Number(p.page) || 0
  let top = p.top || ""
  if (older && !page) {
    const kept = await rows(rev0, "SELECT COUNT(*) AS n FROM message WHERE chat_jid = ?1 AND state IS NULL AND timestamp >= ?2", [jid, chat.read_from || ""])
    page = Math.floor(kept[0].n / PAGE)
  }
  const done = async (from, to) => {
    await write(rev0, [{ sql: "UPDATE chat SET read_from = ?2, read_to = ?3 WHERE jid = ?1", params: [jid, from, to] }])
    return { ok: true, more: false }
  }
  for (;;) {
    const got = await readMessages(rev0, jid, page, PAGE)
    const start = got.count < PAGE
    if (older) {
      if (start) return done("", chat.read_to)
      if (got.oldest < chat.read_from) return done(got.oldest, chat.read_to)
    } else {
      if (!page) top = got.newest
      if (start) return done("", top)
      if (!chat.read_to) return done(got.oldest, top)
      if (got.oldest < chat.read_to) return done(chat.read_from, top)
    }
    page++
    if (Date.now() > until) return { ok: true, more: true, page, top }
  }
}

// A chat's last word without words is named, a message sent from here meets its own, and the
// chats to summarize are read, opened or not.
async function readSome(rev0, vals, until) {
  const week = new Date(Date.now() - 7 * DAY).toISOString()
  const asked = await rows(rev0,
    "SELECT jid, last_message_at AS at FROM chat WHERE last_message_at >= ?1 AND last_message_preview IS NULL AND last_kind IS NULL " +
    "UNION SELECT chat_jid, timestamp FROM message WHERE state IN ('sent', 'sending', 'unsure', 'failed') AND timestamp >= ?2 " +
    "UNION SELECT jid, last_message_at FROM chat WHERE last_message_at >= ?1 AND assisted_at IS NULL " +
    "AND (?3 OR (?4 AND jid IN (SELECT jid FROM waiting))) " +
    "AND NOT EXISTS (SELECT 1 FROM message m WHERE m.chat_jid = chat.jid AND m.timestamp >= chat.last_message_at) ORDER BY 2 DESC LIMIT 20",
    [week, new Date(Date.now() - DAY).toISOString(), vals.meetings === true ? 1 : 0, vals.summaries === true ? 1 : 0])
  for (const jid of new Set(asked.map((c) => c.jid))) {
    if (Date.now() > until) return
    await readMessages(rev0, jid, 0, 20)
    // Whatever it is, it is not asked again and again.
    await write(rev0, [{ sql: "UPDATE chat SET last_kind = 'other' WHERE jid = ?1 AND last_message_preview IS NULL AND last_kind IS NULL", params: [jid] }])
  }
}

/* ---------- the messages sent from here ---------- */

// WhatsApp's own message takes the place of the one sent from here: the same words, from you,
// around the time it left, seen here only after the press (its row is a later one). While one is
// leaving, only a message as new as the press is its own. Each takes one place only, and one that
// did not leave chooses last. Written with the messages that were read: the two never stand in
// the chat together.
async function taken(rev0, jid) {
  const mine = await rows(rev0, "SELECT id, body, timestamp, state, answers, COALESCE(heard_at, timestamp) AS heard FROM message " +
    "WHERE chat_jid = ?1 AND state IN ('sent', 'sending', 'unsure', 'failed') ORDER BY state = 'failed', state <> 'sent', timestamp", [jid])
  return mine.flatMap((m) => {
    const from = new Date(Date.parse(m.timestamp) - (m.state === "sending" ? 5000 : 2 * MINUTE)).toISOString()
    const to = new Date((m.state === "sending" ? Date.now() : Date.parse(m.heard)) + 2 * MINUTE).toISOString()
    return [
      { sql: "UPDATE message SET sent_as = ?1 WHERE id = (SELECT id FROM message WHERE chat_jid = ?2 AND is_from_me = 1 AND state IS NULL " +
        "AND sent_as IS NULL AND body = ?3 AND timestamp BETWEEN ?4 AND ?5 " +
        "AND (?1 NOT LIKE 'out-%' OR rowid > (SELECT rowid FROM message WHERE id = ?1)) ORDER BY timestamp LIMIT 1) " +
        "AND NOT EXISTS (SELECT 1 FROM message WHERE sent_as = ?1)", params: [m.id, jid, m.body, from, to] },
      { sql: "UPDATE chat SET replied_to = MAX(COALESCE(replied_to, ''), ?2) WHERE jid = ?1 AND ?2 <> '' AND EXISTS (SELECT 1 FROM message WHERE sent_as = ?3)",
        params: [jid, m.answers || "", m.id] },
      { sql: "DELETE FROM message WHERE id = ?1 AND EXISTS (SELECT 1 FROM message WHERE sent_as = ?1)", params: [m.id] },
    ]
  })
}

const answered = (jid, answers) => ({
  sql: "UPDATE chat SET replied_to = MAX(COALESCE(replied_to, ''), ?2) WHERE jid = ?1 AND ?2 <> ''", params: [jid, answers || ""],
})

// Did it leave? The same rule as the page's (ui/send.js). `spent`: its word is used up, so the
// next press takes a new one.
function became(answer) {
  if (answer && answer.outbox != null) return { state: answer.state || "waiting", why: "", spent: answer.state === "unsure" }
  const said = asList(answer, "answers")[0] || {}
  if (said.success !== false) return { state: "sent", why: "", spent: false }
  const why = String(said.message || "")
  const never = /refused|NewConnection|ConnectTimeout|not connected|not logged/i.test(why)
  return { state: !never && /tim(e|ed).?out|disconnected|deadline|aborted|reset|closed|broken pipe|HTTP 50[24]|parsing|unexpected/i.test(why) ? "unsure" : "failed", why, spent: true }
}

// What became of the messages whose page was gone before the answer came: how many are known
// now. Asked with its own word and nobody's click, the board only says it; it knows the word
// for a day after the message left.
async function settled(rev0) {
  const quiet = new Date(Date.now() - MINUTE).toISOString()
  const known = new Date(Date.now() - 20 * 60 * MINUTE).toISOString()
  const mine = await rows(rev0, "SELECT id, chat_jid, body, state, tries, answers, COALESCE(heard_at, created_at) AS heard FROM message " +
    "WHERE state IN ('sending', 'waiting') AND COALESCE(heard_at, created_at) < ?1 ORDER BY created_at LIMIT 20", [quiet])
  let told = 0
  for (const m of mine) {
    let now = { state: "unsure", why: "", spent: true }
    if (m.heard > known) {
      try {
        now = became(await rev0.call("tools.call", {
          server: "whatsapp", tool: "send_message", arguments: { recipient: m.chat_jid, message: m.body }, once: "message:" + m.id + ":" + m.tries,
        }))
      } catch (e) {
        if (!e || e.code !== "failed") continue
        now = { state: "failed", why: String(e.message || ""), spent: false }
      }
    } else if (m.state === "waiting") continue
    if (now.state === m.state) continue
    told++
    await write(rev0, [{
      sql: "UPDATE message SET state = ?3, why = ?4, tries = tries + ?5, heard_at = ?6 WHERE id = ?1 AND tries = ?2 AND state IN ('sending', 'waiting')",
      params: [m.id, m.tries, now.state, now.why, now.spent ? 1 : 0, new Date().toISOString()],
    }].concat(now.state === "sent" ? [answered(m.chat_jid, m.answers)] : []))
  }
  return told
}

/* ---------- a read ---------- */

const FRENCH = {
  "Messaging": "Messagerie",
  "A new chat waits for your reply.": "Une nouvelle discussion attend votre réponse.",
  "{n} new chats wait for your reply.": "{n} nouvelles discussions attendent votre réponse.",
}

// The badge: the chats that wait, as the view and the share count them. `needs_reply` keeps who
// waited at the last count, so what a stopped run brought is still news to the next one.
async function counted(rev0, news, language) {
  const wait = await rows(rev0, "SELECT w.jid, c.needs_reply AS was FROM waiting w JOIN chat c ON c.jid = w.jid LIMIT 5000")
  await write(rev0, [{ sql: "UPDATE chat SET needs_reply = jid IN (SELECT jid FROM waiting) WHERE needs_reply <> (jid IN (SELECT jid FROM waiting))" }])
  await rev0.call("badge.set", { count: wait.length })
  const fresh = wait.filter((c) => !c.was).length
  if (fresh && news) {
    const say = (text) => ((language === "fr" && FRENCH[text]) || text).replace("{n}", fresh)
    await rev0.call("notify", { title: say("Messaging"), body: say(fresh === 1 ? "A new chat waits for your reply." : "{n} new chats wait for your reply.") })
  }
  return wait.length
}

export default async function (params, rev0) {
  const started = Date.now()
  const until = started + 18000 // the board stops a run after thirty seconds
  if (params && params.chat_jid) return fetchChat(rev0, params, until)

  const manual = Boolean(params && params.manual)
  const settings = (await rev0.call("settings.get", {})) || {}
  const vals = settings.values || {}
  const interval = vals.sync_minutes != null ? Number(vals.sync_minutes) : 5
  const last = await getMeta(rev0, "last_sync_at")
  // Only a chat that is new since the last whole read is news: not one an older page brings.
  const news = !manual && vals.notify !== false && (await getMeta(rev0, "all_read")) !== ""
  if (!manual) {
    // Only the clock asks: what a press asks for with the same word would leave.
    if (await settled(rev0)) await counted(rev0, news, settings.language)
    if (interval <= 0) return { ok: true, skipped: "manual_only" }
    if (last && started - Date.parse(last) < Math.max(1, interval - 0.5) * MINUTE) return { ok: true, skipped: "interval_not_elapsed" }
  }

  // The language is kept for what other apps read of a chat (share.chats).
  await setMeta(rev0, { last_run_at: new Date(started).toISOString(), language: settings.language || "en" })
  let chats
  try {
    chats = await readChats(rev0, { manual, groups: vals.include_groups !== false, until })
    await readSome(rev0, vals, until)
  } catch (e) {
    // Kept for the page's notice. Never connected yet ends the run quietly: the page says so.
    // Anything else fails it, a connection that was taken away too: the board and Home say it.
    const error = (e && (e.message || e.code)) || String(e)
    const code = (e && e.code) || ""
    await setMeta(rev0, { last_error: error, last_error_code: code })
    if (code !== "not_allowed" || last) throw e
    await rev0.call("log", { text: "The WhatsApp connection was refused: " + error })
    return { ok: false, refused: true, error }
  }
  await setMeta(rev0, { last_sync_at: new Date().toISOString(), last_error: "", last_error_code: "" })

  const wait = await counted(rev0, news, settings.language)
  await rev0.call("log", { text: "Read " + chats + " chats in " + Math.round((Date.now() - started) / 1000) + "s, " + wait + " wait for a reply." })
  return { ok: true, chats, waiting: wait }
}
