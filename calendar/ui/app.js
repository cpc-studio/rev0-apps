/* Calendar app: state, loading, routes and clicks. Uses window.Cal, window.kit and rev0. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var kit = window.kit
  var $ = function (id) { return document.getElementById(id) }
  var narrow = window.matchMedia("(max-width: 640px)")
  var COLUMNS = "SELECT id, title, start_at, end_at, all_day, location, description, attendees, organizer, url, account, answer, free, uid, starts FROM meeting "

  var state = {
    view: "week",
    day: Cal.startOfDay(new Date()),
    weekStart: null,
    days: [],
    events: [],
    next: null,
    clashes: {},
    selected: null,
    lastOk: "",
    refused: "",
    failed: "",
    problem: "", // what this page could not do, in words
    problemOf: "", // the last whole read by then: the next one ends it, or null: any load does
    fresh: [], // events made here that no read has brought yet
  }
  var loads = 0
  var loaded = false
  var reading = false
  var placed = false // the hours are scrolled to where the day starts

  function rowsOf(res) {
    var cols = (res && res.columns) || []
    return ((res && res.rows) || []).map(function (r) {
      var o = {}
      cols.forEach(function (c, i) { o[c] = r[i] })
      return o
    })
  }

  function eventsOf(res) { return rowsOf(res).map(Cal.toEvent).filter(Boolean) }

  /* ---------- drawing ---------- */

  function drawBar() {
    var last = Cal.addDays(state.weekStart, 6)
    var one = state.view === "day" && !narrow.matches
    $("title").textContent = one ? Cal.fmtDay(state.day, true) : Cal.fmtMonth(state.weekStart, last)
    Cal.shell.set(null, state.view)
    state.reading = reading
    $("steps").querySelector("[data-today]").hidden = state.days.some(function (d) { return Cal.sameDay(d, new Date()) })
    var b = $("refresh")
    state.readSaid = reading ? T("Reading your calendar") : state.lastOk ? T("Last read: {when}. Press to read now", { when: lastRead() }) : T("Read your calendar now")
    b.disabled = reading
    b.title = state.readSaid
    b.setAttribute("aria-label", state.readSaid)
    b.classList.toggle("spin", reading)
  }

  function lastRead() { return kit.day(state.lastOk) + ", " + kit.time(state.lastOk) }

  function readAt() {
    if (Cal.sameDay(kit.date(state.lastOk), new Date())) return T("Read at {time}.", { time: kit.time(state.lastOk) })
    return T("Last read: {when}.", { when: lastRead() })
  }

  /** The accounts the last read left out, by name: the others are shown. */
  function leftOut() {
    var list = Cal.days.failed()
    if (!list.length) return null
    var out = Cal.prefs.accounts().filter(function (a) { return a.signed_out }).map(function (a) { return a.account || a.id })
    var gone = list.filter(function (f) { return out.indexOf(f.account) !== -1 })
    var names = function (l) { return l.map(function (f) { return f.account }).join(", ") }
    if (gone.length === list.length) return { title: T("{account} needs a new sign in.", { account: names(gone) }), action: kit.button({ label: T("Sign in again"), attrs: { "data-settings": true } }) }
    return { title: T("{account} could not be read: {why}", { account: names(list), why: Cal.say(list[0].why) }) }
  }

  /** Opens the app's own settings, where an account is signed in again. */
  function openSettings() {
    rev0.call("open", { url: "rev0:settings" }).then(function (r) { return r && r.opened }, function () { return false }).then(function (opened) {
      if (!opened) kit.toast(T("Open this app's menu, then Settings"), { icon: "settings", ms: 6000 })
    })
  }

  function sentence(text) { return T("The board says: {why}", { why: T.said(kit.why(String(text).trim())).replace(/([^.!?])$/, "$1.") }) }

  function drawNotice() {
    var again = kit.button({ label: T("Read now"), attrs: { "data-refresh": true } })
    var said = null
    if (state.problem) said = { title: state.problem, action: again }
    else if (state.refused) said = { title: T("Your calendar is not connected to this app."), text: sentence(state.refused), action: again }
    else if (Cal.prefs.error()) said = { title: Cal.prefs.error() }
    else if (state.lastOk && (said = leftOut())) said.action = said.action || again
    // Why it failed and what mends it stand over the page: the board says that.
    else if (state.lastOk && state.failed) said = { title: readAt(), icon: "clock" }
    else if (!state.lastOk) said = { title: T("Read your calendar here."), text: T("Your events show on these hours, and the guests your CRM knows are marked."), icon: "calendar-days", action: again }
    Cal.put($("notice"), [["said", said && loaded ? kit.hint({ icon: said.icon || "triangle-alert", text: [said.title, said.text].filter(Boolean).join(" "), action: said.action }) : ""]])
  }

  function drawGrid() {
    var old = $("grid").querySelector(".hours")
    var top = old && placed ? old.scrollTop : null
    Cal.put($("grid"), [["days", Cal.renderGrid(state)]])
    var box = $("grid").querySelector(".hours")
    if (top === null) {
      var starts = Array.prototype.map.call(box.querySelectorAll(".ev"), function (e) { return parseFloat(e.style.top) })
      top = Math.min.apply(null, starts.concat(8 * Cal.HOUR)) - 12
      placed = loaded
    }
    box.scrollTop = Math.max(0, top)
  }

  /** The days the hours show, for a mouse over them (zones.js). */
  Cal.shownDays = function () { return state.days }

  Cal.draw = function () {
    state.loaded = loaded
    state.weekStart = Cal.weekStart(state.day, Cal.prefs.sundayFirst())
    state.days = state.view === "day" || narrow.matches ? [state.day] : [0, 1, 2, 3, 4, 5, 6].map(function (i) { return Cal.addDays(state.weekStart, i) })
    drawBar()
    drawNotice()
    Cal.put($("strip"), [["week", Cal.renderStrip(state)]])
    Cal.put($("near"), Cal.nearParts(state))
    drawGrid()
    var open = state.events.filter(function (e) { return e.id === state.selected })[0]
    if (open) Cal.showDetails(open)
    else Cal.closePanel()
    sayPlace()
  }

  /* The board keeps the place, for a refresh and for Ask rev0. */
  var said = ""
  function sayPlace() {
    var at = here()
    if (!loaded || at === said || !rev0.at) return
    said = at
    rev0.at(at, state.view === "day" ? Cal.fmtDay(state.day, true) : T("Week of {day}", { day: Cal.fmtDay(state.weekStart, false) }))
  }

  /* ---------- reading ---------- */

  /** The days on the screen, as a reading takes them: the whole week around the day. */
  function week() {
    var first = Cal.weekStart(state.day, Cal.prefs.sundayFirst())
    return { from: first, to: Cal.addDays(first, 7) }
  }

  function load() {
    var mine = ++loads
    return Cal.prefs.load().then(function () {
      // Clashes are counted on the whole week around the day, so both views agree.
      var w = week()
      return Promise.all([
        rev0.call("db.query", { sql: COLUMNS + "WHERE starts < ?2 AND (ends > ?1 OR starts >= ?1) ORDER BY starts", params: [+Cal.addDays(w.from, -1), +Cal.addDays(w.to, 1)] }),
        rev0.call("db.query", { sql: "SELECT key, value FROM state" }),
        rev0.call("db.query", { sql: COLUMNS + "WHERE all_day = 0 AND free = 0 AND answer <> 'declined' AND ends > ?1 ORDER BY starts LIMIT 1", params: [Date.now()] }),
        rev0.call("db.query", { sql: "SELECT account, starts, ends, began FROM days_read ORDER BY starts" }),
      ])
    }).then(function (out) {
      if (mine !== loads) return
      var kv = {}
      rowsOf(out[1]).forEach(function (r) { kv[r.key] = r.value })
      state.lastOk = kv.last_ok || ""
      if (state.lastOk !== state.problemOf) state.problem = ""
      state.refused = kv.last_notice || ""
      state.failed = kv.last_error || ""
      Cal.days.set(rowsOf(out[3]), kv)
      state.events = eventsOf(out[0])
      addFresh()
      state.clashes = Cal.markClashes(state.events)
      state.next = eventsOf(out[2])[0] || null
      loaded = true
      Cal.draw()
      // The days on the screen that no read covers are read by themselves, once connected.
      if (state.lastOk && !state.refused && !reading) lookAt(Cal.days.watch(week().from, week().to))
    }, function (err) {
      if (mine !== loads) return
      loaded = true
      state.problem = T("Your calendar could not load: {why}", { why: Cal.say(err) })
      state.problemOf = null
      Cal.draw()
    })
  }

  /** An event made here is on its day at once, until a read brings the calendar's own. */
  function addFresh() {
    state.fresh = state.fresh.filter(function (e) {
      return Date.now() < e.until && !state.events.some(function (it) { return it.title === e.title && +it.start === +e.start })
    })
    state.events = state.events.concat(state.fresh)
  }

  function trouble(words) {
    state.problem = words
    state.problemOf = state.lastOk
  }

  /** Follows a reading of some days: drawn while it runs, and what came of it after. */
  function lookAt(run) {
    if (!run) return
    state.problem = ""
    Cal.draw()
    return run.then(function (told) {
      var left = (told && told.failed) || []
      if (left.length) trouble(T("{account} could not be read: {why}", { account: left.join(", "), why: Cal.say(told.why) }))
    }, function (err) {
      trouble(T("These days could not be read: {why}", { why: Cal.say(err) }))
    }).then(load)
  }

  /** The event just made: its day, with it there, and the calendar read around it. */
  Cal.showMade = function (row) {
    var e = Cal.toEvent(row)
    e.until = Date.now() + 10 * 60000
    state.fresh.push(e)
    return go(e.start).then(function () { lookAt(Cal.days.look(week().from, week().to)) })
  }

  /** Whether the events shown are of a Google calendar, for a link into it. */
  Cal.linksToGoogle = function () {
    return state.events.concat(state.next || []).some(function (e) { return /calendar\.google|google\.com\/calendar/.test(e.url) })
  }

  /* A draft of an event was sent, or dropped: the week is read, so it is there at once. */
  var drafts = null
  function onDrafts(news) {
    var now = Number(news && news.waiting) || 0
    if ((drafts === null || now < drafts) && state.lastOk && !state.refused) lookAt(Cal.days.look(week().from, week().to))
    drafts = now
  }

  function refresh() {
    if (reading) return
    reading = true
    state.problem = ""
    Cal.draw()
    var refusal = ""
    kit.job("refresh", { from: +week().from, to: +week().to }).catch(function (err) { refusal = Cal.say(err) }).then(function () {
      reading = false
      return load()
    }).then(function () {
      if (refusal) kit.toast(T("Your calendar could not be read: {why}", { why: refusal }), { icon: "triangle-alert", ms: 9000 })
    })
  }

  /* ---------- moving about ---------- */

  function go(day, view) {
    state.day = Cal.startOfDay(day)
    if (view) state.view = view
    if (state.view === "day" || narrow.matches) placed = false
    state.selected = null
    state.problem = ""
    return load()
  }

  function step(by) { go(Cal.addDays(state.day, state.view === "day" && !narrow.matches ? by : by * 7)) }

  /** Shows an event's details; one of another week brings its week. Null closes them. */
  Cal.select = function (id) {
    state.selected = id
    if (!id || state.events.some(function (e) { return e.id === id })) return Promise.resolve(Cal.draw())
    // A meeting of two accounts goes by one id: the other copy's finds it too.
    return rev0.call("db.query", {
      sql: COLUMNS + "WHERE id = ?1 OR (uid <> '' AND EXISTS (SELECT 1 FROM event WHERE event.id = ?1 AND event.uid = meeting.uid AND event.starts = meeting.starts))",
      params: [id],
    }).then(function (res) {
      var e = eventsOf(res)[0]
      if (!e) return kit.toast(T("That event is not in this app: it may be outside the days it reads"), { icon: "triangle-alert", ms: 6000 })
      state.selected = e.id
      state.day = Cal.startOfDay(e.start)
      placed = false
      return load()
    }, function (err) { kit.toast(T("The event could not be read: {why}", { why: Cal.say(err) }), { icon: "triangle-alert", ms: 6000 }) })
  }

  /** Deep links: /week, /day, each with a day after it (/day/<YYYY-MM-DD>), and /events/<id>. */
  function route(path) {
    var view = /^\/(week|day)(?:\/(\d{4}-\d{2}-\d{2}))?\/?$/.exec(String(path || ""))
    if (view) return go((view[2] && Cal.parseDay(view[2])) || state.day, view[1])
    var event = /^\/events\/(.+?)\/?$/.exec(String(path || ""))
    if (!event) return load()
    return load().then(function () {
      var id = event[1]
      try { id = decodeURIComponent(id) } catch (e) { /* kept as it came */ }
      return Cal.select(id).then(function () {
        var found = Cal.panelEvent()
        if (found && narrow.matches && !Cal.sameDay(found.start, state.day)) {
          state.day = Cal.startOfDay(found.start)
          Cal.draw()
        }
      })
    })
  }

  /* ---------- start ---------- */

  $("refresh").innerHTML = kit.icon("refresh-cw")
  $("steps").innerHTML = kit.button({ icon: "chevron-left", kind: "ghost", title: T("Before"), attrs: { "data-step": -1 } }) +
    kit.button({ icon: "chevron-right", kind: "ghost", title: T("After"), attrs: { "data-step": 1 } }) +
    kit.button({ label: T("Today"), kind: "ghost", attrs: { "data-today": true } })
  /* The shared layout: Week and Day are the views, New event its main button, and the
     month beside them sits under the views. */
  function here() {
    if (state.selected) return "/events/" + encodeURIComponent(state.selected)
    var now = state.view === "week" && Cal.sameDay(week().from, Cal.weekStart(new Date(), Cal.prefs.sundayFirst()))
    return "/" + state.view + (now ? "" : "/" + Cal.dayKey(state.day))
  }
  Cal.shell = kit.shell({
    name: T("Calendar"), icon: "calendar-days", current: state.view, here: here,
    views: [{ id: "week", label: T("Week"), icon: "layout-grid", path: "/week" }, { id: "day", label: T("Day"), icon: "list", path: "/day" }],
    add: { label: T("New event"), icon: "plus", run: function () { Cal.showInvite(state.day) } },
    go: function (path) { route(path) },
  })
  Cal.shell.column.appendChild($("near"))
  kit.action({ id: "today", label: T("Today"), icon: "calendar-days", key: "n", run: function () { go(new Date()) } })

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("button")
    if (!b) return
    var at = function (name) { return b.getAttribute(name) }
    if (b.hasAttribute("data-step")) step(Number(at("data-step")))
    else if (b.hasAttribute("data-today")) go(new Date())
    else if (b.hasAttribute("data-refresh") || b.id === "refresh") refresh()
    else if (b.hasAttribute("data-settings")) openSettings()
    else if (b.hasAttribute("data-look")) lookAt(Cal.days.look(week().from, week().to))
    else if (b.hasAttribute("data-day")) go(Cal.parseDay(at("data-day")), "day")
    else if (b.hasAttribute("data-go")) go(Cal.parseDay(at("data-go")))
    else if (b.hasAttribute("data-event")) Cal.select(at("data-event") === state.selected ? null : at("data-event"))
  })
  var KEYS = {
    Escape: function () { if (state.selected) Cal.select(null) },
    w: function () { go(state.day, "week") },
    d: function () { go(state.day, "day") },
    ArrowLeft: function () { step(-1) },
    ArrowRight: function () { step(1) },
  }
  document.addEventListener("keydown", function (ev) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)
    if (typing || ev.metaKey || ev.ctrlKey || ev.altKey || !KEYS[ev.key] || document.querySelector(".veil")) return
    ev.preventDefault()
    KEYS[ev.key]()
  })
  narrow.addEventListener("change", function () { placed = false; Cal.draw() })
  rev0.on("route", function (data) { route(data && data.path) })
  rev0.on("data", load)
  rev0.on("outbox", onDrafts)
  rev0.call("db.watch", { tables: ["event", "days_read", "state", "settings"] }).catch(function () {})

  // The now line and Today stay right; nothing is read again.
  setInterval(function () { if (!document.hidden && loaded) Cal.draw() }, 60000)

  Cal.draw()
  route(rev0.path).then(Cal.people.load).then(Cal.draw)
})()
