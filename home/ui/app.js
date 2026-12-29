/* Home app: one list of what needs the human across their apps, as the gather job last read it
   from their shares, grouped Today and Later. J and K move, E marks one done, H reminds later,
   T converts it, Enter opens it in its app and Shift+Enter beside this one (detail.js draws
   the focused item at the right). */
(function () {
  "use strict"

  var H = (window.Home = window.Home || {})
  var kit = window.kit

  var view = "needs"
  var search = "" // once the typing rests
  var picked = null // the item the keys are on
  var reading = false
  var remindHour = 9
  var place = 0 // where the item the keys are on stands

  function $(id) { return document.getElementById(id) }
  H.$ = $

  H.errText = function (e) {
    if (!e) return T("Something went wrong.")
    return T.said(kit.why(e) || String(e))
  }

  /* Where an item comes from: its word, its icon, its tone and what it may turn into. */
  H.SOURCES = {
    mail: { label: T("Mail"), icon: "mail", tone: "k2", to: ["ticket", "issue", "deal"] },
    invite: { label: T("Invites"), icon: "calendar-days", tone: "k5", to: ["ticket", "issue"] },
    follow_up: { label: T("Follow ups"), icon: "handshake", tone: "accent", to: ["ticket", "issue"] },
    issue: { label: T("Issues"), icon: "circle-dot", tone: "k1", to: ["ticket"] },
    chat: { label: T("Chats"), icon: "message-square", tone: "k4", to: ["ticket", "issue", "deal"] },
    ticket: { label: T("Tickets"), icon: "circle-check", tone: "k3", to: [] },
  }
  var ORDER = ["mail", "invite", "follow_up", "issue", "chat", "ticket"]
  var APPS = { inbox: T("Inbox"), calendar: T("Calendar"), crm: T("CRM"), issues: T("Issues"), messaging: T("Messaging"),
    ticket: T("Tickets") }

  /** What the list is asked for (store.js). */
  H.ask = function () { return { view: view, search: search } }

  function loadSettings() {
    return rev0.call("settings.get", {}).then(function (s) {
      var v = Number(s && s.values ? s.values.remind_hour : NaN)
      remindHour = isFinite(v) && v >= 0 && v <= 23 ? Math.floor(v) : 9
    }, function () {})
  }

  /* ---------- views ---------- */

  function viewPath(id) { return id === "needs" ? "/" : "/" + id }

  function here() {
    var q = search
    return viewPath(view) + (q ? "?q=" + encodeURIComponent(q) : "")
  }

  function views() {
    var list = [{ id: "needs", label: T("Your turn"), icon: "house", count: H.count("open") || null, path: "/" }]
    ORDER.forEach(function (s) {
      var n = H.count("open", s)
      if (n || view === s) list.push({ id: s, label: H.SOURCES[s].label, icon: H.SOURCES[s].icon, count: n || null, path: viewPath(s) })
    })
    list.push({ id: "later", label: T("Reminded"), icon: "alarm-clock", count: H.count("later") || null, path: "/later" })
    list.push({ id: "done", label: T("Done"), icon: "check", count: null, path: "/done" })
    return list
  }

  function drawBar() {
    H.shell.set(views(), view)
    var at = H.meta.last_read_at
    var said = reading ? T("Reading your apps") : at ? T("Last read: {when}. Press to read now", { when: kit.when(at) }) : T("Read your apps now")
    var b = $("refresh")
    b.disabled = reading
    b.title = said
    b.setAttribute("aria-label", said)
    b.classList.toggle("spin", reading)
    $("read-at").textContent = at ? readAt(at) : ""
  }

  function readAt(at) {
    return kit.daysFrom(kit.date(at)) === 0 ? T("Read at {time}", { time: kit.time(at) }) : T("Last read: {when}", { when: kit.when(at) })
  }

  /* ---------- list ---------- */

  H.current = function () {
    return H.items.filter(function (it) { return it.id === picked })[0] || null
  }

  function age(it) {
    if (H.stateOf(it) === "later") return T("Back {when}", { when: kit.when(it.until) })
    return kit.when(H.sinceOf(it))
  }

  var STAGES = { lead: T("Lead"), qualified: T("Qualified"), proposal: T("Proposal") }

  /* What a line says under its title: a deal's stage and how long it waits, an issue's state. */
  H.snippet = function (it) {
    if (it.source === "follow_up") {
      var d = kit.date(H.sinceOf(it))
      var days = d ? -kit.daysFrom(d) : 0
      return T("{stage}, no reply for {days} days", { stage: STAGES[it.snippet] || it.snippet, days: days })
    }
    if (it.source === "issue") return it.snippet ? T("State: {state}", { state: it.snippet }) : ""
    return it.snippet || ""
  }

  /* Who it is from; an item with nobody behind it is its own name. */
  H.nameOf = function (it) { return (it.source === "chat" ? it.title : it.who || it.title) || T("(no title)") }

  function line(it) {
    var name = H.nameOf(it)
    return kit.row({ name: name, title: name === it.title ? "" : it.title || T("(no title)"), text: H.snippet(it), when: age(it), late: it.source === "follow_up",
      on: it.id === picked, attrs: { "data-id": it.id, "data-beside": it.link || null } })
  }

  function apps(key) {
    return String(H.meta[key] || "").split(",").filter(function (a) { return APPS[a] })
  }

  /* When an app last answered. */
  function readOf(app) {
    try { return JSON.parse(H.meta.read)[app] || null } catch (e) { return null }
  }

  /* The apps that answer from rows of before, for they could not read their own accounts:
     { inbox: { since, kind } }. */
  function troubles() { return told("trouble") }

  /* What the last read says of some apps, by app. */
  function told(key) {
    try { return JSON.parse(H.meta[key]) || {} } catch (e) { return {} }
  }

  /* "14:05", "yesterday", "Monday", then the day: what follows "since". */
  H.sinceWhen = function (at) {
    var d = kit.date(at)
    var from = kit.daysFrom(d)
    if (from === 0) return kit.time(d)
    if (from === -1) return T("yesterday")
    if (from > -7) return d.toLocaleDateString(T.locale, { weekday: "long" })
    return (T.lang === "fr" ? "le " : "") + kit.day(d)
  }

  function troubleSaid(app, it) {
    if (!it.since) return T("{app} has not read anything yet.", { app: APPS[app] })
    var words = { app: APPS[app], when: H.sinceWhen(it.since) }
    return it.kind === "sign_in" ? T("{app} needs a new sign in since {when}. What came since is not here.", words)
      : T("{app} has trouble since {when}. Its lines may be old.", words)
  }

  /* What the list does not hold: it could not be read again itself, an app that did not answer
     (its lines are the ones it gave before), one that could not read its own accounts and one
     that was never connected. */
  function gaps() {
    var again = kit.button({ label: T("Try again"), attrs: { "data-refresh": true } })
    var out = H.trouble ? [kit.hint({ icon: "triangle-alert", text: T("This list could not be read again. It is from {when}.", { when: kit.when(H.meta.last_read_at || new Date()) }),
      action: kit.button({ label: T("Try again"), attrs: { "data-again": true } }) })] : []
    apps("failed").forEach(function (app) {
      var at = readOf(app)
      out.push(kit.hint({ icon: "triangle-alert", action: again, text: at
        ? T("Could not read {app} just now. Its lines are from {when}.", { app: APPS[app], when: kit.when(at) })
        : T("Could not read {app} just now.", { app: APPS[app] }) }))
    })
    var look = function (app, icon, text) {
      if (APPS[app]) out.push(kit.hint({ icon: icon, text: text, action: kit.button({ label: T("Open {app}", { app: APPS[app] }), attrs: { "data-look": app } }) }))
    }
    var wrong = troubles()
    Object.keys(wrong).forEach(function (app) { look(app, "triangle-alert", troubleSaid(app, wrong[app])) })
    var more = told("more")
    Object.keys(more).forEach(function (app) {
      look(app, "layers", T("{app} has more than {n} lines. Home reads {n} of them.", { app: APPS[app], n: kit.number(more[app]) }))
    })
    apps("unset").forEach(function (app) {
      out.push(kit.hint({ icon: "link", text: T("{app} is not connected yet", { app: APPS[app] }),
        action: kit.button({ label: T("Connect"), attrs: { "data-connect": app } }) }))
    })
    return out.join("")
  }

  function missingLine() {
    var missing = apps("missing").map(function (a) { return APPS[a] }).join(", ")
    return missing ? kit.hint({ icon: "layout-grid", text: T("Not on this board: {apps}. Add them from Apps.", { apps: missing }) }) : ""
  }

  function nothing() {
    var q = search
    if (q) return { icon: "search", title: T("Nothing matches “{search}”", { search: q }), action: kit.button({ label: T("Clear the search"), attrs: { "data-clear": true } }) }
    if (view === "later") return { icon: "alarm-clock", title: T("Nothing reminded"), text: T("Press H on an item to bring it back tomorrow.") }
    if (view === "done") return { icon: "check", title: T("Nothing done yet"), text: T("Press E on an item when you dealt with it.") }
    if (!H.meta.last_read_at) return { icon: "house", title: T("What waits on you shows here"), text: T("Unread mail, invites, follow ups, issues, chats and tickets waiting on you, in one list."), action: kit.button({ label: T("Read your apps now"), icon: "refresh-cw", attrs: { "data-refresh": true } }) }
    if (H.trouble || apps("failed").length || apps("unset").length || Object.keys(troubles()).length) return { icon: "house", title: T("Not everything could be read"), text: T("Nothing waits on you in the rest.") }
    return { icon: "check", title: T("All caught up"), text: T("New things that wait on you show here by themselves.") }
  }

  function drawList() {
    if (!H.loaded) {
      $("view").innerHTML = kit.empty({ icon: "triangle-alert", title: T("Home could not load"), text: H.errText(H.trouble),
        action: kit.button({ label: T("Try again"), icon: "refresh-cw", attrs: { "data-again": true } }) })
      return
    }
    var list = H.items
    var ids = list.map(function (it) { return it.id })
    if (ids.indexOf(picked) < 0) picked = ids.length ? ids[Math.min(place, ids.length - 1)] : null
    place = Math.max(0, ids.indexOf(picked))
    if (!list.length) {
      $("view").innerHTML = kit.empty(nothing()) + gaps() + missingLine()
      return
    }
    var lane = function (it) {
      if (view === "later") return T("Reminded")
      if (view === "done") return T("Done")
      return it.lane === "today" ? T("Today") : T("Later")
    }
    var last = null
    $("view").innerHTML = gaps() + '<div class="k-list">' + list.map(function (it) {
      var g = lane(it)
      var head = g === last ? "" : '<h2 class="k-group">' + kit.esc(g) + "</h2>"
      last = g
      return head + line(it)
    }).join("") + "</div>" + H.more() + missingLine()
    H.watchEnd($("view").querySelector("[data-more]"))
  }

  /* The board keeps the place, for a refresh and for Ask rev0. */
  var said = ""
  function sayPlace() {
    var at = here()
    if (at === said || !rev0.at) return
    said = at
    rev0.at(at, view === "needs" ? T("Your turn") : view === "later" ? T("Reminded") : view === "done" ? T("Done") : H.SOURCES[view].label)
  }

  H.draw = function () {
    drawBar()
    drawList()
    H.drawDetail(H.current())
    sayPlace()
  }

  /* ---------- triage ---------- */

  function decide(it, state, until) {
    var kept = H.keep(it, state, until)
    // The line that left gives its place to the next one.
    if (it.id === picked) picked = null
    H.draw()
    focusPicked()
    return kept.catch(function (e) {
      picked = it.id
      H.draw()
      kit.toast(T("That was not kept: {why}", { why: H.errText(e) }), { icon: "triangle-alert" })
    })
  }

  /* Tomorrow at the hour this app's Settings name. */
  function tomorrow() {
    var d = new Date()
    d.setDate(d.getDate() + 1)
    d.setHours(remindHour, 0, 0, 0)
    return d.toISOString()
  }

  H.done = function (it) {
    if (!it) return
    kit.toast(T("Done: {title}", { title: it.title }), { state: "done", action: { label: T("Undo"), run: function () { H.restore(it) } } })
    return decide(it, "done")
  }

  H.later = function (it) {
    if (!it) return
    var until = tomorrow()
    kit.toast(T("Back {when}", { when: kit.day(until) + ", " + kit.time(until) }), { icon: "alarm-clock", action: { label: T("Undo"), run: function () { H.restore(it) } } })
    return decide(it, "later", until)
  }

  H.restore = function (it) { if (it) return decide(it, null) }

  H.open = function (it, aside) {
    if (!it || !it.link) return
    if (aside) return kit.beside(it.link)
    return rev0.call("open", { url: it.link }).catch(function (e) { kit.toast(H.errText(e), { icon: "triangle-alert" }) })
  }

  /* ---------- moving about ---------- */

  function focusPicked() {
    var row = $("view").querySelector('[aria-current="true"]')
    if (row) kit.focus(row)
  }

  H.pick = function (id) {
    picked = id
    place = H.items.map(function (it) { return it.id }).indexOf(id)
    $("view").querySelectorAll("[data-item]").forEach(function (r) {
      if (r.getAttribute("data-id") === id) r.setAttribute("aria-current", "true")
      else r.removeAttribute("aria-current")
    })
    H.drawDetail(H.current())
  }

  function step(by) {
    var list = H.items
    var at = list.map(function (it) { return it.id }).indexOf(picked)
    if (at + by >= list.length && H.all > list.length) return H.further().then(function () { if (H.items.length > list.length) step(by) })
    var next = list[Math.max(0, Math.min(list.length - 1, at + by))]
    if (!next) return
    H.pick(next.id)
    focusPicked()
  }

  /* The item the keys or Cmd+K act on: the row the keys are on, else the one picked. */
  function itemOf(row) {
    var id = (row && row.getAttribute("data-id")) || picked
    return H.items.filter(function (it) { return it.id === id })[0] || null
  }

  function actions() {
    var open = function (i) { var it = itemOf(i); return !!it && H.stateOf(it) === "open" }
    kit.action({ id: "done", label: T("Done"), icon: "check", key: "e", item: true, when: open, run: function (i) { return H.done(itemOf(i)) } })
    kit.action({ id: "later", label: T("Remind me tomorrow"), icon: "alarm-clock", key: "h", item: true, when: open, run: function (i) { return H.later(itemOf(i)) } })
    kit.action({ id: "convert", label: T("Convert to"), icon: "arrow-up-right", key: "v", item: true,
      when: function (i) { var it = itemOf(i); return !!it && H.canConvert(it) }, run: function (i) { H.convert(itemOf(i)) } })
    kit.action({ id: "open", label: T("Open in its app"), icon: "external-link", item: true,
      when: function (i) { var it = itemOf(i); return !!(it && it.link) }, run: function (i) { return H.open(itemOf(i)) } })
    kit.action({ id: "restore", label: T("Back to the list"), icon: "arrow-left", item: true,
      when: function (i) { var it = itemOf(i); return !!it && H.stateOf(it) !== "open" }, run: function (i) { return H.restore(itemOf(i)) } })
    kit.action({ id: "read", label: T("Read your apps now"), icon: "refresh-cw", run: function () { refresh() } })
  }

  function onClick(e) {
    var at = function (name) { return e.target.closest("[" + name + "]") }
    if (at("data-id") && !e.shiftKey) {
      H.pick(at("data-id").getAttribute("data-id"))
      H.sheet(true)
    }
    else if (at("data-refresh")) refresh()
    else if (at("data-again")) H.load()
    else if (at("data-more")) H.further()
    else if (at("data-connect")) H.open({ link: "/?app=" + at("data-connect").getAttribute("data-connect") })
    else if (at("data-look")) H.open({ link: "/?app=" + at("data-look").getAttribute("data-look") })
    else if (at("data-clear")) {
      $("search").value = ""
      show(view, "")
    }
  }

  /** Another view or another search: the list of before stands until its lines are there. */
  function show(to, words) {
    view = to
    search = words
    picked = null
    place = 0
    return H.load()
  }

  /* Each letter is one question: the last one, once the typing rests. */
  function onSearch() {
    clearTimeout(onSearch.timer)
    onSearch.timer = setTimeout(function () {
      var typed = $("search").value.trim()
      if (typed !== search) show(view, typed)
    }, 150)
  }

  function refresh() {
    if (reading) return
    reading = true
    drawBar()
    kit.job("refresh").catch(function (e) {
      kit.toast(T("Could not read your apps: {why}", { why: H.errText(e) }), { icon: "triangle-alert" })
    }).then(function () {
      reading = false
      return H.load()
    })
  }

  /* /, /later, /done and one view a source are the views, ?q= their search. */
  function route(data) {
    var path = String((typeof data === "string" ? data : data && data.path) || "")
    var m = /^\/(later|done|mail|invite|follow_up|issue|chat|ticket)?\/?(\?|$)/.exec(path)
    if (!m) return
    var q = /[?&]q=([^&#]*)/.exec(path)
    var words = q ? decodeURIComponent(q[1]).trim() : ""
    $("search").value = words
    return show(m[1] || "needs", words)
  }

  H.start = function () {
    H.shell = kit.shell({ name: T("Home"), icon: "house", views: [], current: view, go: route, here: here,
      keys: { move: function (by) { step(by); return true }, open: function (row) { H.open(itemOf(row)); return true } } })
    actions()
    $("search").before(kit.node(kit.icon("search")))
    $("view").innerHTML = kit.waiting(8)
    $("search").addEventListener("input", onSearch)
    $("refresh").innerHTML = kit.icon("refresh-cw")
    $("refresh").onclick = refresh
    $("view").addEventListener("click", onClick)
    $("view").addEventListener("dblclick", function (e) { var r = e.target.closest("[data-id]"); if (r) H.open(itemOf(r)) })
    rev0.on("route", route)
    rev0.on("data", function () { loadSettings().then(H.load) })
    rev0.call("db.watch", { tables: ["item", "triage", "state", "settings"] }).catch(function () {})
    loadSettings().then(function () { return route(rev0.path || "/") || H.load() }).then(function () {
      // A first look reads the apps at once; after that the job keeps it fresh every 10 minutes.
      if (!H.meta.last_read_at) refresh()
    })
  }
})()
