// Reads the mail through the mail role into `thread`. The newest page of each account is looked
// at every time; then a few pages more, first what came between two reads, then back in time,
// thirty days the first time. The place is kept in `reading` with each page, so a run that is
// cut loses one page at most and the next goes on. Both the sync and the refresh job (the
// page's Read now, "Read older mail") run this file. rev0 changes nothing in Gmail.

const DAY = 86400000
const SIZE = 40 // the threads of a page
const PAGES = 3 // of an account and a run: Gmail allows 6,000 units a minute, a page costs 1,610
const WINDOW = 30 // the days the first read goes back
const OLDER = 5 // the pages one press on "Read older mail" asks for
const AI_PAGES = 20 // catching up through an engine costs one AI call a page: so many a day
const CHECK_EVERY = 4 * 3600000 // how often an engine is asked what is still unread
const AI_LOOK = 25 * 60000 // by the clock an engine is asked for the newest page every second run
const LOOKS = 10 // the pages of ids of one count, or of one look at what is unread
const LAST_START = 11000 // no page is asked for later than this in a run of 30 seconds
const FILED = 10 // the mails filed in the CRM by one run
const KNOWN_WINDOW = "in:inbox newer_than:7d" // the setting's first default

/* ---------- a tool's answer ---------- */

// A tool's answer read loosely: JSON, a JSON string, or MCP content holding JSON.
function loose(v) {
  if (v == null) return v
  if (typeof v === "string") {
    const t = v.trim()
    if (t[0] === "{" || t[0] === "[") {
      try { return loose(JSON.parse(t)) } catch (e) { return v }
    }
    return v
  }
  if (Array.isArray(v) && v.length && v.every((p) => p && typeof p === "object" && p.type === "text" && typeof p.text === "string")) {
    return loose(v.map((p) => p.text).join(""))
  }
  if (typeof v === "object" && !Array.isArray(v) && v.threads === undefined) {
    if (Array.isArray(v.content)) return loose(v.content)
    if (v.result) return loose(v.result)
  }
  return v
}

function answerOf(ans) {
  const r = loose(ans && ans.result)
  const out = r != null && r !== "" ? r : loose(ans && ans.text)
  if (Array.isArray(out)) return { threads: out }
  if (out && typeof out === "object") return out
  throw new Error("The mail answered something this app cannot read: " + String(out == null ? "nothing" : out).slice(0, 160))
}

function messageOf(e) {
  return (e && (e.message || e.code)) || String(e || "Unknown error")
}

/* ---------- people, and what a thread says ---------- */

const NOISE = ["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "CATEGORY_FORUMS"]
// The kit's rule (kit/people.js, robot): a job cannot load it, a test holds the two equal.
const ROBOT = /(^|[._+-])(no-?reply|do-?not-?reply|notifications?|notify|newsletters?|mailer(-daemon)?|bounces?|alerts?|marketing|news)([._+-]|@)/i

// "Ada <ada@example.com>", a bare address or { name, email }, with the names a message gives beside.
function person(s, names) {
  let name = ""
  let email = ""
  if (s && typeof s === "object") {
    email = String(s.email || s.address || s.emailAddress || "")
    name = String(s.name || s.displayName || "")
  } else {
    const text = String(s || "").trim()
    const m = text.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/)
    if (m) [name, email] = [m[1].trim(), m[2]]
    else if (text.includes("@")) email = text
    else name = text
  }
  email = email.trim().toLowerCase()
  return { name: name || (names && names.get(email)) || "", email }
}

// A header text ("Ada <ada@example.com>, bob@example.com", a comma inside quotes stays in the name) or a list.
function people(v, names) {
  const list = !v ? [] : Array.isArray(v) ? v : typeof v === "object" ? [v] : String(v).match(/(?:"[^"]*"|[^,])+/g) || []
  return list.map((one) => person(one, names)).filter((p) => p.email || p.name)
}

function iso(d) {
  if (d == null || d === "") return ""
  const n = Number(d)
  const x = new Date(/^\d{9,}$/.test(String(d)) ? (n < 1e12 ? n * 1000 : n) : String(d))
  return isNaN(x.getTime()) ? "" : x.toISOString()
}

// Gmail tells the first words as a page writes them: &#39; is an apostrophe.
const CODES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" }
function plain(text) {
  return String(text || "").replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos|nbsp));/gi, (all, ten, hex, name) => {
    if (name) return CODES[name.toLowerCase()]
    const code = ten ? Number(ten) : parseInt(hex, 16)
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
  })
}

