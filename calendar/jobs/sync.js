// Reads the calendar into the app's own rows. "sync" and "refresh" read from six days back (all of
// this week, whatever day it is) to eight days ahead each time, then the month before and the three
// months after when their last read is old; "read-days" reads the days somebody is looking at. Each
// account is read by itself: one that fails leaves the others alone and is named. What a read did
// not find is gone from the calendar, so it leaves here too; two reads of the same days never mix,
// the later one holds. With nothing connected yet (code "not_allowed") the run ends without failing,
// its words kept as last_notice. Any other failure is the run's, made with what refused it as its
// cause: the board finds out why from that, says it over the page and offers what mends it.

const HOUR = 3600000
// The board ends a run after 30 s: past this no other read begins, the next run goes on.
const SPEND = 14000
// A whole day begins at the midnight of the calendar's zone, which this job does not know: no two
// clocks are further apart than this.
const APART = 26 * HOUR
const PAGE = 250
const PAGES = 12
// The CRM lookups one run makes at most, so a full week never floods the board.
const LOOKUPS = 20
const CRM = "crm.leads"
const OWN = "https://www.googleapis.com/calendar/v3/calendars/primary/events"

function said(e) {
  return (e && e.message) || String(e)
}

// Midnight of the day `days` from today, as a moment.
function midnight(now, days) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days).getTime()
}

// ---------- what the calendar answers ----------

function parsed(text) {
  const t = text.trim()
  if (t.charAt(0) !== "{" && t.charAt(0) !== "[") return text
  try {
    return JSON.parse(t)
  } catch (e) {
    return text
  }
}

// The words of MCP content, read as the JSON they hold.
function contentOf(list, depth) {
  const texts = list.filter((c) => c && c.type === "text" && typeof c.text === "string")
  if (!texts.length || texts.length !== list.length) return null
  for (const c of texts) {
    const inner = unwrap(c.text, depth + 1)
    if (inner && typeof inner === "object") return inner
  }
  return null
}

// The tool's answer, read loosely: JSON, a JSON string, or MCP content holding JSON.
function unwrap(value, depth) {
  if (depth > 4 || value === null || value === undefined) return value
  if (typeof value === "string") {
    const read = parsed(value)
    return read === value ? value : unwrap(read, depth + 1)
  }
  if (Array.isArray(value)) return contentOf(value, depth) || value
  if (typeof value !== "object" || value.events || value.items) return value
  if (Array.isArray(value.content)) {
    const inner = contentOf(value.content, depth)
    if (inner && !Array.isArray(inner)) return inner
  }
  if (value.structuredContent && typeof value.structuredContent === "object") return unwrap(value.structuredContent, depth + 1)
  return value
}

// One page of events: { events, next }.
function pageOf(answer) {
  let r = unwrap(answer && answer.result, 0)
  if ((!r || typeof r !== "object") && answer && answer.text) r = unwrap(answer.text, 0)
  if (r && !Array.isArray(r) && !r.events && !r.items && r.result) r = unwrap(r.result, 0)
  if (Array.isArray(r)) return { events: r, next: null }
  const events = r && (Array.isArray(r.events) ? r.events : r.items)
  if (Array.isArray(events)) return { events, next: r.nextPageToken || null }
  // A calendar with nothing on these days may answer with no list at all.
  if (r && typeof r === "object" && !Object.keys(r).filter((k) => !/^(nextPageToken|timeZone|kind|summary)$/.test(k)).length) return { events: [], next: r.nextPageToken || null }
  throw new Error("The calendar answered in a shape this app does not read (no events or items).")
}

function when(v) {
  const at = typeof v === "string" ? v : String((v && (v.dateTime || v.date)) || "")
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(at)
  const ms = day ? new Date(+day[1], +day[2] - 1, +day[3]).getTime() : Date.parse(at)
  return { at, allDay: Boolean(day), ms: isNaN(ms) ? 0 : ms }
}

function person(p) {
  if (!p) return ""
  if (typeof p === "string") return p
  return p.email || p.displayName || ""
}

function guest(a) {
  const it = { email: (a && a.email) || (typeof a === "string" ? a : ""), name: (a && a.displayName) || "", status: (a && a.responseStatus) || "" }
  if (a && a.self) it.self = true
  return it
}

