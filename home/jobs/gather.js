// Reads what waits on the human from the apps Home uses, through their shares, into `item`:
// mail (inbox.threads), invites (calendar.events), deals (crm.deals), issues (issues.issues),
// WhatsApp chats (messaging.chats) and the board's tickets waiting on them (tickets.list).
//
// Each app says itself what waits (the field `waits` of its share), by the rule its own badge
// counts; one made before that field is read by the rules below. Everything is read first, then
// written in one go, so the page never sees half a list. An app the board does not have is named
// in state.missing, one that was never set up in state.unset, one that answers and could not
// read its own accounts in state.trouble (since when and what kind), one with more lines than are
// read here in state.more, and one that did not answer in state.failed, which keeps what it gave
// before. Then the badge counts the lines under Today.
// Both the timer and the page's refresh run this file.

const OPEN_STAGES = ["lead", "qualified", "proposal"]
const CLOSED = /closed|done|cancel|merged|complete|resolved/i
const DAY = 86400000
const PAGE = 100
const PAGES = 60
// The rows of one answer of the board, and the lines of one write: a job's holds 6 MB.
const ROWS = 5000
const WRITE = 1000

function text(v, max) {
  if (v === undefined || v === null) return ""
  const s = String(v).trim()
  // By whole characters: half an emoji is a broken sign.
  return max && s.length > max ? Array.from(s).slice(0, max).join("") : s
}

function token(r) {
  return `record:${r.app}/${r.share}/${r.key}`
}

// The end of today, on the board's clock.
function endOfToday(now) {
  const d = new Date(now)
  d.setHours(23, 59, 59, 999)
  return d.getTime()
}

// The board writes its own times in UTC and names no zone.
function utc(v) {
  const s = text(v)
  const bare = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(:\d\d(\.\d+)?)?)$/.exec(s)
  const at = Date.parse(bare ? `${bare[1]}T${bare[2]}Z` : s)
  return isNaN(at) ? "" : new Date(at).toISOString()
}

// When an event starts: a whole day begins at the midnight of the board's clock.
function starts(v) {
  const day = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text(v))
  return day ? new Date(+day[1], +day[2] - 1, +day[3]).getTime() : Date.parse(v)
}

// `more`: the app has lines beyond the ones read here, which the page says.
async function pages(rev0, params) {
  const kept = new Map()
  let ready = true
  let trouble = null
  let more = false
  for (let page = 0; page <= PAGES; page++) {
    const res = await rev0.call("shares.find", { query: "", limit: PAGE, page, ...params })
    const records = (res && res.records) || []
    if (page === PAGES) {
      more = records.length > 0
      break
    }
    if (res && res.ready === false) ready = false
    // An older board does not say.
    if (res && res.trouble) trouble = res.trouble
    for (const r of records) kept.set(r.key, r)
    if (records.length < PAGE) break
  }
  return { records: [...kept.values()], ready, trouble, more }
}

// What waits in one share. An app made before `waits` gives all it has, for `rule` to choose.
async function waiting(rev0, share, rule) {
  try {
    return await pages(rev0, { share, where: { waits: true } })
  } catch (e) {
    if (!/has no field waits/.test(String((e && e.message) || e))) throw e
  }
  const all = await pages(rev0, { share })
  return { ...all, records: all.records.filter(rule) }
}

// Since when it waits, as its app says (the field `waits_since`): what a decision is compared
// with and the days are counted from. An app made before the field has none, and `at` stands in.
function since(r) {
  return text(r.fields.waits_since) || null
}

async function mail(rev0) {
  const found = await waiting(rev0, "inbox.threads", (r) => r.fields.unread)
  const items = found.records.map((r) => ({
    id: token(r),
    source: "mail",
    lane: "today",
    title: r.title,
    who: text(r.fields.from_name) || text(r.fields.from_email),
    snippet: text(r.fields.summary, 300) || text(r.fields.snippet, 300),
    at: text(r.fields.last_at),
    since: since(r),
    link: r.link,
    email: text(r.fields.from_email),
  }))
  return { ...found, items }
}

