// What leaves for the service: a new issue (the page's form, an offer's Create, the agent tool
// create_issue) or a comment (the page's Comment, the share action "comment"). Your click is
// your Send, so it goes at once; with nobody's click it is a draft that waits for one.
//
// Each message has a word of its own (`once`), kept in the table leaving before it goes. When
// nobody knows whether it left, the service is read first: what is there is not made again.
// Asked for again, the board knows it by that word and never sends it twice.

// How far this computer's clock and the service's may be apart.
const APART = 5 * 60000

const NAMES = { github: "GitHub", linear: "Linear", jira: "Jira" }
const TRACKERS = { github: /github/i, linear: /linear/i, jira: /jira|atlassian/i }

// Where the issues live: the service the Settings name, else the tracker the connection is
// named after, else GitHub. When the two name different ones neither is guessed: `problem`.
function serviceOf(word, connection) {
  const named = Object.keys(TRACKERS).filter((k) => TRACKERS[k].test(connection))
  const service = word.toLowerCase() || named[0] || "github"
  if (!NAMES[service] || !named.length || named.includes(service)) return { service }
  return { service, problem: `The Settings say ${NAMES[service]}, and the connection is ${NAMES[named[0]]}. Pick the one you want in this app's Settings, in its menu.` }
}

// The app's settings: app.toml's [[settings]], changed in the app's Settings, in its menu.
// Each value is the human's or the manifest's default.
async function settings(rev0) {
  const { values, connections } = await rev0.call("settings.get", {})
  const p = {}
  for (const [k, v] of Object.entries(values || {})) p[k] = String(v == null ? "" : v).trim()
  Object.assign(p, serviceOf(p.service || "", (connections || {}).issues || ""))
  return p
}

function unknown(s) {
  return { problem: `The service "${s.service}" is not one this app knows. Write github, linear or jira as where your issues live, in this app's Settings, in its menu.` }
}

// ---------- what a service answers ----------