// The answer the person gave themselves, never a guest's: theirs is the entry the calendar
// marks as this copy's own, or the one with the account's address.
function ownAnswer(e, guests, account) {
  const own = guests.find((g) => g.self) || guests.find((g) => account && g.email.toLowerCase() === account.toLowerCase())
  return String((own && own.status) || e.myResponseStatus || "")
}

function isFree(e) {
  return e.transparency === "transparent" || /free/i.test(String(e.availability || e.showAs || ""))
}

// An event as its row, in the order of COLUMNS; null for one with no time or that is cancelled.
const COLUMNS = ["id", "title", "start_at", "end_at", "all_day", "location", "description", "attendees", "organizer", "url", "answer", "free", "uid", "series", "starts", "ends"]
function row(e, source) {
  if (!e || !e.id || e.status === "cancelled") return null
  const start = when(e.start || e.startTime)
  if (!start.ms) return null
  const end = when(e.end || e.endTime)
  const guests = (Array.isArray(e.attendees) ? e.attendees : []).map(guest)
  return [
    source.prefix + e.id, String(e.summary || e.title || ""), start.at, end.at || start.at, start.allDay ? 1 : 0,
    e.location || "", e.description || "", JSON.stringify(guests), person(e.organizer), e.htmlLink || e.url || "",
    ownAnswer(e, guests, source.account), isFree(e) ? 1 : 0, String(e.iCalUID || ""), String(e.recurringEventId || ""),
    start.ms, Math.max(end.ms, start.ms),
  ]
}

// ---------- where it is read ----------

// What an answer that is no yes says, in its own sentence: the code around it is for nobody.
function sentence(body) {
  try {
    const said = JSON.parse(body).error
    return String(said.message || said)
  } catch (e) {
    return String(body || "").slice(0, 200)
  }
}

// Google was not reached at all: offline, or no answer in time. The board's words name the
// address and the code of the computer, which are no help to who reads their week.
function unreached(e) {
  if (!e || (e.code !== "failed" && e.code !== "timeout")) throw e
  throw new Error("Google Calendar could not be reached.", { cause: e })
}

async function readOwn(rev0, id, from, to, page) {
  const query = [["timeMin", new Date(from).toISOString()], ["timeMax", new Date(to).toISOString()], ["singleEvents", "true"], ["orderBy", "startTime"], ["maxResults", String(PAGE)]]
  if (page) query.push(["pageToken", page])
  const res = await rev0.call("fetch", {
    url: OWN + "?" + query.map((q) => q[0] + "=" + encodeURIComponent(q[1])).join("&"),
    headers: { Authorization: "Bearer {{secret:google" + (id ? ":" + id : "") + "}}" },
  }).catch(unreached)
  if (res.status < 200 || res.status >= 300) throw new Error("Google Calendar answered HTTP " + res.status + ": " + sentence(res.body))
  return pageOf({ result: JSON.parse(res.body || "{}") })
}

async function readRole(rev0, from, to, page) {
  const args = { startTime: new Date(from).toISOString(), endTime: new Date(to).toISOString(), orderBy: "startTime", pageSize: PAGE }
  if (page) args.pageToken = page
  return pageOf(await rev0.call("tools.call", { role: "calendar", tool: "list_events", arguments: args }))
}

// The accounts to read, and how: the app's own sign ins, else the connection of the role.
// `whole` says a read answers the events that began before its range and are still on.
async function sourcesOf(rev0) {
  const s = (await rev0.call("settings.get", {})) || {}
  const accounts = (s.sign_ins && Array.isArray(s.sign_ins.google) && s.sign_ins.google) || []
  if (accounts.length) {
    const many = accounts.length > 1
    return accounts.map((a) => ({
      account: a.account || a.id, prefix: many ? a.id + ":" : "", whole: true, stays: HOUR,
      read: (from, to, page) => readOwn(rev0, a.id, from, to, page),
    }))
  }
  if (s.secrets && s.secrets.google === true) {
    return [{ account: "", prefix: "", whole: true, stays: HOUR, read: (from, to, page) => readOwn(rev0, "", from, to, page) }]
  }
  const name = (s.connections && s.connections.calendar) || ""
  return [{ account: "", prefix: "", whole: false, stays: 6 * HOUR, name, read: (from, to, page) => readRole(rev0, from, to, page) }]
}

