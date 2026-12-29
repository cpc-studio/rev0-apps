/* Issues app: what the sync job read, in the statuses it is in. One issue opens beside the list
   (issue.js); what other apps offer is in its own tab (offers.js). */
(function () {
  "use strict"

  var M = (window.Issues = window.Issues || {})
  var kit = window.kit
  var Prefs = window.Prefs

  M.issues = []
  M.offers = []
  M.unsure = {} // the words of what may have left without an answer, by the key of its row
  M.selected = null
  var meta = {}
  var tab = "assigned"
  var reading = false
  var open = false // the lines after the first FIRST are drawn too
  var found = null // what the search found: { id: true }
  var list = [] // what the search left, as shown() orders it: { issue, status }
  var trouble = null // what the page could not do: { title, text }

  var FIRST = 50
  var MINE = "https://github.com/issues/assigned"
  var PART = 300 // read at a time: one answer holds 1 MB

  function $(id) { return document.getElementById(id) }
  M.$ = $

  /** An error from the bridge or a job, in plain words. */
  M.plain = function (err) {
    if (!err) return T("Something went wrong.")
    if (err.code === "timeout") return T("The service took too long to answer. Try again in a moment.")
    var msg = T.said(kit.why(err.message || err.text || err.error || err, Prefs.serviceName()))
    return err.code === "unavailable" ? T("The connection is not available right now: {why}", { why: msg }) : msg
  }

  M.moment = function (iso) {
    var d = kit.date(iso)
    return d ? kit.day(d) + ", " + kit.time(d) : String(iso || "")
  }

  /* ---------- statuses ---------- */

  /* The service's own word decides the ring: how far it is, its colour, its place in the list. */
  var STAGES = [
    [/cancel|duplicate|won'?t|not planned/, { rank: 6, tone: "quiet", part: 1 }],
    [/done|closed|resolved|complete|merged|released/, { rank: 5, tone: "accent", part: 1 }],
    [/review|testing|\bqa\b|verify/, { rank: 1, tone: "ok", part: 0.75 }],
    [/progress|doing|started|active|blocked/, { rank: 0, tone: "warn", part: 0.5 }],
    [/backlog|triage|later|icebox/, { rank: 4, tone: "quiet", part: 0 }],
  ]

  M.status = function (issue) {
    var word = String(issue.state || "").trim() || T("No status")
    var low = word.toLowerCase()
    // "Unstarted" is a thing to do, not one in progress.
    var found = /^un/.test(low) ? null : STAGES.filter(function (s) { return s[0].test(low) })[0]
    var at = found ? found[1] : { rank: 2, tone: "quiet", part: 0 }
    return { word: T.said(word.charAt(0).toUpperCase() + word.slice(1)), key: low, rank: at.rank, tone: at.tone, part: at.part }
  }

  M.ring = function (status) {
    var arc = (status.part * 12.57).toFixed(2)
    return '<svg class="ring" viewBox="0 0 14 14" fill="none" stroke="currentColor" style="--c:' + kit.color(status.tone) + '" aria-hidden="true">' +
      '<circle cx="7" cy="7" r="6" stroke-width="1.6"/>' +
      (status.part ? '<circle cx="7" cy="7" r="2" stroke-width="4" stroke-dasharray="' + arc + ' 12.57" transform="rotate(-90 7 7)"/>' : "") + "</svg>"
  }

  M.labels = function (issue) {
    var list = []
    try { list = JSON.parse(issue.labels || "[]") } catch (e) { /* none */ }
    return (Array.isArray(list) ? list : []).map(function (l) { return kit.pill(l, { tone: kit.hue(l) }) }).join("")
  }

  M.ref = function (issue) { return issue.number && issue.number !== issue.id ? "#" + issue.number : issue.id }

  /* ---------- reading ---------- */

  function rows(answer) {
    return (answer.rows || []).map(function (r) {
      var o = {}
      answer.columns.forEach(function (c, i) { o[c] = r[i] })
      return o
    })
  }

  function q(sql, params) { return rev0.call("db.query", { sql: sql, params: params || [] }).then(rows) }

  /* Every issue of the list, a part after another. */
  function issues(have) {
    return q("SELECT id, number, title, url, project, state, labels, updated_at, waits, made_at FROM issue ORDER BY updated_at DESC, id LIMIT ?1 OFFSET ?2",
      [PART, have.length]).then(function (part) { return part.length < PART ? have.concat(part) : issues(have.concat(part)) })
  }

  /* The issues that hold the words typed, with or without their accents. */
  function look() {
    var words = $("search").value.trim()
    if (!words) { found = null; return Promise.resolve() }
    return q("SELECT id FROM issue WHERE instr(fold(concat_ws(' ', title, project, id, state, labels)), fold(?1)) > 0", [words]).then(function (ids) {
      if ($("search").value.trim() !== words) return
      found = {}
      ids.forEach(function (r) { found[r.id] = true })
    })
  }

  function failed(e) {
    $("view").innerHTML = kit.empty({ icon: "triangle-alert", title: T("Your issues could not load"), text: M.plain(e),
      action: kit.button({ label: T("Try again"), icon: "refresh-cw", attrs: { "data-load": true } }) })
  }

  M.search = function () { return look().then(M.draw, failed) }

  M.load = function () {
    return Promise.all([
      issues([]),
      q("SELECT id, title, body, source, status, outbox_id, created_at FROM proposal WHERE status != 'dismissed' ORDER BY created_at DESC, id DESC"),
      q("SELECT key, value FROM state"),
      q("SELECT key, words FROM leaving WHERE left_at IS NOT NULL"),
      Prefs.load().then(null, function (e) { trouble = { title: T("Your settings could not be read."), text: M.plain(e) } }),
      look(),
    ]).then(function (out) {
      M.issues = out[0]
      M.offers = out[1]
      meta = {}
      out[2].forEach(function (r) { meta[r.key] = r.value })
      M.unsure = {}
      out[3].forEach(function (r) { M.unsure[r.key] = r.words || "[]" })
      M.draw()
    }, failed)
  }

  /** Reads the service now. */
  function refresh() {
    if (reading) return
    reading = true
    trouble = null
    M.draw()
    var failure = ""
    kit.job("refresh", {}).catch(function (e) { failure = M.plain(e) }).then(function () {
      reading = false
      return M.load()
    }).then(function () {
      if (failure) kit.toast(T("The refresh did not finish.") + " " + failure, { icon: "triangle-alert", ms: 9000 })
    })
  }

  /* What is not in the list as drawn: { said: "50 of 120", rest: "Show the other 70" }. First
     what the page holds and does not draw yet, then what the service has and the page does not. */
  function left() {
    var more = meta.more === "1" && !!lastRead()
    var n = M.issues.filter(function (i) { return !i.made_at || i.waits }).length
    var away = more && !found ? Math.max(0, (Number(meta.total) || 0) - n) : 0
    var of = T("{n} of {total}", { n: kit.number(drawn().length), total: kit.number(list.length + away) })
    var hidden = list.length - drawn().length
    if (hidden) return { said: of, rest: T(away ? "Show {n} more" : "Show the other {n}", { n: kit.number(hidden) }), attrs: { "data-more": true } }
    if (!more) return null
    if (!away) of = T(found ? "Only the {n} that are here were searched." : "The first {n}", { n: kit.number(n) })
    if (Number(meta.most)) return { said: of, why: T("GitHub gives an app {n} at most.", { n: kit.number(meta.most) }), rest: T("See them all on GitHub"), attrs: { "data-look": MINE } }
    return { said: of, rest: T("Read now"), attrs: { "data-refresh": true } }
  }

  /* What waits for the person, as Home counts it: assigned to them and not finished. */
  function waiting() { return M.issues.filter(function (i) { return i.waits }).length }

  /* last_read is the last read that worked; last_read_service says which service it was. */
  function lastRead() {
    var from = meta.last_read_service || meta.last_service
    return !from || from === Prefs.get("service") ? meta.last_read : ""
  }

  /* What stands in the way of reading issues, in the board's or the job's own words. A read
     that failed is said by the board, over the page. */
  function problem() {
    if (trouble) return trouble
    var same = !meta.last_service || meta.last_service === Prefs.get("service")
    if (!meta.last_error || !same || meta.last_failed) return null
    var words = T.said(kit.why(String(meta.last_error).trim(), Prefs.serviceName())).replace(/([^.!?])$/, "$1.")
    if (meta.last_refused === "1") return { title: T("No issues tool is connected to this app."), text: T("The board says: {why}", { why: words }) }
    return { title: T("{service} was not read.", { service: Prefs.serviceName() }), text: words.charAt(0).toUpperCase() + words.slice(1) }
  }

  function again(label) { return kit.button({ label: label || T("Try again"), attrs: { "data-refresh": true } }) }

  /* ---------- drawing ---------- */

  function drawBar() {
    var fresh = M.offers.filter(function (p) { return p.status === "new" }).length
    M.shell.set([
      { id: "assigned", label: T("Assigned to you"), icon: "circle-dot", count: waiting() || null, path: "/" },
      { id: "offered", label: T("Offered to you"), icon: "send", count: fresh || null, path: "/offered" },
    ], tab)
    // Its words name the service, which the settings may change.
    kit.action({ id: "open-service", label: T("Open on {service}", { service: Prefs.serviceName() }), icon: "external-link", item: true,
      when: function (i) { var issue = openIssue(i); return tab === "assigned" && !!(issue && issue.url) },
      run: function (i) { return rev0.call("open", { url: openIssue(i).url }) } })
    var at = lastRead()
    var name = Prefs.serviceName()
    var said = reading ? T("Reading {service}", { service: name })
      : at ? T("{service}, last read: {when}. Press to read now", { service: name, when: M.moment(at) }) : T("Read {service} now", { service: name })
    var b = $("refresh")
    b.disabled = reading
    b.title = said
    b.setAttribute("aria-label", said)
    b.classList.toggle("spin", reading)
    var more = tab === "assigned" && left()
    $("part").innerHTML = more ? kit.button({ label: more.said, kind: "ghost", size: "sm", title: more.rest, attrs: Object.assign({ disabled: reading }, more.attrs) }) : ""
  }

  /* What the search left, by its status, the ones to work on first. */
  function shown() {
    var all = M.issues.filter(function (i) { return !found || found[i.id] }).map(function (i) { return { issue: i, status: M.status(i) } })
    return all.sort(function (a, b) {
      return a.status.rank - b.status.rank || a.status.word.localeCompare(b.status.word) || (a.status.key < b.status.key ? -1 : a.status.key > b.status.key ? 1 : 0)
    })
  }

  function drawn() { return open ? list : list.slice(0, FIRST) }

  function line(issue, status) {
    return '<button type="button" class="k-row iss" data-item data-id="' + kit.esc(issue.id) + '" data-beside="/issues/' + kit.esc(encodeURIComponent(issue.id)) +
      '" aria-current="' + (M.selected === issue.id) + '">' + M.ring(status) +
      '<span class="id" title="' + kit.esc(issue.id) + '">' + kit.esc(M.ref(issue)) + "</span>" +
      '<span class="m">' + kit.esc(issue.title || T("(no title)")) + '</span><span class="row tg">' + (issue.made_at && !issue.waits ? kit.pill(T("Created here")) : "") + M.labels(issue) + "</span>" +
      '<span class="repo">' + kit.esc(issue.project || "") + '</span><span class="phone facts">' + kit.line([M.ref(issue), issue.project]) + "</span>" +
      '<time title="' + kit.esc(issue.updated_at ? T("Updated {when}", { when: M.moment(issue.updated_at) }) : "") + '">' + kit.esc(kit.when(issue.updated_at)) + "</time></button>"
  }

  function nothing() {
    var needle = $("search").value.trim()
    var p = problem()
    var name = Prefs.serviceName()
    if (needle) return { icon: "search", title: T("No issue matches “{search}”", { search: needle }), action: kit.button({ label: T("Clear the search"), attrs: { "data-clear": true } }) }
    if (p) return { icon: "circle-dot", title: p.title, text: p.text, action: again() }
    if (lastRead()) return { icon: "circle-check", title: T("Nothing assigned to you"), text: T("What {service} assigns to you shows here by itself, every half hour.", { service: name }) }
    return { icon: "circle-dot", title: T("Read your issues here"), action: again(T("Read {service}", { service: name })),
      text: T("To read {others} instead, say where your issues live in this app's Settings, in its menu.", { others: Prefs.otherServices() }) }
  }

  function drawIssues() {
    var many = {} // how many each status has, drawn or not
    list.forEach(function (l) { many[l.status.key] = (many[l.status.key] || 0) + 1 })
    var lines = drawn()
    // The longest number of the list: every line keeps room for it.
    var key = Math.max.apply(null, lines.map(function (l) { return String(M.ref(l.issue)).length }))
    $("view").innerHTML = list.length ? '<div class="k-list" style="--key: ' + Math.min(key, 16) + 'ch">' + lines.map(function (l, n) {
      var s = l.status
      var first = !n || lines[n - 1].status.key !== s.key
      return (first ? '<h2 class="k-group">' + kit.esc(s.word) + "<small>" + many[s.key] + "</small></h2>" : "") + line(l.issue, s)
    }).join("") + "</div>" + rest() : kit.empty(nothing()) + rest()
  }

  function rest() {
    var more = left()
    if (!more) return ""
    return '<div class="rest row"><span class="quiet">' + kit.esc([more.said, more.why].filter(Boolean).join(". ")) + "</span>" +
      kit.button({ label: reading ? T("Reading {service}", { service: Prefs.serviceName() }) : more.rest, attrs: Object.assign({ disabled: reading }, more.attrs) }) + "</div>"
  }

  function readAt(service, at) {
    if (kit.daysFrom(kit.date(at)) === 0) return T("{service}, read at {time}.", { service: service, time: kit.time(at) })
    return T("{service}, last read: {when}.", { service: service, when: M.moment(at) })
  }

  M.draw = function () {
    list = shown()
    drawBar()
    var p = tab === "offered" || M.issues.length || M.selected ? problem() : null
    var old = meta.last_failed && lastRead() ? readAt(Prefs.serviceName(), lastRead()) : ""
    $("notice").innerHTML = p ? kit.hint({ icon: "triangle-alert", text: [p.title, p.text].filter(Boolean).join(" "), action: again() })
      : old && kit.hint({ icon: "clock", text: old })
    $("search").parentNode.hidden = tab !== "assigned"
    var page = $("view").parentNode
    var top = page.scrollTop
    if (tab === "offered") M.drawOffers($("view"))
    else drawIssues()
    page.scrollTop = top
    M.drawIssue(tab === "assigned" ? M.selected : null)
  }

  /* ---------- moving about ---------- */

  M.select = function (id) {
    M.selected = id
    M.draw()
    var row = $("view").querySelector('[aria-current="true"]')
    if (row) row.scrollIntoView({ block: "nearest" })
  }

  /** The issue just made, in the list; beside it too where there is room. */
  M.showMade = function (id) {
    tab = "assigned"
    $("search").value = ""
    open = true
    return M.load().then(function () {
      if (!id) return
      if (window.matchMedia("(min-width: 761px)").matches) return M.select(id)
      var row = Array.prototype.filter.call($("view").querySelectorAll(".iss"), function (b) { return b.getAttribute("data-id") === id })[0]
      if (row) row.scrollIntoView({ block: "center" })
    })
  }

  M.open = function (url) {
    return rev0.call("open", { url: url }).catch(function (e) { kit.toast(T("It could not be opened: {why}", { why: M.plain(e) }), { icon: "triangle-alert", ms: 6000 }) })
  }

  function step(by) {
    var ids = Array.prototype.map.call($("view").querySelectorAll(".iss"), function (b) { return b.getAttribute("data-id") })
    var at = ids.indexOf(M.selected)
    if (at === ids.length - 1 && by > 0 && !open) {
      open = true
      M.draw()
      return step(by)
    }
    var next = ids[at < 0 ? 0 : Math.max(0, Math.min(ids.length - 1, at + by))]
    if (next) M.select(next)
  }

  function onKey(e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    if (e.key === "Escape") {
      if (typing) e.target.blur()
      else if (M.selected) M.select(null)
      return
    }
    // J, K, / and Cmd+K are the kit's key map (kit.keys); the arrows move here too.
    var by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (typing || e.metaKey || e.ctrlKey || e.altKey || tab !== "assigned" || !by) return
    e.preventDefault()
    step(by)
  }

  function openIssue(item) {
    var id = (item && item.getAttribute("data-id")) || M.selected
    return M.issues.filter(function (i) { return i.id === id })[0] || null
  }

  function actions() {
    kit.action({ id: "reply", label: T("Comment"), icon: "reply", key: "r", item: true, when: function (i) { return tab === "assigned" && !!openIssue(i) },
      run: function (i) {
        var issue = openIssue(i)
        if (M.selected !== issue.id) M.select(issue.id)
        var area = $("panel").querySelector("textarea")
        if (area) area.focus()
      } })
    kit.action({ id: "read", label: T("Read now"), icon: "refresh-cw", run: function () { refresh() } })
  }

  /* The path shown now, which Create view keeps. */
  function here() {
    if (tab === "offered") return "/offered"
    if (M.selected) return "/issues/" + encodeURIComponent(M.selected)
    var needle = $("search").value.trim()
    return "/" + (needle ? "?q=" + encodeURIComponent(needle) : "")
  }

  function onClick(e) {
    var b = e.target.closest("button")
    if (!b) return
    if (b.classList.contains("iss")) M.select(b.getAttribute("data-id") === M.selected ? null : b.getAttribute("data-id"))
    else if (b.id === "refresh" || b.hasAttribute("data-refresh")) refresh()
    else if (b.hasAttribute("data-more")) {
      open = true
      M.draw()
    }
    else if (b.hasAttribute("data-look")) M.open(b.getAttribute("data-look"))
    else if (b.hasAttribute("data-load")) M.load()
    else if (b.hasAttribute("data-clear")) {
      $("search").value = ""
      M.search()
    }
  }

  /* Everything after /issues/ is the key, which may hold / and #, encoded or not. */
  function route(path) {
    var p = String(path || "")
    if (/(^|\/)offered(\/|$)/.test(p)) {
      tab = "offered"
      return M.draw()
    }
    if (/^\/?(\?|$)/.test(p)) {
      var q = /[?&]q=([^&#]*)/.exec(p)
      tab = "assigned"
      $("search").value = q ? decodeURIComponent(q[1]) : ""
      M.selected = null
      open = false
      return M.search()
    }
    var at = p.indexOf("/issues/")
    var key = at >= 0 ? p.slice(at + 8) : p.indexOf("issues/") === 0 ? p.slice(7) : ""
    if (!key) return
    try { key = decodeURIComponent(key) } catch (e) { /* already plain */ }
    tab = "assigned"
    M.select(key)
  }

  M.start = function () {
    M.shell = kit.shell({ name: T("Issues"), icon: "circle-dot", views: [], current: tab, here: here,
      add: { label: T("New issue"), icon: "plus", run: function () { M.create() } },
      go: function (path) { route(path) },
      keys: { move: function (by) { if (tab !== "assigned") return false; step(by); return true } } })
    actions()
    $("search").before(kit.node(kit.icon("search")))
    $("refresh").innerHTML = kit.icon("refresh-cw")
    $("search").addEventListener("input", M.search)
    $("view").innerHTML = kit.loading(8)
    document.addEventListener("click", onClick)
    document.addEventListener("keydown", onKey)
    rev0.on("data", M.load)
    rev0.on("outbox", M.syncDrafts)
    rev0.on("route", function (e) { route((e && (e.path || e.route)) || e) })
    M.load().then(function () { route(rev0.path) })
    M.syncDrafts()
    rev0.call("db.watch", { tables: ["issue", "proposal", "leaving", "state", "settings"] }).catch(function () {})
  }
})()