function letterOf(m, own) {
  const names = new Map((m.addressDisplayNames || []).map((n) => [String(n.emailAddress || "").toLowerCase(), String(n.displayName || "")]))
  const labels = m.labelIds || []
  const from = person(m.sender || m.from, names)
  // A mail to oneself is both sent and received: it counts as received.
  const received = labels.includes("INBOX") || labels.includes("UNREAD")
  return {
    id: String(m.id || m.messageId || ""),
    at: iso(m.date || m.internalDate),
    from,
    to: people(m.toRecipients || m.to, names),
    cc: people(m.ccRecipients || m.cc, names),
    reply_to: people(m.replyTo, names),
    mine: !received && (labels.includes("SENT") || own.has(from.email)),
    labels,
    subject: String(m.subject || ""),
    snippet: plain(m.snippet),
    ref: String(m.rfc822MessageId || ""),
    root: String((m.references && m.references[0]) || m.rfc822MessageId || ""),
  }
}

// "Re: RE: Fwd: Order 12" and "Order 12" are about the same thing.
function about(subject) {
  return String(subject || "").replace(/^(\s*(re|fwd?|tr|réf?|aw|wg)\s*:)+/i, "").trim().toLowerCase()
}

function peopleOf(letters, box, own) {
  const seen = new Map()
  for (const p of letters.flatMap((m) => [m.from].concat(m.to, m.cc))) {
    const key = p.email || p.name.toLowerCase()
    if (!key || own.has(key) || key === box.name) continue
    if (!seen.has(key) || (!seen.get(key).name && p.name)) seen.set(key, p)
  }
  return [...seen.values()].slice(0, 12)
}

function sentTo(m, address) {
  const has = (list) => list.some((p) => p.email === address)
  return !m ? 0 : has(m.to) ? 2 : has(m.cc) ? 1 : 0
}

// One row of `thread` out of a thread as a search tells it: its newest messages, or the last.
function rowOf(t, box, own, now) {
  const told = (Array.isArray(t.messages) ? t.messages : []).map((m) => letterOf(m, own))
  if (!told.length) told.push(letterOf({ id: t.messageId, from: t.sender || t.from, date: t.date, subject: t.subject, snippet: t.snippet, labelIds: t.labelIds }, own))
  const last = told[told.length - 1]
  // The last mail somebody else wrote: a mail of your own on top changes nothing for you.
  const newest = told.filter((m) => !m.mine).pop()
  const labels = new Set([].concat(t.labelIds || [], ...told.map((m) => m.labels)))
  // What Gmail files a mail under is said of each: a person may answer in a thread of updates.
  const filed = newest && newest.labels.length ? newest.labels : [...labels]
  const from = (newest || last).from
  const subject = String(last.subject || t.subject || told[0].subject || "")
  const url = String(t.viewUrl || t.url || "")
  return {
    gmail_id: String(t.id || t.threadId || ""),
    account: box.name,
    account_id: box.id,
    subject,
    snippet: last.snippet || plain(t.snippet),
    from_name: from.name,
    from_email: from.email,
    last_at: last.at || iso(t.date),
    unread: labels.has("UNREAD") ? 1 : 0,
    message_id: last.id,
    last_in: newest ? newest.id || newest.at : "",
    last_in_at: newest ? newest.at : "",
    message_count: Number(t.messageCount) || told.length,
    url: box.name ? url.replace("/mail/#", "/mail/?authuser=" + encodeURIComponent(box.name) + "#") : url,
    labels: [...labels].join(" "),
    people: JSON.stringify(peopleOf(told, box, own)),
    noise: NOISE.some((l) => filed.includes(l)) || ROBOT.test(from.email) ? 1 : 0,
    last_mail: JSON.stringify({ id: last.id, from: last.from, to: last.to, cc: last.cc, reply_to: last.reply_to, mine: last.mine }),
    root: last.root ? last.root + " " + about(subject) : "",
    last_ref: newest ? newest.ref : "",
    refs: JSON.stringify(told.map((m) => m.ref).filter(Boolean)),
    to_me: sentTo(newest, box.name),
    synced_at: now,
    first_at: now,
  }
}