// An event somebody organizes in the next week, with guests yet to answer: all that a Calendar
// made before `waits` can tell.
function unanswered(now) {
  return (r) => {
    const start = starts(r.fields.start_at)
    if (!(start >= now && start < now + 7 * DAY) || !text(r.fields.organizer)) return false
    try {
      const list = JSON.parse(r.fields.attendees || "[]")
      return Array.isArray(list) && list.some((a) => a && a.status === "needsAction")
    } catch (e) {
      return false
    }
  }
}

async function invites(rev0, now) {
  const found = await waiting(rev0, "calendar.events", unanswered(now))
  const end = endOfToday(now)
  const items = found.records.map((r) => ({
    id: token(r),
    source: "invite",
    lane: starts(r.fields.start_at) <= end ? "today" : "later",
    title: r.title,
    who: text(r.fields.organizer),
    snippet: text(r.fields.location, 300),
    at: text(r.fields.start_at),
    link: r.link,
    email: "",
    series: text(r.fields.series),
  }))
  return { ...found, items }
}

async function followUps(rev0, now, days) {
  const found = await waiting(rev0, "crm.deals", (r) => {
    const last = Date.parse(r.fields.last_reply)
    return OPEN_STAGES.includes(text(r.fields.stage)) && !isNaN(last) && now - last >= days * DAY
  })
  const items = found.records.map((r) => ({
    id: token(r),
    source: "follow_up",
    lane: "today",
    title: r.title,
    who: text(r.fields.contact) || text(r.fields.company),
    snippet: text(r.fields.stage),
    at: text(r.fields.last_reply),
    since: since(r),
    link: r.link,
    email: "",
  }))
  return { ...found, items }
}

async function issues(rev0) {
  const found = await waiting(rev0, "issues.issues", (r) => !CLOSED.test(text(r.fields.state)))
  const items = found.records.map((r) => ({
    id: token(r),
    source: "issue",
    lane: "later",
    title: r.title,
    who: text(r.fields.project),
    snippet: text(r.fields.state),
    at: text(r.fields.updated_at),
    link: r.link,
    email: "",
  }))
  return { ...found, items }
}

// A chat waiting for a reply: the recent ones today, the ones older than `days` later.
async function chats(rev0, now, days) {
  const found = await waiting(rev0, "messaging.chats", (r) => r.fields.needs_reply && !r.fields.is_group)
  const items = found.records.map((r) => {
    const last = Date.parse(since(r) || r.fields.last_at)
    return {
      id: token(r),
      source: "chat",
      lane: !isNaN(last) && now - last <= days * DAY ? "today" : "later",
      title: r.title || text(r.fields.phone),
      who: text(r.fields.phone),
      snippet: text(r.fields.summary, 300) || text(r.fields.preview, 300),
      at: text(r.fields.last_at),
      since: since(r),
      link: r.link,
      email: "",
    }
  })
  return { ...found, items }
}

async function tickets(rev0) {
  const waiting = new Map()
  for (let page = 0; page < PAGES; page++) {
    const res = await rev0.call("tickets.list", { only: "needs_you", limit: PAGE, page })
    const some = (res && res.tickets) || []
    for (const t of some) waiting.set(t.id, t)
    if (some.length < PAGE) break
  }
  const items = [...waiting.values()].map((t) => ({
    id: `ticket:${t.id}`,
    source: "ticket",
    lane: "today",
    title: text(t.title),
    who: text(t.need && t.need.label) || text(t.holder && t.holder.label),
    snippet: text(t.need && t.need.message, 300) || text(t.holder && t.holder.reason, 300),
    at: utc((t.need && t.need.since) || (t.holder && t.holder.since) || t.updated_at),
    link: `/?ticket=${t.id}`,
    email: "",
  }))
  return { items, ready: true }
}

// Whether a read failed because the app is not on the board (or has no live version yet),
// rather than for a moment.
function absent(e) {
  return !!e && e.code === "not_found"
}

async function settings(rev0) {
  const s = await rev0.call("settings.get", {})
  return (key, fallback) => {
    const v = Number(s && s.values ? s.values[key] : NaN)
    return Number.isFinite(v) && v >= 0 ? v : fallback
  }
}