// Every event of the range, page after page. `to` is how far the list is whole: a list cut
// by the time or by its length is, up to the start of its last event. A little more is asked
// than the range, so a whole day at its edge is there wherever its calendar's midnight is; what
// is beside the range is left to the reads of those days.
async function readRange(source, range, until) {
  const read = await readWide(source, range.from - APART, range.to + APART, until)
  const inside = (r) => r[14] < range.to && (r[15] > range.from || r[14] >= range.from)
  return { rows: read.rows.filter(inside), to: Math.max(range.from, Math.min(range.to, read.to)) }
}

async function readWide(source, first, to, until) {
  const rows = new Map()
  let from = first
  let page = null
  for (let n = 0; n < PAGES; n++) {
    const told = await source.read(from, to, page)
    const read = told.events.map((e) => row(e, source)).filter(Boolean)
    read.forEach((r) => rows.set(r[0], r))
    const last = read.reduce((most, r) => Math.max(most, r[14]), from)
    page = told.next
    if (!page && (told.events.length < PAGE || last <= from)) return { rows: [...rows.values()], to }
    // A calendar that gives no more pages is asked again from its last event on.
    if (!page) from = last
    if (Date.now() > until) return { rows: [...rows.values()], to: last }
  }
  return { rows: [...rows.values()], to: Math.max(first, ...[...rows.values()].map((r) => r[14])) }
}

// ---------- what is kept ----------

const LATER = "NOT EXISTS (SELECT 1 FROM days_read AS later WHERE later.account = ?1 AND later.starts < ?3 AND later.ends > ?2 AND later.began > ?4)"

// One range of one account, all of it or nothing: what came, without what is gone, and the
// range as read. Nothing where a read that began later was here first.
function keepRange(source, range, read, began) {
  const at = [source.account, range.from, read.to, began]
  const list = JSON.stringify(read.rows)
  const cells = COLUMNS.map((_, i) => "it.value ->> " + i)
  const news = COLUMNS.slice(1).concat("account")
  const statements = [{
    sql: `INSERT INTO event (${COLUMNS.join(", ")}, account, synced_at) SELECT ${cells.join(", ")}, ?1, ?4 FROM json_each(?5) AS it WHERE ${LATER} ` +
      `ON CONFLICT (id) DO UPDATE SET ${news.concat("synced_at").map((c) => c + " = excluded." + c).join(", ")} ` +
      `WHERE (${news.map((c) => "event." + c).join(", ")}) IS NOT (${news.map((c) => "excluded." + c).join(", ")})`,
    params: at.concat(list),
  }]
  if (read.to <= range.from) return statements
  const gone = source.whole ? "starts < ?3 AND (ends > ?2 OR starts >= ?2)" : "starts >= ?2 AND starts < ?3"
  return statements.concat([
    { sql: `DELETE FROM event WHERE account = ?1 AND ${gone} AND id NOT IN (SELECT it.value ->> 0 FROM json_each(?5) AS it) AND ${LATER}`, params: at.concat(list) },
    { sql: `DELETE FROM days_read WHERE account = ?1 AND starts >= ?2 AND ends <= ?3 AND began <= ?4`, params: at },
    { sql: `UPDATE days_read SET ends = ?2 WHERE account = ?1 AND starts < ?2 AND ends > ?2 AND ends <= ?3 AND began <= ?4`, params: at },
    { sql: `UPDATE days_read SET starts = ?3 WHERE account = ?1 AND starts >= ?2 AND starts < ?3 AND ends > ?3 AND began <= ?4`, params: at },
    { sql: `INSERT INTO days_read (account, starts, ends, began) SELECT ?1, ?2, ?3, ?4 WHERE ${LATER}`, params: at },
  ])
}

function stateRow(key, value) {
  return {
    sql: "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE value IS NOT excluded.value",
    params: [key, value],
  }
}

function keep(rev0, values) {
  return rev0.call("db.batch", { statements: Object.keys(values).map((key) => stateRow(key, values[key])) })
}

async function rowsOf(rev0, sql, params) {
  const answer = (await rev0.call("db.query", { sql, params: params || [] })) || {}
  const columns = answer.columns || []
  return (answer.rows || []).map((r) => (Array.isArray(r) ? Object.fromEntries(columns.map((c, i) => [c, r[i]])) : r))
}