const COLUMNS = ["id", "gmail_id", "account", "account_id", "subject", "snippet", "from_name", "from_email", "last_at", "unread", "message_id",
  "last_in", "last_in_at", "message_count", "url", "labels", "people", "noise", "last_mail", "root", "last_ref", "refs", "to_me", "synced_at", "first_at"]
const KEPT_WHEN_EMPTY = ["account", "url", "last_in", "last_in_at", "last_ref", "root", "message_id"]

function put(c) {
  if (KEPT_WHEN_EMPTY.includes(c)) return `${c} = CASE WHEN excluded.${c} != '' THEN excluded.${c} ELSE thread.${c} END`
  // A search tells the newest mails of a thread: the ones told before are still in it.
  if (c === "refs") return "refs = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(thread.refs) UNION SELECT value FROM json_each(excluded.refs)))"
  if (c === "people") return "people = CASE WHEN excluded.people != '[]' THEN excluded.people ELSE thread.people END"
  return `${c} = excluded.${c}`
}

// What you saw or marked done here stays until somebody else writes: seen_for and done_for name
// that message, and follow it when the same one is told by another id. One that is newer than
// the mark is another one: an older version of the app does not write last_in.
function follow(mark) {
  return `${mark}_for = CASE WHEN thread.${mark}_for = thread.last_in AND thread.message_id = excluded.message_id AND excluded.last_in != '' ` +
    `AND excluded.last_at <= COALESCE(thread.${mark}_at, excluded.last_at) THEN excluded.last_in ELSE thread.${mark}_for END`
}

// What the assistant said was about the mail before this one: it reads the new one.
const NEWER = "excluded.last_in NOT IN ('', thread.last_in) AND thread.message_id IS NOT excluded.message_id"
const reread = (c) => `${c} = CASE WHEN ${NEWER} THEN NULL ELSE thread.${c} END`

const UPSERT = `INSERT INTO thread (${COLUMNS.join(", ")}) VALUES (${COLUMNS.map((c, i) => "?" + (i + 1)).join(", ")}) ` +
  `ON CONFLICT(id) DO UPDATE SET ${COLUMNS.slice(1, -1).map(put).join(", ")}, ${follow("seen")}, ${follow("done")}, ${reread("summary")}, ${reread("assisted_at")}`

/* ---------- the place of each account ---------- */

const EMPTY = { account_id: "", account: "", query: "", floor: "", newest: "", oldest: "", gap_query: "", gap_token: "", gap_to: "", back_query: "", back_token: "",
  back_left: null, older: 0, whole: 0, got: 0, total: null, size: SIZE, check_token: "", check_to: "", checked_at: "", calls: 0, calls_on: "",
  asked_at: null, read_at: null, error: "", error_code: "" }
const PLACE = Object.keys(EMPTY)

function saved(place) {
  return { sql: `REPLACE INTO reading (${PLACE.join(", ")}) VALUES (${PLACE.map((c, i) => "?" + (i + 1)).join(", ")})`, params: PLACE.map((c) => place[c]) }
}

async function rowsOf(rev0, sql, params) {
  const { columns, rows } = await rev0.call("db.query", { sql, params: params || [] })
  return (rows || []).map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])))
}

