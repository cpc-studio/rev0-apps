// The agent tools search_mail, read_thread and write_mail, and the share action "reply". Each
// goes through the mail role as the page does, through the account the mail is of. Reading runs
// at once; a mail leaves at once when you asked for it in a chat, else it waits as a draft for
// your Send. One file, so each job says which it is by what its params hold: key answers a
// thread, thread_id reads one, body writes a new mail, query searches.

function messageOf(e) {
  return (e && (e.message || e.code)) || String(e)
}

async function rowsOf(rev0, sql, params) {
  const { columns, rows } = await rev0.call("db.query", { sql, params: params || [] })
  return (rows || []).map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]])))
}

/** The accounts mail is read and sent through: the app's own sign ins, else the connection. */
async function accountsOf(rev0) {
  const s = await rev0.call("settings.get", {})
  const signed = ((s && s.sign_ins && s.sign_ins.google) || []).map((a) => ({ id: String(a.id), name: String(a.account || "").toLowerCase() }))
  return signed.length ? signed : [{ id: "", name: "" }]
}

function asked(tool, args, account, once) {
  return Object.assign({ role: "mail", tool, arguments: args }, account ? { account } : {}, once ? { once } : {})
}

/** A tool's answer: an object, or the JSON a connection wrote as text. */
function read(answer) {
  let r = answer && answer.result
  if (Array.isArray(r) || (r && Array.isArray(r.content))) r = (r.content || r).map((p) => p.text || "").join("")
  if (r == null || r === "") r = answer && answer.text
  if (typeof r !== "string") return r || {}
  try { return JSON.parse(r) } catch (e) { return { text: r } }
}

/* ---------- reading ---------- */

function nameIn(m, address) {
  const named = (m.addressDisplayNames || []).find((n) => String(n.emailAddress).toLowerCase() === String(address).toLowerCase())
  return named ? `${named.displayName} <${address}>` : String(address || "")
}

/** One mail as an agent reads it: who, whom, when and all its words. */
function told(m) {
  const all = (v) => [].concat(v || []).map((a) => nameIn(m, a))
  const text = m.plaintextBody || m.plainTextBody || m.body || ""
  return Object.assign({ id: m.id, date: m.date, from: nameIn(m, m.sender || m.from), to: all(m.toRecipients || m.to), cc: all(m.ccRecipients || m.cc), subject: m.subject },
    text ? { text } : { first_words: m.snippet || "", whole: false },
    (m.attachments || []).length ? { attachments: m.attachments.map((a) => a.filename) } : {})
}

async function search(rev0, accounts, query, limit) {
  const threads = []
  const failed = []
  for (const a of accounts) {
    try {
      const found = read(await rev0.call("tools.call", asked("search_threads", { query, pageSize: limit, view: "THREAD_VIEW_SUMMARY" }, a.id)))
      const list = Array.isArray(found) ? found : found.threads || []
      for (const t of list) {
        const m = (t.messages || [])[(t.messages || []).length - 1] || t
        threads.push(Object.assign(a.id ? { thread_id: `${t.id}~${a.id}`, account: a.name } : { thread_id: t.id },
          { subject: m.subject || t.subject, from: nameIn(m, m.sender || m.from), date: m.date, first_words: m.snippet, unread: (m.labelIds || t.labelIds || []).includes("UNREAD") }))
      }
    } catch (e) {
      failed.push(messageOf(e))
    }
  }
  if (failed.length === accounts.length) throw new Error(failed[0])
  // Several accounts answer one search: the newest mail first, whichever it came to.
  threads.sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")))
  return Object.assign({ ok: true, threads: threads.slice(0, limit) }, failed.length ? { not_searched: failed } : {})
}

/** The thread an id names: a record's key, or an id search_mail answered. */
async function threadOf(rev0, id) {
  const [here] = await rowsOf(rev0, "SELECT * FROM thread WHERE id = ?1", [id])
  if (here) return here
  const [gmail, account] = id.split("~")
  const [known] = await rowsOf(rev0, "SELECT * FROM thread WHERE gmail_id = ?1 AND (?2 = '' OR account_id = ?2)", [gmail, account || ""])
  return known || { gmail_id: gmail, account_id: account || "" }
}

async function readThread(rev0, id) {
  const t = await threadOf(rev0, id)
  const got = read(await rev0.call("tools.call", asked("get_thread", { threadId: t.gmail_id, messageFormat: "PLAIN_TEXT" }, t.account_id)))
  return { ok: true, thread: { thread_id: id, account: t.account || undefined, messages: (got.messages || []).map(told) } }
}

/* ---------- sending ---------- */

const ROBOT = /(^|[._+-])(no[._-]?reply|do[._-]?not[._-]?reply|ne[._-]?pas[._-]?repondre|mailer(-daemon)?|bounces?)([._+-]|@)/i
const ADDRESS = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/

const listed = (v) => (Array.isArray(v) ? v : String(v || "").split(/[,;]+/)).map((s) => (/<([^<>]+)>/.exec(s) || [0, s])[1].trim().toLowerCase()).filter(Boolean)

/** Whom an answer goes to: where the mail asks for answers, else who wrote it; the others of it
    as copies when everybody is answered. Your own addresses are left out, and a thread whose
    last mail is yours goes to the people you wrote to. The page follows the same rule. */
function whom(mail, all, own) {
  const of = (list) => (list || []).map((p) => p.email).filter(Boolean)
  const others = (list) => list.filter((a, i) => !own.has(a) && list.indexOf(a) === i)
  const first = mail.mine ? of(mail.to) : of(mail.reply_to).length ? of(mail.reply_to) : of([mail.from])
  const to = others(first).length ? others(first) : first
  const rest = mail.mine ? of(mail.cc) : of(mail.to).concat(of(mail.cc))
  return { to, cc: all ? others(rest).filter((a) => !to.includes(a)) : [] }
}