// Whether every moment of the range was read since `since`.
function isFresh(spans, account, range, since) {
  let at = range.from
  for (const s of spans) {
    if (s.account === account && s.began >= since && s.starts <= at) at = Math.max(at, s.ends)
  }
  return at >= range.to
}

// Accounts that are connected no more leave with their events; another connection of the
// role starts from nothing.
function forgetOthers(sources, before) {
  const now = JSON.stringify(sources.map((s) => s.account))
  const statements = [
    { sql: "DELETE FROM event WHERE account NOT IN (SELECT value FROM json_each(?1))", params: [now] },
    { sql: "DELETE FROM days_read WHERE account NOT IN (SELECT value FROM json_each(?1))", params: [now] },
  ]
  const name = sources[0].name
  if (name && before && before !== name) statements.unshift({ sql: "DELETE FROM event WHERE account = ''" }, { sql: "DELETE FROM days_read WHERE account = ''" })
  return statements.concat(stateRow("connection", name || ""), stateRow("accounts", now))
}

// The days this run reads whatever the time (the ones looked at, or the week and the days on
// the screen), and the months around them.
function rangesOf(p, now) {
  const from = Number(p.from)
  const to = Number(p.to)
  const looked = from > 0 && to > from && to - from < 70 * 24 * HOUR ? [{ from, to }] : []
  if (p.only) return { first: looked, around: [] }
  const days = (a, b) => ({ from: midnight(now, a), to: midnight(now, b) })
  return { first: [days(-6, 8)].concat(looked), around: [days(-31, -6), days(8, 36), days(36, 64), days(64, 93)] }
}

// The reads of this run, in order: each range of each account. The months around wait for
// their turn when a slow calendar left them out the last time: then they go first, once.
async function readsOf(rev0, p, now, sources, theirTurn) {
  const { first, around } = rangesOf(p, now)
  const spans = await rowsOf(rev0, "SELECT account, starts, ends, began FROM days_read ORDER BY starts")
  const each = (ranges, must) => ranges.flatMap((range) => sources.map((source) => ({ range, source, must })))
  const old = each(around, false).filter(({ range, source }) => !isFresh(spans, source.account, range, new Date(now.getTime() - source.stays).toISOString()))
  if (!theirTurn || !old.length) return each(first, true).concat(old)
  return [{ ...old[0], must: true }].concat(each(first, false), old.slice(1))
}

// Runs the reads: how many events came, which accounts failed, and whether time ran out.
async function readAll(rev0, reads, began, until) {
  const done = { count: 0, failed: new Map(), short: false }
  for (const { range, source, must } of reads) {
    if (done.failed.has(source)) continue
    if (!must && Date.now() > until) {
      done.short = true
      continue
    }
    try {
      const read = await readRange(source, range, until)
      await rev0.call("db.batch", { statements: keepRange(source, range, read, began) })
      done.count += read.rows.length
    } catch (e) {
      done.failed.set(source, e)
    }
  }
  return done
}

export default async function (params, rev0) {
  const p = params || {}
  const now = new Date()
  const began = now.toISOString()
  let sources
  let done
  try {
    const kept = Object.fromEntries((await rowsOf(rev0, "SELECT key, value FROM state")).map((r) => [r.key, r.value]))
    const theirTurn = kept.short === "1" && !p.from
    await keep(rev0, { last_run: began, ...(theirTurn ? { short: "0" } : {}) })
    sources = await sourcesOf(rev0)
    await rev0.call("db.batch", { statements: forgetOthers(sources, kept.connection) })
    done = await readAll(rev0, await readsOf(rev0, p, now, sources, theirTurn), began, now.getTime() + SPEND)
    if (!p.only) await keep(rev0, { short: done.short && !theirTurn ? "1" : "0" })
  } catch (e) {
    return over(rev0, e, sources, p.only)
  }
  if (done.failed.size === sources.length) return over(rev0, [...done.failed.values()][0], sources, p.only)
  const left = [...done.failed].map(([source, e]) => ({ account: source.account, why: said(e) }))
  if (p.only) return { events: done.count, failed: left.map((f) => f.account), why: left.length ? left[0].why : "" }
  const filed = await fileMeetings(rev0, midnight(now, -1), midnight(now, 8), began)
  await keep(rev0, { last_ok: began, last_count: String(done.count), last_error: "", last_notice: "", failed: JSON.stringify(left) })
  for (const f of left) await rev0.call("log", { text: f.account + " could not be read: " + f.why })
  await rev0.call("log", { text: done.count + " events read" })
  return { events: done.count, filed, failed: left.map((f) => f.account) }
}