const day = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "/")
const seconds = (at) => Math.floor(Date.parse(at) / 1000)
// A search that says itself how far back it goes is left as the person wrote it.
const dated = (query) => /(^|[\s({-])(after|before|newer|older|newer_than|older_than):/i.test(query)
/** The search without its own limits of time; null when they stand inside a group. */
function undated(query) {
  if (!dated(query)) return query
  return /[(){}]|\bOR\b/.test(query) ? null : query.replace(/(^|\s)-?(after|before|newer|older|newer_than|older_than):\S+/gi, " ").trim()
}
/** Whether Gmail refused the place a search was at: it forgets one after a while. */
const forgot = (e) => !(e && e.code === "not_allowed") && /token|HTTP 400/i.test(messageOf(e))
const windowOf = (place) => place.floor ? place.query + " after:" + place.floor : place.query

/** The mailboxes to read, each with its place: the app's own sign ins, else the connection.
    `ai`: each call costs one of an engine. `ids`: how many ids one call may answer. */
async function mailboxes(rev0, settings, now) {
  const signed = (settings.sign_ins && settings.sign_ins.google) || []
  const connection = String((settings.connections && settings.connections.mail) || "")
  let query = String((settings.values && settings.values.query) || "").trim() || settings.defaults.query
  if (query === KNOWN_WINDOW) query = settings.defaults.query
  const boxes = signed.length
    ? signed.map((a) => ({ id: String(a.id), name: String(a.account || "").toLowerCase(), ai: false, ids: 500 }))
    : [{ id: "", name: "", ai: /^claude\.ai /i.test(connection), ids: 50 }]
  const live = JSON.stringify(boxes.map((b) => b.id))
  const places = async () => new Map((await rowsOf(rev0, "SELECT * FROM reading")).map((r) => [r.account_id, r]))
  let kept = await places()
  const fresh = boxes.filter((b) => b.name && !kept.has(b.id))
  if (fresh.length) {
    // Signed out and in again, an account has a new id: its mail and its place are still its own.
    await rev0.call("db.batch", { statements: fresh.flatMap((b) => ["thread", "reading"].map((table) => ({
      sql: `UPDATE ${table} SET account_id = ?1 WHERE lower(account) = ?2 AND account_id NOT IN (SELECT value FROM json_each(?3))`, params: [b.id, b.name, live] }))) })
    kept = await places()
  }
  for (const box of boxes) {
    const was = kept.get(box.id)
    const floor = dated(query) ? "" : day(Date.parse(now) - WINDOW * DAY)
    const place = was && was.query === query ? was : Object.assign({}, EMPTY, { account_id: box.id, query, floor })
    place.account = box.name
    // The last run was cut while it waited for a page: a smaller one comes back sooner.
    if (place.asked_at) place.size = Math.max(5, Math.floor(place.size / 2))
    if (place.calls_on !== now.slice(0, 10)) Object.assign(place, { calls: 0, calls_on: now.slice(0, 10) })
    Object.assign(box, { place, spent: 0 })
  }
  if (kept.size) await rev0.call("db.exec", { sql: "DELETE FROM reading WHERE account_id NOT IN (SELECT value FROM json_each(?1))", params: [live] })
  // The one read longest ago goes first: a run that ends early never leaves out the same one.
  return boxes.sort((a, b) => String(a.place.read_at || "").localeCompare(String(b.place.read_at || "")))
}

/* ---------- a run ---------- */

function reader(rev0, own, now) {
  const began = Date.now()
  let longest = 0
  const run = { threads: 0, new: 0 }
  // Time for one more page: the slowest so far and half as much again still ends well before
  // the board stops the run.
  run.time = () => Date.now() - began < LAST_START && Date.now() - began + longest * 1.5 < 24000
  run.left = (box) => !!(box.place.gap_query || (box.place.back_query && box.place.back_left !== 0))
  run.may = (box) => !box.ai || box.place.calls < AI_PAGES

  async function search(box, args, token) {
    const at = Date.now()
    const ask = { role: "mail", tool: "search_threads", arguments: token ? Object.assign({ pageToken: token }, args) : args }
    if (box.id) ask.account = box.id
    const answer = answerOf(await rev0.call("tools.call", ask))
    longest = Math.max(longest, Date.now() - at)
    return { threads: (answer.threads || []).filter((t) => t && (t.id || t.threadId)), next: String(answer.nextPageToken || ""), about: Number(answer.resultCountEstimate) || 0 }
  }

  /** The ids a search finds, `next` left when there are more than ten pages of them. */
  async function idsOf(box, query) {
    const found = { all: [], last: [], next: "" }
    for (let look = 0; look < LOOKS; look++) {
      const got = await search(box, { query, pageSize: box.ids, view: "THREAD_VIEW_IDS_ONLY" }, found.next)
      found.last = got.threads.map((t) => String(t.id))
      found.all = found.all.concat(found.last)
      found.next = got.next
      if (!got.next || !run.time()) break
    }
    return found
  }

  /** The ids the threads of a page have here: another account may use the same one. */
  async function name(box, rows) {
    const here = await rowsOf(rev0, "SELECT id, gmail_id, account_id FROM thread WHERE gmail_id IN (SELECT value FROM json_each(?1)) OR id IN (SELECT value FROM json_each(?1))",
      [JSON.stringify(rows.map((r) => r.gmail_id))])
    for (const row of rows) {
      const same = here.filter((h) => (h.gmail_id || h.id) === row.gmail_id)
      const mine = same.find((h) => h.account_id === box.id) || same.find((h) => !h.account_id || !box.id)
      row.id = mine ? mine.id : here.some((h) => h.id === row.gmail_id) ? row.gmail_id + "~" + box.id : row.gmail_id
      if (!mine) run.new++
    }
  }

  async function page(box, query, token) {
    const at = Date.now()
    box.place.asked_at = now
    await rev0.call("db.exec", saved(box.place))
    const got = await search(box, { query, pageSize: box.place.size, view: box.ai ? "THREAD_VIEW_SUMMARY" : "THREAD_VIEW_MINIMAL" }, token)
    if (Date.now() - at < 6000) box.place.size = Math.min(SIZE, box.place.size * 2)
    const sent = got.threads.flatMap((t) => t.messages || []).filter((m) => (m.labelIds || []).includes("SENT"))
    for (const m of sent) own.add(person(m.sender || m.from).email)
    const rows = got.threads.map((t) => rowOf(t, box, own, now))
    await name(box, rows)
    run.threads += rows.length
    const dates = rows.map((r) => r.last_at).filter(Boolean).sort()
    return { rows, next: got.next, about: got.about, first: dates[dates.length - 1] || "", last: dates[0] || "" }
  }

  async function keep(box, rows, more) {
    Object.assign(box.place, { asked_at: null, read_at: now, error: "", error_code: "" })
    const statements = rows.map((row) => ({ sql: UPSERT, params: COLUMNS.map((c) => row[c]) }))
    await rev0.call("db.batch", { statements: statements.concat(more || [], [saved(box.place)]) })
  }

  /** The newest page. The first one ever starts the way back; a later one that does not reach
      what is known leaves a gap to fill. */
  run.newest = async (box) => {
    const p = box.place
    const got = await page(box, windowOf(p), "")
    if (!p.newest) {
      Object.assign(p, { back_query: got.next ? windowOf(p) : "", back_token: got.next, got: got.rows.length, oldest: got.last, checked_at: now })
      if (!got.next) Object.assign(p, { total: got.rows.length, whole: p.floor ? 0 : 1 })
      else p.total = box.ai ? got.about || null : await count(box, windowOf(p))
    } else if (got.next && got.last > p.newest) {
      Object.assign(p, { gap_query: windowOf(p), gap_token: got.next, gap_to: p.gap_to || p.newest })
    }
    if (got.first > p.newest) p.newest = got.first
    await keep(box, got.rows)
  }

  async function count(box, query) {
    const found = await idsOf(box, query)
    return found.next ? null : found.all.length
  }

  /** One page more: what came between two reads first, then back in time. */
  run.further = async (box) => {
    const p = box.place
    const way = p.gap_query ? "gap" : "back"
    if (box.ai) p.calls++
    let got
    try {
      got = await page(box, p[way + "_query"], p[way + "_token"])
    } catch (e) {
      // Gmail forgot the place: go on by date, from the oldest mail read.
      if (!p[way + "_token"] || !forgot(e)) throw e
      p[way + "_token"] = ""
      if (way === "gap") p.gap_query = `${p.query} after:${seconds(p.gap_to)}`
      else if (p.oldest) p.back_query = `${p.older ? p.query : windowOf(p)} before:${seconds(p.oldest) + 1}`
      return keep(box, [])
    }
    p[way + "_token"] = got.next
    if (way === "gap") {
      if (!got.next || got.last <= p.gap_to) Object.assign(p, { gap_query: "", gap_token: "", gap_to: "" })
      return keep(box, got.rows)
    }
    p.got += got.rows.length
    if (got.last && (!p.oldest || got.last < p.oldest)) p.oldest = got.last
    if (p.back_left != null) p.back_left--
    if (!got.next) Object.assign(p, { back_query: "", back_left: null, whole: p.older || !p.floor ? 1 : 0 })
    await keep(box, got.rows)
  }

  /** "Read older mail": goes on from the day the first read went back to, a few pages a press. */
  run.older = (box) => {
    const p = box.place
    if (p.whole || !p.floor || (p.back_query && !p.older)) return
    if (!p.back_query) Object.assign(p, { older: 1, back_query: p.query + " before:" + p.floor, back_token: "", got: 0, total: null })
    p.back_left = OLDER
  }

  const READ = "UPDATE thread SET unread = 0 WHERE account_id = ?1 AND unread = 1 AND last_at >= ?2 AND (?3 = '' OR last_at <= ?3) AND gmail_id NOT IN (SELECT value FROM json_each(?4))"
  const UNREAD = "UPDATE thread SET unread = 1 WHERE account_id = ?1 AND unread = 0 AND gmail_id IN (SELECT value FROM json_each(?2))"

  /** Mail that left the newest page is looked at again: what was read in Gmail is read here. */
  run.check = async (box) => {
    const p = box.place
    // Mail of a connection that was there before the accounts belongs to one of them, or to none.
    const [old] = await rowsOf(rev0, "SELECT MIN(last_at) AS at FROM thread WHERE account_id IN (?1, '') AND unread = 1 AND last_at != ''", [box.id])
    const search = undated(p.query)
    if (!old.at || search == null) return
    const query = search + " is:unread after:" + day(Date.parse(old.at) - DAY)
    if (box.ai) {
      p.calls++
      let got
      try {
        got = await page(box, query, p.check_token)
      } catch (e) {
        if (!p.check_token || !forgot(e)) throw e
        Object.assign(p, { check_token: "", check_to: "" })
        return keep(box, [])
      }
      const upTo = p.check_to
      Object.assign(p, { checked_at: now, check_token: got.next, check_to: got.next ? got.last : "" })
      return keep(box, got.rows, [{ sql: READ, params: [box.id, got.next ? got.last : "", upTo, JSON.stringify(got.rows.map((r) => r.gmail_id))] }])
    }
    const found = await idsOf(box, query)
    box.unread = found
    // Not every one was told: sure is only what is newer than the last ones told.
    const [sure] = !found.next ? [{ at: "" }]
      : await rowsOf(rev0, "SELECT MIN(last_at) AS at FROM thread WHERE account_id = ?1 AND gmail_id IN (SELECT value FROM json_each(?2))", [box.id, JSON.stringify(found.last)])
    if (sure.at == null) return
    const ids = JSON.stringify(found.all)
    await rev0.call("db.batch", { statements: [{ sql: READ, params: [box.id, sure.at, "", ids] }, { sql: UNREAD, params: [box.id, ids] }] })
  }

  /** Mail that no account of yours holds unread any more waits for nobody. */
  run.orphans = async (boxes) => {
    if (boxes.some((b) => !b.id || !b.unread || b.unread.next)) return
    await rev0.call("db.exec", { sql: READ, params: ["", "", "", JSON.stringify(boxes.flatMap((b) => b.unread.all))] })
  }

  /** Whose mail a connection reads: it does not say, the last mail sent does. */
  run.whose = async (box) => {
    if (box.ai) box.place.calls++
    const got = await search(box, { query: "in:sent", pageSize: 1, view: "THREAD_VIEW_SUMMARY" })
    for (const m of got.threads.flatMap((t) => t.messages || [])) if ((m.labelIds || []).includes("SENT")) own.add(person(m.sender || m.from).email)
    own.asked = true
  }
  return run
}

/* ---------- after the read ---------- */

// The same conversation in two accounts is one line: the one an answer is being written in, then
// the one with the newest mail, then the one it was sent to. The others stand behind it and lend
// it their names, each only while the one in front holds its newest mail: a mail that nobody
// could open there keeps a line of its own.
const FIRST = "(SELECT o.id FROM thread o WHERE o.root = thread.root ORDER BY o.account_id IN (SELECT value FROM json_each(?2)) DESC, o.answer != '' DESC, " +
  "o.last_ref = (SELECT n.last_ref FROM thread n WHERE n.root = o.root ORDER BY n.last_at DESC LIMIT 1) DESC, o.to_me DESC, o.account_id, o.id LIMIT 1)"
// Read now, or behind a line of an account that is no longer signed in.
const TOUCHED = "root != '' AND root IN (SELECT root FROM thread WHERE synced_at = ?1 UNION SELECT b.root FROM thread b JOIN thread f ON f.id = b.twin_of " +
  "WHERE f.account_id NOT IN (SELECT value FROM json_each(?2)))"
const ALSO = "COALESCE((SELECT group_concat(b.account, ', ') FROM thread b WHERE b.twin_of = thread.id), '')"
// The same mail done, seen or put off in one account is so in the other, whichever came first.
const BEHIND = "FROM thread b WHERE b.twin_of = thread.id AND b.last_ref = thread.last_ref AND b.last_ref != ''"
const lent = (mark) => `UPDATE thread SET ${mark}_for = last_in, ${mark}_at = (SELECT MAX(b.${mark}_at) ${BEHIND}) ` +
  `WHERE also != '' AND ${mark}_for IS NOT last_in AND EXISTS (SELECT 1 ${BEHIND} AND b.${mark}_for = b.last_in)`
const HOLDS = "thread.last_ref != '' AND (f.last_ref = thread.last_ref OR EXISTS (SELECT 1 FROM json_each(f.refs) WHERE value = thread.last_ref))"
const twins = (now, live) => [
  { sql: `UPDATE thread SET twin_of = (SELECT f.id FROM thread f WHERE f.id = ${FIRST} AND f.account_id != thread.account_id AND ${HOLDS}) WHERE ${TOUCHED}`, params: [now, live] },
  { sql: `UPDATE thread SET also = ${ALSO} WHERE also != '' OR id IN (SELECT twin_of FROM thread WHERE twin_of IS NOT NULL)` },
  { sql: lent("done") },
  { sql: lent("seen") },
  { sql: `UPDATE thread SET (remind_at, reminded_at) = (SELECT b.remind_at, b.reminded_at ${BEHIND} AND b.remind_at IS NOT NULL LIMIT 1) ` +
    `WHERE also != '' AND remind_at IS NULL AND done_for IS NOT last_in` },
]
// What an older version of the app wrote, after somebody went back to it for a while.
const HEAL = [
  { sql: "UPDATE thread SET gmail_id = id WHERE gmail_id = ''" },
  { sql: "UPDATE thread SET done_for = last_in WHERE done_for IS NULL AND done_at >= last_at" },
]

// Files the new mail of the CRM's people on their contact, the last week's only.
async function file(rev0, now) {
  const rows = await rowsOf(rev0, "SELECT t.id, t.subject, t.snippet, t.last_at, c.record FROM thread t JOIN contact c ON c.email = t.from_email " +
    "WHERE t.filed_at IS NULL AND t.twin_of IS NULL AND t.first_at >= ?1 AND t.last_at >= ?2 ORDER BY t.last_at DESC LIMIT " + FILED,
  [new Date(Date.parse(now) - DAY).toISOString(), new Date(Date.parse(now) - 7 * DAY).toISOString()])
  let filed = 0
  for (const row of rows) {
    try {
      await rev0.call("shares.call", { share: "crm.leads", key: String(JSON.parse(row.record).key), action: "add_note",
        params: { text: `Mail: ${row.subject}: ${row.snippet}`, source: "mail", at: row.last_at, record: `record:inbox/threads/${encodeURIComponent(row.id)}` } })
    } catch (e) {
      break // no CRM any more, or it does not take notes
    }
    await rev0.call("db.exec", { sql: "UPDATE thread SET filed_at = ?1 WHERE id = ?2", params: [now, row.id] })
    filed++
  }
  return filed
}

// The reminders that came due since the last run: one notification each, then they wait in
// Focus until you mark them done. They ring first, also when the mail cannot be read.
async function remind(rev0, now, french) {
  const due = await rowsOf(rev0, "SELECT id, subject FROM thread WHERE remind_at IS NOT NULL AND remind_at <= ?1 AND reminded_at IS NULL AND twin_of IS NULL", [now])
  for (const one of due) {
    await rev0.call("db.exec", { sql: "UPDATE thread SET reminded_at = ?1 WHERE id = ?2", params: [now, one.id] })
    // A board that refuses the notification still shows the reminder in Focus.
    await rev0.call("notify", { title: french ? "Rappel" : "Reminder", body: String(one.subject || (french ? "Un mail" : "A mail")) }).catch(() => {})
  }
  return due.length
}

async function badge(rev0) {
  const [row] = await rowsOf(rev0, "SELECT COUNT(*) AS n FROM line WHERE waits")
  await rev0.call("badge.set", { count: Math.min(row.n, 9999) }).catch(() => {})
  return row.n
}

const setState = (key, value) => ({ sql: "INSERT INTO state (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value", params: [key, value] })

/** Your own addresses: the accounts, and who sent the mail you sent. */
async function ownAddresses(rev0, boxes) {
  const [kept] = await rowsOf(rev0, "SELECT value FROM state WHERE key = 'own'")
  const own = new Set(boxes.map((b) => b.name).concat(JSON.parse((kept && kept.value) || "[]")).filter(Boolean))
  own.asked = !!kept
  return own
}

export default async function (params, rev0) {
  const p = params || {}
  const now = new Date().toISOString()
  const settings = await rev0.call("settings.get", {})
  const reminded = await remind(rev0, now, settings.language === "fr")
  const boxes = await mailboxes(rev0, settings, now)
  const own = await ownAddresses(rev0, boxes)
  const run = reader(rev0, own, now)

  /** One step for every mailbox that still can: what stops one leaves the others alone. */
  async function round(step, able) {
    for (const box of boxes) {
      if (box.failed || box.rests || !able(box) || !run.time()) continue
      try {
        await step(box)
      } catch (e) {
        // Gmail asks for a minute's rest after many pages: the place is kept, the next run goes on.
        if (box.place.read_at === now && /HTTP 4(03|29)/.test(messageOf(e))) box.rests = true
        else box.failed = e || new Error("Unknown error")
        Object.assign(box.place, { asked_at: null }, box.failed ? { error: messageOf(e), error_code: String((e && e.code) || "") } : {})
        await rev0.call("db.exec", saved(box.place))
      }
    }
  }

  if (p.older) boxes.forEach(run.older)
  // The page asks for run after run while there is more to read: those go on, no more. By the
  // clock an engine is asked less often, so the day's AI calls last for what you do yourself.
  const since = (box) => Date.parse(now) - (Date.parse(box.place.read_at) || 0)
  const again = (box) => (p.more && since(box) < 5 * 60000) || (box.ai && !p.now && !p.older && since(box) < AI_LOOK)
  await round((box) => { box.spent++; return run.newest(box) }, (box) => !again(box))
  await round(run.whose, (box) => !box.id && !own.asked && box.place.read_at)
  await round(run.check, (box) => box.place.read_at === now && (box.ai ? run.may(box) && Date.parse(now) - (Date.parse(box.place.checked_at) || 0) > CHECK_EVERY : !p.more))
  await run.orphans(boxes)
  const goes = (box) => !box.failed && !box.rests && box.spent < PAGES && run.left(box) && run.may(box)
  while (boxes.some(goes) && run.time()) await round((box) => { box.spent++; return run.further(box) }, goes)

  const failed = boxes.filter((b) => b.failed)
  const live = JSON.stringify(boxes.map((b) => b.id))
  await rev0.call("db.batch", { statements: twins(now, live).concat(HEAL, [setState("last_run_at", now)],
    own.size || own.asked ? [setState("own", JSON.stringify([...own]))] : [], boxes.some((b) => b.place.read_at === now) ? [setState("last_read_at", now)] : []) })
  const filed = run.new ? await file(rev0, now) : 0
  const waits = await badge(rev0)
  if (failed.length === boxes.length) {
    const e = failed[0].failed
    // Nothing is connected yet: the page says so, and that is no fault to report. A connection
    // that was picked and is not there any more is one: the board and Home say it.
    const picked = failed[0].id || (settings.connections && settings.connections.mail)
    if (e.code === "not_allowed" && !picked) return { ok: false, refused: true, error: messageOf(e) }
    throw e
  }
  const more = boxes.some((b) => !b.failed && run.left(b) && run.may(b))
  await rev0.call("log", { text: `${run.threads} threads read, ${run.new} new, ${filed} filed in the CRM, ${waits} wait, ${reminded} reminders${more ? ", more to read" : ""}` })
  return { ok: true, threads: run.threads, new: run.new, filed, waits, more }
}