function tryJson(text) {
  if (typeof text !== "string" || !/^\s*[[{]/.test(text)) return text
  try {
    return JSON.parse(text)
  } catch (e) {
    return text
  }
}

// tools.call answers { result, text }: result may be JSON, a JSON string or MCP content.
function read(answer) {
  let value = tryJson(answer && answer.result !== undefined ? answer.result : answer)
  if (value && Array.isArray(value.content)) value = value.content
  if (Array.isArray(value) && value.length && value.every((p) => p && p.type === "text")) value = tryJson(value[0].text)
  if ((value == null || typeof value === "string") && answer && answer.text) value = tryJson(answer.text)
  return (value && value.structuredContent) || value
}

// The first list in the answer that holds something, however deep; null when it has no list.
function listIn(value, depth) {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== "object" || depth > 3) return null
  const lists = Object.values(value).map((inner) => listIn(inner, depth + 1)).filter(Boolean)
  return lists.find((list) => list.length) || lists[0] || null
}

// The words of a text, whether it is plain or a document (Jira's), for a comparison.
function wordsOf(value) {
  if (value && typeof value === "object") {
    return Object.values(value).map((v) => (typeof v === "object" || typeof v === "string" ? wordsOf(v) : "")).join(" ")
  }
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim()
}

// The first `max` characters, whole ones: half an emoji is a broken sign.
const cut = (value, max) => Array.from(String(value || "").trim()).slice(0, max).join("")

const nameOf = (v) => (v && typeof v === "object" ? v.name || v.key || "" : v || "")

// An issue of any service as this app keeps it; null when the answer does not name it.
function issueOf(s, item, title) {
  const it = (item && (item.issue || item)) || {}
  const f = it.fields || {}
  const url = String(it.html_url || it.url || "")
  const base = { title: it.title || f.summary || it.summary || title || "", url, state: nameOf(it.state) || nameOf(f.status) || nameOf(it.status) || "Open" }
  if (s.service === "github") {
    // The repository as GitHub writes it, which is how the list names it.
    const at = /github\.com\/([^/]+\/[^/]+)\/issues\/(\d+)/.exec(url) || []
    const number = it.number || at[2]
    const repo = at[1] || s.repo
    return number ? { ...base, id: `${repo}#${number}`, number: String(number), project: repo } : null
  }
  const id = String((s.service === "jira" ? it.key : it.identifier || it.id) || "")
  if (!id) return null
  const site = /\./.test(s.jira_site || "") ? s.jira_site.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : ""
  const link = s.service === "jira" ? (site ? `https://${site}/browse/${id}` : "") : url
  return { ...base, id, number: id, url: link, project: s.service === "jira" ? s.project : nameOf(it.team) || s.team }
}

// Whether `item` was made since `since`: an older one with the same words is another one.
function isNew(item, since) {
  const at = Date.parse(item.created_at || item.createdAt || (item.fields && item.fields.created) || item.created || "")
  return isNaN(at) || at >= since
}

// Who writes here, as GitHub names them; "" where a service does not say it.
async function writer(rev0, s) {
  if (s.service !== "github") return ""
  try {
    const me = read(await rev0.call("tools.call", { role: "issues", tool: "get_me", arguments: {} }))
    return String((me && me.login) || "")
  } catch (e) {
    return ""
  }
}

// Whether `me` wrote it, as far as anybody can tell: somebody else's same words are not yours.
function isMine(item, me) {
  const by = String((item.user && item.user.login) || "")
  return !me || !by || by.toLowerCase() === me.toLowerCase()
}

// What the service lists. An answer with no list says nothing of what is there.
async function ask(rev0, tool, args) {
  const answer = await rev0.call("tools.call", { role: "issues", tool, arguments: args })
  const list = answer && !answer.isError && listIn(read(answer), 0)
  if (!list) throw new Error("The service answered in a shape this app does not read.")
  return list
}

// ---------- a new issue ----------

function newIssue(s, title, body) {
  if (s.service === "linear") {
    if (!s.team) return { problem: "First set the Linear team for new issues in this app's Settings, in its menu." }
    return {
      tool: "create_issue", arguments: { title, description: body, team: s.team },
      newest: ["list_issues", { team: s.team, limit: 50 }],
    }
  }
  if (s.service === "jira") {
    if (!s.jira_site) return { problem: "First set your Jira site or cloud id in this app's Settings, in its menu." }
    if (!s.project) return { problem: "First set the Jira project key for new issues in this app's Settings, in its menu." }
    return {
      tool: "createJiraIssue",
      arguments: { cloudId: s.jira_site, projectKey: s.project, issueTypeName: "Task", summary: title, description: body },
      newest: ["searchJiraIssuesUsingJql", { cloudId: s.jira_site, jql: `project = "${s.project}" ORDER BY created DESC`, maxResults: 50 }],
    }
  }
  if (s.service !== "github") return unknown(s)
  const m = String(s.repo || "").match(/^\s*([^/\s]+)\/([^/\s]+)\s*$/)
  if (!m) return { problem: "First set the repository for new issues (owner/name) in this app's Settings, in its menu." }
  const where = { owner: m[1], repo: m[2] }
  return { tool: "issue_write", arguments: { method: "create", ...where, title, body }, newest: ["list_issues", { ...where, perPage: 50 }] }
}

async function issueCall(p, s, rev0) {
  const id = Number(p.proposal_id)
  let title = cut(p.title, 300)
  let body = cut(p.body, 20000)
  if (id) {
    const found = await rev0.call("db.query", { sql: "SELECT title, body, status FROM proposal WHERE id = ?1", params: [id] })
    const row = found.rows && found.rows[0]
    if (!row) return { problem: "That proposal is gone. It may have been dismissed." }
    if (row[2] === "waiting" && !p.made) return { problem: "This one is already a draft waiting for your Send." }
    title = row[0]
    body = row[1] || ""
  } else if (!title) return { problem: "Pick a proposal to create." }
  const call = newIssue(s, title, body)
  if (call.problem) return call
  return {
    ...call, title, id,
    key: id ? `offer:${id}` : p.form ? "issue" : `agent:${title}`,
    words: JSON.stringify([title, body]),
    // Corrected after nobody knew: it is still the issue of this title.
    same: (words) => JSON.parse(words)[0] === title,
    there: async (since) => {
      const items = await ask(rev0, ...call.newest)
      const me = await writer(rev0, s)
      const same = (i) => wordsOf(i.title || i.summary || (i.fields && i.fields.summary)) === wordsOf(title)
      return items.find((i) => i && !i.pull_request && same(i) && isNew(i, since) && isMine(i, me)) || null
    },
    urlOf: (item) => (issueOf(s, item, title) || {}).url || "",
    made: (item) => keepIssue(rev0, s, item, title, id),
  }
}

// The issue is in the list from now on, and its offer leaves.
async function keepIssue(rev0, s, item, title, offer) {
  const it = issueOf(s, item, title)
  const statements = offer ? [{ sql: "DELETE FROM proposal WHERE id = ?1", params: [offer] }] : []
  if (it) {
    const now = new Date().toISOString()
    statements.push({
      sql: "INSERT INTO issue (id, number, title, url, project, state, labels, updated_at, synced_at, made_at, service, waits) " +
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, '[]', ?7, ?7, ?7, ?8, 0) ON CONFLICT (id) DO UPDATE SET made_at = excluded.made_at",
      params: [it.id, it.number, it.title, it.url, it.project, it.state, now, s.service],
    })
  }
  if (statements.length) await rev0.call("db.batch", { statements })
  return it ? { id: it.id, url: it.url } : {}
}