// Nothing could be read: a connection that is not there yet is said, all else fails. A look
// at some days says so to the one who looks and leaves the word of the last whole read.
async function over(rev0, e, sources, only) {
  const message = said(e)
  const connected = (sources || []).some((s) => s.whole || s.name)
  if (e && e.code === "not_allowed" && !connected) {
    await keep(rev0, { last_notice: message, last_error: "" })
    await rev0.call("log", { text: "The calendar role is not ready: " + message })
    return { events: 0, waiting: message }
  }
  if (!only) await keep(rev0, { last_notice: "", last_error: message, failed: "" })
  throw new Error(only ? message : "Reading the calendar failed: " + message, { cause: e })
}

// ---------- meetings on the CRM ----------

function guestsOf(m) {
  const organizer = String(m.organizer || "").toLowerCase()
  let list = []
  try { list = JSON.parse(m.attendees) } catch (e) { list = [] }
  return list.map((a) => String((a && a.email) || "").trim().toLowerCase()).filter((mail) => mail && mail !== organizer)
}

async function contactOf(rev0, email) {
  const found = await rev0.call("shares.find", { share: CRM, query: email, limit: 5 })
  const records = (found && found.records) || []
  // Any of the contact's emails (the share's emails), compared without case as kit.people
  // does on the pages.
  const all = (rec) => [rec.fields && rec.fields.email].concat(String((rec.fields && rec.fields.emails) || "").split(","))
  return records.find((rec) => all(rec).some((m) => String(m || "").trim().toLowerCase() === email)) || null
}

// Files each meeting with a guest the CRM knows on that contact, once: a note "meeting" at
// the meeting's start, keeping the event, so the contact's page shows it and opens it here.
// Answers how many were filed; a board with no CRM files none and says nothing.
async function fileMeetings(rev0, from, to, stamp) {
  // An event with no CRM guest is looked at again a day later: the contact may be added. A
  // meeting of two accounts was filed once either of its copies was, whatever account stood
  // before its id then.
  const plain = (id) => `substr(${id}, instr(${id}, ':') + 1)`
  const meetings = await rowsOf(
    rev0,
    "SELECT id, title, starts, attendees, organizer FROM meeting WHERE answer <> 'declined' AND starts >= ?1 AND starts < ?2 AND attendees <> '[]' AND NOT EXISTS " +
      `(SELECT 1 FROM filed WHERE (contact_key IS NOT NULL OR filed_at > ?3) AND ${plain("filed.event_id")} IN ` +
      `(SELECT ${plain("event.id")} FROM event WHERE event.id = meeting.id OR (meeting.uid <> '' AND event.uid = meeting.uid AND event.starts = meeting.starts))) ORDER BY starts`,
    [from, to, new Date(Date.parse(stamp) - 24 * HOUR).toISOString()],
  )
  let lookups = 0
  let filed = 0
  for (const m of meetings) {
    const guests = guestsOf(m)
    if (!guests.length) continue
    try {
      let contact = null
      for (const email of guests) {
        if (lookups++ >= LOOKUPS) return filed
        contact = await contactOf(rev0, email)
        if (contact) break
      }
      if (contact) {
        await rev0.call("shares.call", {
          share: CRM,
          key: String(contact.key),
          action: "add_note",
          params: { text: `Meeting: ${m.title || "Untitled"}`, source: "meeting", at: new Date(m.starts).toISOString(), record: `record:calendar/events/${encodeURIComponent(m.id)}` },
        })
        filed++
      }
      await rev0.call("db.exec", {
        sql: "INSERT OR REPLACE INTO filed (event_id, contact_key, filed_at) VALUES (?, ?, ?)",
        params: [m.id, contact ? String(contact.key) : null, stamp],
      })
    } catch (e) {
      return filed
    }
  }
  return filed
}