/** The same words to the same people are the same mail: asked twice, it leaves once. */
function named(parts) {
  let [a, b] = [2166136261, 5381]
  for (const c of JSON.stringify(parts)) {
    a = Math.imul(a ^ c.charCodeAt(0), 16777619)
    b = (Math.imul(b, 33) ^ c.charCodeAt(0)) | 0
  }
  return "agent:" + (a >>> 0).toString(16) + (b >>> 0).toString(16)
}

/** Sends as the page does. The mail is written down before it leaves, with what became of it, so
    you find it on its thread. */
async function leave(rev0, m) {
  const now = new Date().toISOString()
  const once = named([m.answers, m.account_id, m.to, m.cc, m.subject, m.body])
  await rev0.call("db.exec", {
    sql: "INSERT INTO sent (once, thread_id, answers, account_id, account, to_list, cc_list, subject, body, state, by_agent, created_at, changed_at) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'sending', 1, ?10, ?10) ON CONFLICT(once) DO NOTHING",
    params: [once, m.thread_id || "", m.answers || "", m.account_id, m.account, JSON.stringify(m.to), JSON.stringify(m.cc), m.subject, m.body, now],
  })
  const became = (state, why, outbox) => rev0.call("db.exec", { sql: "UPDATE sent SET state = ?2, why = ?3, outbox = COALESCE(?4, outbox), changed_at = ?5 WHERE once = ?1", params: [once, state, why, outbox, now] })
  const args = Object.assign({ to: m.to, cc: m.cc, subject: m.subject, body: m.body }, m.answers ? { replyToMessageId: m.answers } : {})
  let answer
  try {
    answer = await rev0.call("tools.call", asked("send_message", args, m.account_id, once))
  } catch (e) {
    await became("failed", messageOf(e), null)
    throw e
  }
  const waits = answer && answer.outbox != null
  const state = waits ? String(answer.state || "waiting") : "sent"
  await became(state, "", waits ? Number(answer.outbox) : null)
  await rev0.call("log", { text: `A mail to ${m.to.join(", ")}: ${state}` })
  return Object.assign({ ok: true, state, to: m.to, cc: m.cc, waiting: state === "waiting" }, waits ? { outbox: String(answer.outbox) } : {},
    state === "unsure" ? { note: "This may have left. Look in the sent mail before it is sent again." } : {})
}

function words(p) {
  const body = String(p.body == null ? "" : p.body).trim()
  if (!body) throw new Error("Write the mail's text first.")
  if (body.length > 50000) throw new Error("This mail is too long: 50,000 letters is the most. Nothing was sent.")
  return body
}

async function reply(rev0, accounts, p) {
  const [t] = await rowsOf(rev0, "SELECT * FROM thread WHERE id = ?1", [String(p.key)])
  if (!t) throw new Error(`There is no thread ${JSON.stringify(p.key)} in the Inbox.`)
  const mail = t.last_mail ? JSON.parse(t.last_mail) : { id: t.message_id, from: { email: t.from_email } }
  if (!mail.id) throw new Error("This thread has no message to reply to yet: the Inbox reads it again soon.")
  const [kept] = await rowsOf(rev0, "SELECT value FROM state WHERE key = 'own'")
  const { to, cc } = whom(mail, p.reply_all === true, new Set(accounts.map((a) => a.name).concat(JSON.parse((kept && kept.value) || "[]"))))
  if (!to.length) throw new Error("This mail names nobody to answer: write to the person with write_mail.")
  if (to.every((a) => ROBOT.test(a))) throw new Error(`${to[0]} takes no answers. Write to a person with write_mail.`)
  const subject = /^\s*(re|réf?|aw)\s*:/i.test(t.subject) ? t.subject : "Re: " + t.subject
  return leave(rev0, { thread_id: t.id, answers: mail.id, account_id: t.account_id, account: t.account, to, cc, subject, body: words(p) })
}

async function write(rev0, accounts, p) {
  const [to, cc] = [listed(p.to), listed(p.cc)]
  const wrong = to.concat(cc).find((a) => !ADDRESS.test(a))
  if (wrong || !to.length) throw new Error(wrong ? `${wrong} is not an address.` : "Name the address it goes to.")
  const from = String(p.from || "").trim().toLowerCase()
  const account = from ? accounts.find((a) => a.name === from) : accounts[0]
  if (!account) throw new Error(`${from} is not an account of the Inbox: ${accounts.map((a) => a.name).join(", ") || "it has one connection, leave from out"}.`)
  return leave(rev0, { account_id: account.id, account: account.name, to, cc, subject: String(p.subject || "").trim(), body: words(p) })
}

export default async function (params, rev0) {
  const p = params || {}
  const accounts = await accountsOf(rev0)
  try {
    if (p.key != null) return await reply(rev0, accounts, p)
    if (p.thread_id != null) {
      const id = String(p.thread_id).trim()
      if (!id) throw new Error("Name the thread to read: its id, from find_records or search_mail.")
      return await readThread(rev0, id)
    }
    if (p.body != null) return await write(rev0, accounts, p)
    const query = String(p.query == null ? "" : p.query).trim()
    if (!query) throw new Error("Give a search, as Gmail takes it: from:ada newer_than:30d.")
    return await search(rev0, accounts, query, Math.min(Math.max(Number(p.limit) || 10, 1), 25))
  } catch (e) {
    if (!e || e.code !== "not_allowed") throw e
    return { ok: false, refused: true, error: messageOf(e) }
  }
}