// ---------- a comment ----------

function comment(s, issueId, body) {
  if (s.service === "linear") return { tool: "create_comment", arguments: { issueId, body }, said: ["list_comments", { issueId }] }
  if (s.service === "jira") {
    if (!s.jira_site) return { problem: "First set your Jira site or cloud id in this app's Settings, in its menu." }
    return {
      tool: "addCommentToJiraIssue", arguments: { cloudId: s.jira_site, issueIdOrKey: issueId, commentBody: body },
      said: ["getJiraIssue", { cloudId: s.jira_site, issueIdOrKey: issueId, fields: ["comment"] }],
    }
  }
  if (s.service !== "github") return unknown(s)
  const m = String(issueId).match(/^([^/]+)\/([^#]+)#(\d+)$/)
  if (!m) return { problem: "This issue's id does not name a GitHub repository and number." }
  const where = { owner: m[1], repo: m[2], issue_number: Number(m[3]) }
  return { tool: "add_issue_comment", arguments: { ...where, body }, said: ["issue_read", { method: "get_comments", ...where, perPage: 100 }] }
}

function commentCall(p, s, rev0) {
  const issueId = String(p.issue_id || p.key || "").trim()
  const body = String(p.body || "").trim()
  if (!issueId) return { problem: "Pick an issue to comment on." }
  if (!body) return { problem: "Write the comment first." }
  const call = comment(s, issueId, body)
  if (call.problem) return call
  return {
    ...call, title: issueId, key: `comment:${issueId}`, words: body, same: (words) => words === body,
    // GitHub answers the oldest comments first: page after page, to the last ones.
    there: async (since) => {
      const me = await writer(rev0, s)
      for (let page = 1; page <= 10; page++) {
        const items = await ask(rev0, call.said[0], page > 1 ? { ...call.said[1], page } : call.said[1])
        const found = items.find((c) => c && wordsOf(c.body) === wordsOf(body) && isNew(c, since) && isMine(c, me))
        if (found || s.service !== "github" || items.length < 100) return found || null
      }
      return null
    },
    made: async () => ({}),
  }
}

// ---------- leaving, once ----------

function newWord() {
  return "issues:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8)
}

function note(rev0, call, once, left) {
  return rev0.call("db.exec", {
    sql: "INSERT INTO leaving (key, once, words, left_at) VALUES (?1, ?2, ?3, ?4) " +
      "ON CONFLICT (key) DO UPDATE SET once = excluded.once, words = excluded.words, left_at = CASE WHEN ?4 IS NULL THEN NULL ELSE coalesce(CASE WHEN leaving.once = ?2 THEN leaving.left_at END, ?4) END",
    params: [call.key, once, call.words, left ? new Date().toISOString() : null],
  })
}

function forget(rev0, call) {
  return rev0.call("db.exec", { sql: "DELETE FROM leaving WHERE key = ?1", params: [call.key] })
}

// Sends it under `once`: { state, result }. The row says that it may have left before it
// does, so a run that is cut leaves the truth behind.
async function leave(rev0, call, once) {
  await note(rev0, call, once, true)
  let answer
  try {
    answer = await rev0.call("tools.call", { role: "issues", tool: call.tool, arguments: call.arguments, once })
  } catch (e) {
    if (e && e.code === "timeout") return { state: "unsure" }
    await note(rev0, call, once, false)
    throw e
  }
  if (!answer || answer.outbox == null || answer.state === "sent") return { state: "made", result: read(answer) }
  return { state: answer.state || "waiting", outbox: String(answer.outbox) }
}

// What became of it: made, a draft, on its way, or nobody knows. `sure`: the person looked
// themselves and wants it sent again.
async function deliver(rev0, call, sure) {
  const kept = await rev0.call("db.query", { sql: "SELECT once, words, left_at FROM leaving WHERE key = ?1", params: [call.key] })
  const [once, words, left] = (kept.rows && kept.rows[0]) || []
  if (sure || words === undefined || !call.same(words)) return leave(rev0, call, newWord())
  // One that may have left is looked for first. The board alone cannot tell: it sends again
  // what the person let go of in the app's menu while nobody knew.
  if (left) {
    const found = await call.there(Date.parse(left) - APART).catch((e) => {
      throw Object.assign(new Error(String((e && e.message) || e)), { blind: true })
    })
    // The one that is there has the words of before: the person decides.
    if (found && words !== call.words) return { state: "changed", url: call.urlOf(found) }
    if (found) return { state: "made", result: found, found: true }
  }
  // The board knows it by its word: what left answers what it gave, what never left goes now.
  const known = once && (words === call.words || !left)
  const came = known ? await leave(rev0, call, once) : { state: "unsure" }
  // It is not there, and it is not on its way: it goes under a new word.
  return came.state === "unsure" && left ? leave(rev0, call, newWord()) : came
}

export default async function (params, rev0) {
  const p = params || {}
  const s = await settings(rev0)
  // What left already is kept, whatever the Settings say since.
  const call = s.problem && !p.made ? s : await (p.issue_id || p.key || p.comment ? commentCall(p, s, rev0) : issueCall(p, s, rev0))
  if (call.problem) {
    await rev0.call("log", { text: `Not sent: ${call.problem}` })
    return { ok: false, error: call.problem }
  }
  let came
  try {
    came = p.made ? { state: "made", result: read(p.made.result === undefined ? { result: p.made } : p.made) } : await deliver(rev0, call, p.sure === true)
  } catch (e) {
    const message = String((e && (e.message || e.text)) || e)
    await rev0.call("log", { text: `Not sent: ${message}` })
    if (e && e.blind) return { ok: false, unsure: true, blind: true, error: message }
    // No connection picked for the role yet is a state, not a fault.
    if (e && e.code === "not_allowed") return { ok: false, refused: true, error: message }
    throw e
  }
  if (came.state === "made") {
    const it = await call.made(came.result)
    await forget(rev0, call)
    await rev0.call("log", { text: came.found ? `"${call.title}" was there already: nothing was sent twice` : `Sent: "${call.title}"` })
    return { ok: true, waiting: false, found: Boolean(came.found), ...it }
  }
  if (came.state === "waiting") {
    await forget(rev0, call)
    if (call.id) await rev0.call("db.exec", { sql: "UPDATE proposal SET status = 'waiting', outbox_id = ?1 WHERE id = ?2", params: [came.outbox, call.id] })
    await rev0.call("log", { text: `"${call.title}" is a draft waiting for your Send` })
    return { ok: true, outbox: came.outbox, waiting: true }
  }
  if (came.state === "changed") {
    await rev0.call("log", { text: `"${call.title}" was there already, with the words of before` })
    return { ok: false, unsure: true, changed: true, url: came.url, error: "It was created already, without what was changed since." }
  }
  if (came.state === "declined") {
    await forget(rev0, call)
    return { ok: false, error: "This one was discarded." }
  }
  await rev0.call("log", { text: `Nobody knows yet whether "${call.title}" left` })
  return { ok: false, unsure: true, leaving: came.state === "sending", error: "It may have been sent: the service never answered. Look there before you try again." }
}