// Whether something came since the human decided on the item. An invite's `at` is when it
// starts, so one that moved is news and the clock is not.
function newer(source, moment, decision) {
  const at = Date.parse(moment)
  const seen = Date.parse(decision.seen)
  if (isNaN(at)) return false
  if (source === "invite") return !isNaN(seen) && at !== seen
  return at > (isNaN(seen) ? Date.parse(decision.decided_at) : seen)
}

// The decisions something newer undoes, and the ones to compare from now on with the moment
// their app began to give: they were taken on `at`, which may be long before it. Asked in parts:
// one answer of the board holds 5,000 rows.
async function decisions(rev0, items) {
  const now = new Map(items.map((it) => [it.id, it]))
  const undone = []
  const moved = []
  let last = ""
  for (;;) {
    const { rows } = await rev0.call("db.query", {
      sql: `SELECT t.id, t.decided_at, t.seen, i.id IS NOT NULL AND i.since IS NULL
        FROM triage t LEFT JOIN item i ON i.id = t.id WHERE t.id > ?1 ORDER BY t.id LIMIT ${ROWS}`,
      params: [last],
    })
    for (const [id, decided_at, seen, by_at] of rows) {
      const it = now.get(id)
      if (!it) continue
      const decision = { id, decided_at, seen }
      if (newer(it.source, (!by_at && it.since) || it.at, decision)) undone.push(decision)
      else if (by_at && it.since) moved.push({ ...decision, since: it.since })
    }
    if (rows.length < ROWS) return { undone, moved }
    last = rows[rows.length - 1][0]
  }
}

const COLUMNS = ["id", "source", "lane", "title", "who", "snippet", "at", "since", "link", "email", "series"]

// The lines of a read, beside the list until all of them are here (`came`): together they are more
// than one write may hold.
async function bring(rev0, items, began) {
  for (let at = 0; at < items.length; at += WRITE) {
    await rev0.call("db.exec", {
      sql: "INSERT OR REPLACE INTO came (began, id, line) SELECT ?2, json_extract(value, '$.id'), value FROM json_each(?1)",
      params: [JSON.stringify(items.slice(at, at + WRITE)), began],
    })
  }
}

