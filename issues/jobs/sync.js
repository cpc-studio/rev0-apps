// The sync and refresh jobs both run this file: reads the settings, then what is assigned to you
// through the issues role, page by page to the end, within its time. What came is written in one
// go, only what changed, and a read that began later always wins. An issue made here stays in
// the list though nobody is assigned to it, until it is finished, and one made while a read was
// on its way is none of that read's business.

const PAGE = 100
const PAGES = 20
// The board ends a run after 30 s: past this no other read begins.
const SPEND = 14000
// GitHub's search gives its first 1,000 and refuses the page after.
const GIVES = { github: 1000 }
// The issues made here that one run reads again, and for how long they stay.
const MADE = 5
const STAYS = 30 * 86400000
const FINISHED = /\b(cancel|duplicate|won'?t|not planned|done|closed|resolved|complete|merged|released)/i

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
  const connection = (connections || {}).issues || ""
  Object.assign(p, serviceOf(p.service || "", connection))
  p.connected = !!connection
  return p
}

function tryJson(text) {
  if (typeof text !== "string") return text
  const t = text.trim()
  if (!t || (t[0] !== "{" && t[0] !== "[")) return text
  try {
    return JSON.parse(t)
  } catch (e) {
    return text
  }
}

// tools.call answers { result, text }: result may be JSON, a JSON string or MCP content.
function looseResult(answer) {
  let value = answer && answer.result !== undefined ? answer.result : answer
  value = tryJson(value)
  if (value && !Array.isArray(value) && Array.isArray(value.content)) value = value.content
  if (Array.isArray(value) && value.length && value.every((p) => p && p.type === "text")) {
    const parts = value.map((p) => tryJson(p.text))
    value = parts.length === 1 ? parts[0] : parts
  }
  if ((value === undefined || value === null || typeof value === "string") && answer && answer.text) {
    const fromText = tryJson(answer.text)
    if (typeof fromText !== "string") value = fromText
  }
  if (value && value.structuredContent) value = value.structuredContent
  return value
}

function listFrom(value, keys) {
  if (Array.isArray(value)) return value
  if (!value || typeof value !== "object") return []
  for (const key of keys) {
    const inner = value[key]
    if (Array.isArray(inner)) return inner
    if (inner && typeof inner === "object") {
      const deeper = listFrom(inner, keys)
      if (deeper.length) return deeper
    }
  }
  return []
}

function labelNames(labels) {
  const list = Array.isArray(labels) ? labels : listFrom(labels, ["nodes", "labels", "items"])
  return list.map((l) => (typeof l === "string" ? l : (l && (l.name || l.label)) || "")).filter(Boolean)
}

function nameOf(v) {
  if (!v) return ""
  if (typeof v === "string") return v
  return v.name || v.key || v.title || ""
}