// All of a read in one go: the lines that are new or changed, the ones that went, the decisions
// that no longer hold and what the page says of the read. Two reads may run at once (the timer
// and the button): the one that began last wins whole, so an older one that ends after it
// changes nothing.
function writes(read, { undone, moved }, state, began) {
  const mine = "coalesce((SELECT value FROM state WHERE key = 'began'), '') <= "
  const its = (c) => `json_extract(it.line, '$.${c}')`
  return [
    // The next meeting of a series that was decided on: the decision holds for it.
    {
      sql: `INSERT INTO triage (id, state, until, decided_at, seen)
        SELECT ${its("id")}, t.state, t.until, t.decided_at, ${its("at")} FROM came AS it
        JOIN item AS last ON last.series = ${its("series")} JOIN triage AS t ON t.id = last.id
        WHERE it.began = ?1 AND last.series <> '' AND it.id NOT IN (SELECT id FROM item) AND ${mine} ?1
        ON CONFLICT(id) DO NOTHING`,
      params: [began],
    },
    {
      sql: `INSERT INTO item (${COLUMNS.join(", ")}, seen_at)
        SELECT ${COLUMNS.map(its).join(", ")}, ?1 FROM came AS it
        WHERE it.began = ?1 AND ${mine} ?1
        ON CONFLICT(id) DO UPDATE SET ${[...COLUMNS.slice(1), "seen_at"].map((c) => `${c} = excluded.${c}`).join(", ")}
        WHERE ${COLUMNS.slice(1).map((c) => `item.${c} IS NOT excluded.${c}`).join(" OR ")}`,
      params: [began],
    },
    {
      sql: `DELETE FROM item WHERE source IN (SELECT value FROM json_each(?2))
        AND id NOT IN (SELECT id FROM came WHERE began = ?1) AND ${mine} ?1`,
      params: [began, JSON.stringify(read)],
    },
    {
      sql: `DELETE FROM triage WHERE EXISTS (SELECT 1 FROM json_each(?1)
        WHERE json_extract(value, '$.id') = triage.id AND json_extract(value, '$.decided_at') = triage.decided_at)
        AND ${mine} ?2`,
      params: [JSON.stringify(undone), began],
    },
    {
      sql: `UPDATE triage SET seen = json_extract(it.value, '$.since') FROM json_each(?1) AS it
        WHERE triage.id = json_extract(it.value, '$.id')
        AND triage.decided_at = json_extract(it.value, '$.decided_at') AND ${mine} ?2`,
      params: [JSON.stringify(moved), began],
    },
    // A decision on an item gone from its app for a month is forgotten.
    {
      sql: "DELETE FROM triage WHERE id NOT IN (SELECT id FROM item) AND decided_at < ?1",
      params: [new Date(Date.parse(began) - 30 * DAY).toISOString()],
    },
    {
      sql: `INSERT INTO state (key, value) SELECT key, value FROM json_each(?1) WHERE ${mine} ?2
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      params: [JSON.stringify({ ...state, began }), began],
    },
    // What a read that was stopped left goes with it.
    { sql: "DELETE FROM came WHERE began <= ?1", params: [began] },
  ]
}

// When each source was last read, as the last read left it.
async function readTimes(rev0) {
  const { rows } = await rev0.call("db.query", { sql: "SELECT value FROM state WHERE key = 'read'" })
  try {
    return JSON.parse(rows[0][0]) || {}
  } catch (e) {
    return {}
  }
}

export default async function (params, rev0) {
  const now = Date.now()
  const began = new Date(now).toISOString()
  const setting = await settings(rev0)
  const sources = [
    ["mail", "inbox", () => mail(rev0)],
    ["invite", "calendar", () => invites(rev0, now)],
    ["follow_up", "crm", () => followUps(rev0, now, setting("follow_up_days", 14))],
    ["issue", "issues", () => issues(rev0)],
    ["chat", "messaging", () => chats(rev0, now, setting("chat_today_days", 3))],
    ["ticket", "ticket", () => tickets(rev0)],
  ]
  const times = await readTimes(rev0)
  const items = []
  const read = []
  const missing = []
  const unset = []
  const failed = []
  const trouble = {}
  const more = {}
  for (const [source, app, ask] of sources) {
    try {
      const found = await ask()
      read.push(source)
      times[app] = began
      items.push(...found.items)
      if (found.more) more[app] = PAGES * PAGE
      if (!found.ready) unset.push(app)
      else if (found.trouble) trouble[app] = { since: found.trouble.since || null, kind: text(found.trouble.kind) }
    } catch (e) {
      await rev0.call("log", { text: `${source}: ${(e && e.message) || e}` })
      if (absent(e)) {
        // Not on the board: its items go, and the page says how to add it.
        read.push(source)
        missing.push(app)
      } else {
        // Failing for now: what it gave before stays, and the page says from when it is.
        failed.push(app)
      }
    }
  }
  const lines = items.map((it) => ({
    ...it,
    title: text(it.title, 300),
    who: text(it.who, 200),
    at: it.at || null,
    since: it.since || null,
    link: it.link || null,
    email: it.email || null,
    series: it.series || "",
  }))
  const state = {
    missing: missing.join(","),
    unset: unset.join(","),
    failed: failed.join(","),
    trouble: JSON.stringify(trouble),
    more: JSON.stringify(more),
    read: JSON.stringify(times),
    last_read_at: began,
  }
  const decided = await decisions(rev0, lines)
  await bring(rev0, lines, began)
  await rev0.call("db.batch", { statements: writes(read, decided, state, began) })
  const { rows } = await rev0.call("db.query", {
    sql: "SELECT COUNT(*) FROM item i LEFT JOIN triage t ON t.id = i.id " +
      "WHERE i.lane = 'today' AND (t.id IS NULL OR (t.state = 'later' AND t.until <= ?1))",
    params: [began],
  })
  const today = Number((rows && rows[0] && rows[0][0]) || 0)
  try {
    await rev0.call("badge.set", { count: today })
  } catch (e) {
    // A board without badges ignores it.
  }
  await rev0.call("log", { text: `${lines.length} items read, ${today} for today` })
  return { ok: true, items: lines.length, today, missing, unset, failed }
}