function fromGithub(item) {
  const repoUrl = item.repository_url || ""
  const match = repoUrl.match(/repos\/([^/]+\/[^/]+)$/)
  let repo = match ? match[1] : ""
  if (!repo && item.html_url) {
    const m = String(item.html_url).match(/github\.com\/([^/]+\/[^/]+)\//)
    repo = m ? m[1] : ""
  }
  if (!repo && item.repository) repo = item.repository.full_name || nameOf(item.repository)
  return {
    id: `${repo}#${item.number}`,
    number: String(item.number || ""),
    title: item.title || "",
    url: item.html_url || item.url || "",
    project: repo,
    state: item.state || "open",
    labels: labelNames(item.labels),
    updated_at: item.updated_at || "",
  }
}

function fromLinear(item) {
  return {
    id: item.identifier || item.id,
    number: item.identifier || "",
    title: item.title || "",
    url: item.url || "",
    project: nameOf(item.team) || nameOf(item.project),
    state: nameOf(item.state) || item.status || "",
    labels: labelNames(item.labels),
    updated_at: item.updatedAt || item.updated_at || "",
  }
}

function fromJira(item, site) {
  const f = item.fields || {}
  let url = item.url || ""
  if (!url && item.self) {
    const m = String(item.self).match(/^(https?:\/\/[^/]+)/)
    if (m && !/api\.atlassian\.com/.test(m[1])) url = `${m[1]}/browse/${item.key}`
  }
  if (!url && site && /\./.test(site)) {
    const host = site.replace(/^https?:\/\//, "").replace(/\/.*$/, "")
    url = `https://${host}/browse/${item.key}`
  }
  return {
    id: item.key || item.id,
    number: item.key || "",
    title: f.summary || item.summary || "",
    url,
    project: nameOf(f.project) || nameOf(item.project),
    state: nameOf(f.status) || nameOf(item.status),
    labels: labelNames(f.labels),
    updated_at: f.updated || item.updated || "",
  }
}

// One page of what is assigned to the person: `at` is what the page before said of the next.
function requestFor(s, at) {
  if (s.service === "linear") {
    return { tool: "list_issues", arguments: { assignee: "me", limit: PAGE, ...(at ? { cursor: at } : {}) } }
  }
  if (s.service === "jira") {
    if (!s.jira_site) return { problem: "First set your Jira site or cloud id in this app's Settings, in its menu." }
    return {
      tool: "searchJiraIssuesUsingJql",
      arguments: {
        cloudId: s.jira_site,
        jql: "assignee = currentUser() AND resolution = Unresolved ORDER BY updated DESC",
        maxResults: PAGE,
        ...(at ? { nextPageToken: at } : {}),
      },
    }
  }
  if (s.service !== "github") {
    return { problem: `The service "${s.service}" is not one this app reads. Write github, linear or jira as where your issues live, in this app's Settings, in its menu.` }
  }
  return { tool: "search_issues", arguments: { query: "is:issue is:open assignee:@me", sort: "updated", order: "desc", perPage: PAGE, ...(at ? { page: at } : {}) } }
}

// How many there are, when the service says it.
function totalOf(value) {
  const n = value && [value.total_count, value.totalCount, value.total].find((v) => typeof v === "number")
  return typeof n === "number" ? n : null
}

// What names the page after this one, or "" at the end.
function nextOf(s, value, page, count) {
  if (page * PAGE >= GIVES[s.service]) return ""
  if (s.service === "github") {
    const total = totalOf(value)
    return count && (total === null ? count === PAGE : page * PAGE < total) ? page + 1 : ""
  }
  const info = (value && (value.pageInfo || value.issues && value.issues.pageInfo)) || value || {}
  if (info.hasNextPage === false || info.isLast === true) return ""
  return value && (value.nextPageToken || info.endCursor || info.nextCursor || info.cursor) || ""
}

function rowsOf(s, value) {
  const raw = listFrom(value, ["items", "issues", "nodes", "data", "results", "values"])
  const rows = s.service === "linear" ? raw.map(fromLinear) : s.service === "jira" ? raw.map((i) => fromJira(i, s.jira_site)) : raw.filter((i) => !i.pull_request).map(fromGithub)
  return { count: raw.length, rows: rows.filter((r) => r.id) }
}

async function ask(rev0, tool, args) {
  const answer = await rev0.call("tools.call", { role: "issues", tool, arguments: args })
  if (answer && answer.isError) throw new Error(answer.text || "The service refused the request.")
  const value = looseResult(answer)
  if (typeof value === "string" && value.trim()) throw new Error(value.trim())
  return value
}

// What is assigned to the person: { rows, total, more }. `more`: the service has others, which it
// does not give (`most`: how many it gives), or which there was no time left to read (`cut`).
async function assigned(rev0, s, until) {
  const rows = new Map()
  let total = null
  let at = ""
  for (let page = 1; page <= PAGES; page++) {
    const req = requestFor(s, at)
    const value = await ask(rev0, req.tool, req.arguments)
    const read = rowsOf(s, value)
    read.rows.forEach((r) => rows.set(r.id, r))
    if (totalOf(value) !== null) total = totalOf(value)
    const next = nextOf(s, value, page, read.count)
    at = next === at ? "" : next
    if (!at) {
      const most = total > GIVES[s.service] ? GIVES[s.service] : 0
      return { rows: [...rows.values()], total: total || rows.size, more: most > 0, most }
    }
    if (Date.now() > until) break
  }
  return { rows: [...rows.values()], total, more: true, cut: true }
}

// The issues made here that the list above does not hold, read one by one, the ones not looked
// at for longest first; one that cannot be read stays as it is.
async function madeHere(rev0, s, seen, now, until) {
  const found = await rev0.call("db.query", {
    sql: "SELECT id FROM issue WHERE made_at > ?1 AND service = ?2 ORDER BY coalesce(looked_at, ''), made_at DESC LIMIT 50",
    params: [new Date(now - STAYS).toISOString(), s.service],
  })
  const ids = (found.rows || []).map((r) => String(r[0])).filter((id) => !seen.has(id))
  const rows = []
  const looked = []
  const gone = []
  for (const id of ids.slice(0, MADE)) {
    if (Date.now() > until) break
    looked.push(id)
    const m = /^([^/]+)\/([^#]+)#(\d+)$/.exec(id)
    if (s.service === "github" && !m) continue
    const req = s.service === "linear" ? ["get_issue", { id }]
      : s.service === "jira" ? ["getJiraIssue", { cloudId: s.jira_site, issueIdOrKey: id }]
      : ["issue_read", { method: "get", owner: m[1], repo: m[2], issue_number: Number(m[3]) }]
    try {
      const value = await ask(rev0, req[0], req[1])
      const item = (value && value.issue) || value
      const row = s.service === "linear" ? fromLinear(item) : s.service === "jira" ? fromJira(item, s.jira_site) : fromGithub(item)
      // One whose repository or team has another name since is still this one: it goes on
      // under the id it was made with, until the list above has it under its new one.
      if (!item || !(item.number || item.identifier || item.key || item.id)) continue
      if (row.id !== id && seen.has(row.id)) gone.push(id)
      else rows.push({ ...row, id })
    } catch (e) {
      // The next run asks again.
    }
  }
  return { ids, rows, looked, gone }
}

// ---------- what is kept ----------

const COLUMNS = ["id", "number", "title", "url", "project", "state", "labels", "updated_at", "service", "waits"]
// Only while no read that began later was here first.
const LATEST = "NOT EXISTS (SELECT 1 FROM state WHERE key = 'read_began' AND value > ?1)"

function cells(r, s, own) {
  return [r.id, r.number, r.title, r.url, r.project, r.state, JSON.stringify(r.labels), r.updated_at, s.service, own && !FINISHED.test(r.state || "") ? 1 : 0]
}

// The list as it was read, in one write: what is gone leaves, but what a cut read did not
// reach stays, and so does what was made here and is not finished.
function keepList(s, read, made, now) {
  const rows = read.rows.map((r) => cells(r, s, true)).concat(made.rows.filter((r) => !FINISHED.test(r.state || "")).map((r) => cells(r, s, false)))
  const finished = made.rows.filter((r) => FINISHED.test(r.state || "")).map((r) => r.id).concat(made.gone)
  const kept = rows.map((r) => r[0]).concat(made.ids.filter((id) => !finished.includes(id)))
  const news = COLUMNS.slice(1)
  const state = {
    last_read: now, last_read_service: s.service, last_service: s.service, last_error: "", last_refused: "", last_failed: "",
    total: read.total === null ? "" : String(read.total), more: read.more ? "1" : "", most: read.most ? String(read.most) : "",
  }
  return [
    {
      sql: `DELETE FROM issue WHERE (service <> ?3 OR (?4 = 0 AND id NOT IN (SELECT value FROM json_each(?2)) AND coalesce(made_at, '') < ?1)) AND ${LATEST}`,
      params: [now, JSON.stringify(kept), s.service, read.cut ? 1 : 0],
    },
    {
      sql: `INSERT INTO issue (${COLUMNS.join(", ")}, synced_at) SELECT ${COLUMNS.map((_, i) => "it.value ->> " + i).join(", ")}, ?1 FROM json_each(?2) AS it WHERE ${LATEST} ` +
        `ON CONFLICT (id) DO UPDATE SET ${news.concat("synced_at").map((c) => `${c} = excluded.${c}`).join(", ")} ` +
        `WHERE (${news.map((c) => "issue." + c).join(", ")}) IS NOT (${news.map((c) => "excluded." + c).join(", ")})`,
      params: [now, JSON.stringify(rows)],
    },
    { sql: `UPDATE issue SET looked_at = ?1 WHERE id IN (SELECT value FROM json_each(?2)) AND ${LATEST}`, params: [now, JSON.stringify(made.looked)] },
    {
      sql: `INSERT INTO state (key, value) SELECT it.key, it.value FROM json_each(?2) AS it WHERE ${LATEST} ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      params: [now, JSON.stringify(state)],
    },
    { sql: `INSERT INTO state (key, value) SELECT 'read_began', ?1 WHERE ${LATEST} ON CONFLICT (key) DO UPDATE SET value = excluded.value`, params: [now] },
  ]
}

function plainError(e) {
  const text = (e && (e.message || e.text)) || String(e)
  return text.length > 500 ? Array.from(text).slice(0, 500).join("") + "…" : text
}

async function setState(rev0, values) {
  await rev0.call("db.exec", {
    sql: "INSERT INTO state (key, value) SELECT key, value FROM json_each(?1) WHERE 1 ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    params: [JSON.stringify(values)],
  })
}

export default async function (params, rev0) {
  const began = Date.now()
  const now = new Date(began).toISOString()
  const until = began + SPEND
  const s = await settings(rev0)
  // A read that did not happen keeps last_read: it is only written when a read works.
  const notice = async (message, refused, failed) => {
    await setState(rev0, { last_service: s.service, last_error: message, last_refused: refused ? "1" : "", last_failed: failed ? "1" : "" })
    await rev0.call("log", { text: `Not read: ${message}` })
  }
  const req = s.problem ? s : requestFor(s, "")
  if (req.problem) {
    // A missing setting is the human's next step, not a fault.
    await notice(req.problem)
    return { ok: false, error: req.problem }
  }
  try {
    const read = await assigned(rev0, s, until)
    const made = await madeHere(rev0, s, new Set(read.rows.map((r) => r.id)), began, until)
    await rev0.call("db.batch", { statements: keepList(s, read, made, now) })
    await rev0.call("log", { text: `${read.rows.length} issues from ${s.service}` + (read.more ? `, of ${read.total === null ? "more" : read.total}` : "") })
    return { ok: true, service: s.service, count: read.rows.length, total: read.total, more: read.more }
  } catch (e) {
    const refused = !!(e && e.code === "not_allowed") && !s.connected
    await notice(plainError(e), refused, !refused)
    // No connection picked for the role yet is a state: end the run so the job stays on. All
    // else fails with what refused it, which the board says over the page.
    if (refused) return { ok: false, refused: true, error: plainError(e) }
    throw e
  }
}
