/* Messaging app: the chats the sync job keeps, those waiting for your reply first. A chat
   opens beside the list (chat.js), with its CRM contact, their mail and their meetings
   beside it (side.js). The views are the kit shell's column; J and K move, Enter opens. */
(function () {
  "use strict"

  var kit = window.kit
  var M = (window.Messaging = {
    chats: [],
    messages: {},
    links: {},
    leads: [],
    events: [],
    settings: { values: {} },
    meta: {},
    openJid: null,
  })
  var view = "needs"
  var picked = null // the row the keys are on
  var reading = false
  var trouble = null // a Read that did not start: { title, text }
  var stuck = null // the same when the chats kept here could not be read
  var ready = false // the path the page was opened at is shown
  var unsent = {} // by chat: the state of a message of yours that did not clearly leave
  var LISTED = 150 // the rows drawn at a time: more come as one scrolls
  var listed = LISTED
  var names = {} // how many chats have a name
  var contacts = {} // by chat: its CRM contact, null when it has none

  function $(id) { return document.getElementById(id) }
  M.$ = $

  M.rows = function (answer) {
    var cols = (answer && answer.columns) || []
    return ((answer && answer.rows) || []).map(function (r) {
      var o = {}
      cols.forEach(function (c, i) { o[c] = r[i] })
      return o
    })
  }

  /* `who` answers when it is not WhatsApp. */
  M.errText = function (e, who) { return T.said(kit.why(e, who || "WhatsApp")) || T("Something went wrong.") }

  M.complain = function (text) { kit.toast(text, { icon: "triangle-alert", ms: 6000 }) }

  M.name = function (c) { return (c && (c.name || c.phone)) || T("Unknown contact") }

  /* A text to compare: small letters, no accents. */
  M.fold = function (text) {
    return String(text == null ? "" : text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()
  }

  /* What tells a chat from another of the same name: its number. Nothing when its name is its
     own. A newer WhatsApp id holds no number. */
  M.apart = function (c) {
    if (!c || c.is_group || !(names[M.fold(M.name(c))] > 1)) return ""
    return c.phone || T("Number not known")
  }

  var KINDS = { audio: T("Voice message"), image: T("Picture"), video: T("Video"), document: T("File"), sticker: T("Sticker") }

  /* The words of a message; one with no words is named: "Voice message, 0:12". */
  M.words = function (body, kind, seconds) {
    var text = String(body || "").trim()
    if (!kind || (text && text !== "[" + kind + "]")) return text
    var long = seconds > 0 ? ", " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : ""
    return (KINDS[kind] || T("Something other than text")) + long
  }

  M.current = function () {
    return M.chats.filter(function (c) { return c.jid === M.openJid })[0] || null
  }

  /* The chat as a record of the app's Chats share: what mentions it, and a ticket, an issue
     or a deal made from it links back. */
  M.recordOf = function (c) { return "record:messaging/chats/" + encodeURIComponent(c.jid) }

  /* ---------- loading ---------- */

  var CHATS = "SELECT jid, name, phone, is_group, last_message_at, substr(last_message_preview, 1, 200) AS last_message_preview, " +
    "last_kind, last_seconds, last_is_from_me, summary, filed_at, read_from, read_to, jid IN (SELECT jid FROM waiting) AS waits " +
    "FROM chat ORDER BY COALESCE(last_message_at, '') DESC, jid LIMIT 1000 OFFSET ?1"

  M.query = function (sql, params) { return rev0.call("db.query", { sql: sql, params: params || [] }).then(M.rows) }

  function show(chats) {
    var seen = {}
    names = {}
    contacts = {}
    M.chats = chats.filter(function (c) { return !seen[c.jid] && (seen[c.jid] = true) })
    M.chats.forEach(function (c) { var n = M.fold(M.name(c)); names[n] = (names[n] || 0) + 1 })
  }

  /* All of them, a thousand at a time: the first ones are on the screen while the others come. */
  function allChats(got) {
    return M.query(CHATS, [got.length]).then(function (page) {
      got = got.concat(page)
      if (page.length < 1000) return show(got)
      if (M.chats.length < got.length) { show(got); drawBar(); drawList() }
      return allChats(got)
    })
  }

  function readAll() {
    return Promise.all([
      allChats([]),
      M.query("SELECT chat_jid, crm_key, crm_name, crm_email FROM chat_crm_link LIMIT 5000"),
      M.query("SELECT key, value FROM sync_meta"),
      M.query("SELECT chat_jid, state FROM message WHERE state IN ('failed', 'unsure', 'waiting') ORDER BY created_at LIMIT 1000"),
    ]).then(function (out) {
      M.links = {}
      out[1].forEach(function (l) { M.links[l.chat_jid] = l })
      M.meta = {}
      out[2].forEach(function (r) { M.meta[r.key] = r.value })
      unsent = {}
      out[3].forEach(function (m) { unsent[m.chat_jid] = m.state })
      return M.openJid ? M.loadMessages(M.openJid) : null
    }).then(function () {
      stuck = null
      M.draw()
      M.follow()
    }, function (e) {
      stuck = { title: T("Your chats could not load"), text: M.errText(e), again: true }
      M.draw()
    })
  }

  /* One load at a time, and one more when something changed meanwhile: two at once could end
     in the wrong order. */
  var loading = null, changed = false
  M.load = function () {
    if (loading) { changed = true; return loading }
    function round() {
      changed = false
      return readAll().then(function () { return changed ? round() : null })
    }
    loading = round()
    return loading.then(function () { loading = null })
  }

  /* The CRM's contacts and the calendar's events; with no CRM or Calendar the panel keeps
     what the chat says. */
  M.loadShares = function () {
    function find(share, page, got) {
      return rev0.call("shares.find", { share: share, query: "", limit: 100, page: page }).then(function (r) {
        var more = (r && r.records) || []
        got = got.concat(more)
        return more.length === 100 && page < 49 ? find(share, page + 1, got) : got
      }, function () { return got })
    }
    return Promise.all([find("crm.leads", 0, []), find("calendar.events", 0, [])]).then(function (out) {
      M.leads = out[0]
      M.events = out[1]
      contacts = {}
      byKey = {}
      M.leads.forEach(function (r) {
        var a = M.addressesOf(r)
        byKey["key:" + r.key] = r
        a.phones.forEach(function (p) { p = kit.people.phoneKey(p); if (p && !byKey[p]) byKey[p] = r })
        a.emails.forEach(function (m) { m = kit.people.email(m); if (m && !byKey[m]) byKey[m] = r })
      })
      M.draw()
    })
  }

  /* ---------- the CRM contact of a chat ---------- */

  var byKey = {} // the CRM's records by their key, each number and each email

  /* A CRM record's emails and numbers, all of them (the share's emails and phones), as
     kit.people matches them. */
  M.addressesOf = function (r) {
    var f = (r && r.fields) || {}
    var people = kit.people
    return {
      emails: people.list(f.emails).concat(f.email ? [f.email] : []),
      phones: people.list(f.phones).concat(f.phone ? [f.phone] : []),
    }
  }

  function byMail(c) {
    var list = M.messages[c.jid] || []
    for (var i = list.length - 1; i >= 0; i--) {
      var m = String(list[i].body || "").match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)
      if (m && byKey[kit.people.email(m[0])]) return byKey[kit.people.email(m[0])]
    }
    return null
  }

  /* The contact you linked, else the one with this number (kit.people, the CRM's own
     matching: a number whose country is unknown is no match), else an address the chat
     wrote. The same name is no match. */
  M.contactOf = function (c) {
    if (!c) return null
    if (contacts[c.jid] === undefined) {
      var linked = M.links[c.jid]
      contacts[c.jid] = (linked && byKey["key:" + linked.crm_key]) || (!c.is_group && byKey[kit.people.phoneKey(c.phone, true)]) || null
    }
    return contacts[c.jid] || (c.is_group ? null : byMail(c))
  }

  /* ---------- views ---------- */

  function groupsOn() { return M.settings.values.include_groups !== false }

  /* The views of the shell's column: [id, word, icon, which chats]. */
  var VIEWS = [
    ["needs", T("Needs a reply"), "reply", function (c) { return !!c.waits }],
    ["crm", T("From the CRM"), "contact", function (c) { return !!M.contactOf(c) }],
    ["all", T("All chats"), "message-square", function () { return true }],
    ["groups", T("Groups"), "users", function (c) { return !!c.is_group }],
  ]

  function viewPath(id) { return id === "needs" ? "/" : "/" + id }
  function viewOf(id) { return VIEWS.filter(function (v) { return v[0] === id })[0] }

  function inView(c, id) {
    if (c.is_group && !groupsOn()) return false
    return viewOf(id)[3](c)
  }

  M.shown = function () {
    var q = M.fold($("search").value)
    var digits = /^\+?[\d\s().-]{3,}$/.test(q) ? q.replace(/\D/g, "").replace(/^0+/, "") : ""
    return M.chats.filter(function (c) {
      if (!inView(c, view)) return false
      return !q || M.fold(M.name(c)).indexOf(q) >= 0 || M.fold(c.last_message_preview).indexOf(q) >= 0 ||
        (digits && c.phone.replace(/\D/g, "").indexOf(digits) >= 0)
    })
  }

  /* The path shown now, which Create view keeps: the view, the search and the open chat. */
  function here() {
    if (M.openJid) return "/chats/" + encodeURIComponent(M.openJid)
    var q = $("search").value.trim()
    return viewPath(view) + (q ? "?q=" + encodeURIComponent(q) : "")
  }

  /* ---------- bar and notice ---------- */

  function drawBar() {
    var views = VIEWS.filter(function (v) { return (v[0] !== "crm" || M.leads.length) && (v[0] !== "groups" || groupsOn()) })
    M.shell.set(views.map(function (v) {
      var n = M.chats.filter(function (c) { return inView(c, v[0]) }).length
      return { id: v[0], label: v[1], icon: v[2], count: n || null, path: viewPath(v[0]) }
    }), view)
    $("title").textContent = viewOf(view)[1]
    var at = M.meta.last_sync_at
    var said = reading ? T("Reading your chats") : at ? T("Last read {when}. Press to read now", { when: kit.when(at) }) : T("Read your chats now")
    var b = $("refresh")
    b.disabled = reading
    b.title = said
    b.setAttribute("aria-label", said)
    b.classList.toggle("spin", reading)
    document.body.classList.toggle("reading", !!M.openJid)
    // Something of its own open: Escape closes it before the board's pane beside (kit).
    document.body.toggleAttribute("data-open", !!M.openJid)
    // The board keeps where one is: a refresh or a new version comes back here.
    var path = here()
    if (ready && path !== rev0.path && rev0.at) rev0.at(path, M.openJid ? M.name(M.current()) : viewOf(view)[1])
  }

  /* What stands in the way of reading chats, in the board's own words. A read of the clock that
     failed, for a WhatsApp taken away too, is told by the board's own line over the page: the
     chats kept here only say from when they are. Who never connected it lost nothing. */
  function problem() {
    if (stuck || trouble) return stuck || trouble
    if (!M.meta.last_error) return null
    var why = String(M.meta.last_error).trim(), read = M.meta.last_sync_at
    var said = T("The board says: {why}", { why: T.said(kit.why(why, "WhatsApp")).replace(/([^.!?])$/, "$1.") })
    if (M.chats.length && read) return { icon: "clock", title: T("Last read: {when}", { when: kit.when(read) }) }
    if (M.meta.last_error_code !== "not_allowed") return { title: T("The last read failed."), text: said, again: true }
    if (!read && /not connected any more/.test(why)) said = T("Connect it in Settings, and your chats are read here a few minutes later.")
    return { title: T("WhatsApp is not connected to this app."), text: said }
  }

  function again(p) {
    return kit.button({ label: p.again ? T("Try again") : T("Read now"), attrs: { "data-refresh": true } })
  }

  /* ---------- list ---------- */

  function row(c) {
    var when = c.last_message_at ? kit.when(c.last_message_at) : ""
    var said = M.words(c.last_message_preview, c.last_kind, c.last_seconds) || (c.is_group ? T("Group chat") : T("No messages yet"))
    var number = M.apart(c), state = unsent[c.jid]
    return '<button type="button" class="k-row item' + (c.waits ? " new" : "") + '" data-item data-jid="' + kit.esc(c.jid) + '" data-beside="/chats/' + kit.esc(encodeURIComponent(c.jid)) + '"' +
      (c.jid === picked ? ' aria-current="true"' : "") + ">" +
      kit.avatar(M.name(c), { size: "m", company: !!c.is_group }) +
      '<span class="line"><span class="who">' + kit.esc(M.name(c)) + "</span>" +
      "<time>" + kit.esc(when) + "</time></span>" +
      (number ? '<span class="num">' + kit.esc(number) + "</span>" : "") +
      '<span class="snip"><span>' + (state ? '<b class="bad-text">' + (state === "waiting" ? T("Waits for your Send") : state === "unsure" ? T("Maybe sent") : T("Not sent")) + "</b> " : "") + kit.esc(said) + "</span>" + (c.waits ? kit.mark("you", T("Needs a reply")) : "") + "</span></button>"
  }

  function nothing() {
    var q = $("search").value.trim()
    var p = problem()
    if (q) return { icon: "search", title: T("No chat matches “{search}”", { search: q }), action: kit.button({ label: T("Clear the search"), attrs: { "data-clear": true } }) }
    if (M.chats.length) {
      return view === "needs" ? { icon: "check", title: T("Nothing waits for your reply"), text: T("You are all caught up.") }
        : { icon: "message-square", title: T("No chat in this view") }
    }
    if (p) return { icon: "message-square", title: p.title, text: p.text, action: again(p) }
    return { icon: "message-square", title: T("Read your chats here"), text: T("Your WhatsApp chats show here, those waiting for your reply first."), action: again({}) }
  }

  function drawList() {
    var list = M.shown()
    var at = list.map(function (c) { return c.jid }).indexOf(picked)
    if (at < 0) picked = M.openJid || (list.length ? list[0].jid : null)
    if (at >= listed) listed = at + LISTED
    var html = list.length ? list.slice(0, listed).map(row).join("") : kit.empty(nothing())
    var box = $("list")
    if (box.was === html) return
    // The row that had the keys keeps them.
    var held = box.contains(document.activeElement) ? document.activeElement.getAttribute("data-jid") : null
    box.was = html
    box.innerHTML = html
    var now = held && Array.prototype.filter.call(box.children, function (el) { return el.getAttribute("data-jid") === held })[0]
    if (now) now.focus({ preventScroll: true })
  }

  function onListScroll() {
    var nav = $("list").parentNode
    if (nav.scrollTop + nav.clientHeight < nav.scrollHeight - 600 || M.shown().length <= listed) return
    listed += LISTED
    drawList()
  }

  /* Everything but an open chat's reply, which keeps what is typed. */
  M.draw = function () {
    drawBar()
    var p = M.chats.length ? problem() : null
    $("notice").innerHTML = p ? kit.hint({ icon: p.icon || "triangle-alert", text: [p.title, p.text].filter(Boolean).join(" "), action: again(p) }) : ""
    drawList()
    M.drawChat()
    M.drawSide()
  }

  /* ---------- moving about ---------- */

  M.open = function (jid) {
    M.openJid = picked = jid
    M.tidy()
    M.draw()
    M.loadMessages(jid).then(function () {
      M.draw()
      M.follow(true)
    }, function () {})
  }

  M.back = function () {
    M.openJid = null
    M.draw()
    var at = $("list").querySelector('[aria-current="true"]')
    if (at) at.focus({ preventScroll: true })
  }

  M.step = function (by) {
    var list = M.shown()
    var at = list.map(function (c) { return c.jid }).indexOf(picked)
    var next = list[Math.max(0, Math.min(list.length - 1, at + by))]
    if (!next) return
    if (M.openJid) return M.open(next.jid)
    picked = next.jid
    drawList()
    var el = $("list").querySelector('[aria-current="true"]')
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: "nearest" })
  }

  /* The chat the keys or Cmd+K act on: the one open, else the row the keys are on. */
  function chatOf(item) {
    var jid = M.openJid || (item && item.getAttribute("data-jid")) || picked
    return M.chats.filter(function (c) { return c.jid === jid })[0] || null
  }

  /* The badge is the number of chats in the view that waits, as the next read counts them. */
  M.count = function () {
    return M.query("SELECT COUNT(*) AS n FROM waiting").then(function (r) { return rev0.call("badge.set", { count: r[0].n }) })
  }

  /* What a chat's own read brought is on the screen: it counts in the badge, and is no news to
     the clock. */
  M.seen = function (jid) {
    return rev0.call("db.exec", { sql: "UPDATE chat SET needs_reply = jid IN (SELECT jid FROM waiting) WHERE jid = ?1", params: [jid] })
      .then(M.count).catch(function (e) { console.warn("Messaging: badge", e) })
  }

  /* Until they write again. What you mark is the last word you see: one that came meanwhile
     still waits. Undo brings back what was marked before. */
  M.markReplied = function (c) {
    c.waits = 0
    M.draw()
    return M.query("SELECT replied_to FROM chat WHERE jid = ?1", [c.jid]).then(function (was) {
      return repliedTo(c.jid, c.last_message_at).then(function () {
        kit.toast(T("Marked as replied"), { state: "done", action: { label: T("Undo"), run: function () { repliedTo(c.jid, was[0].replied_to).then(M.load, refused) } } })
      })
    }).catch(refused)
  }

  function repliedTo(jid, at) {
    return rev0.call("db.exec", { sql: "UPDATE chat SET replied_to = ?2 WHERE jid = ?1", params: [jid, at] }).then(function () { return M.seen(jid) })
  }

  function refused(e) {
    M.complain(M.errText(e))
    return M.load()
  }

  function actions() {
    kit.action({ id: "done", label: T("Mark as replied"), icon: "check", key: "e", item: true, when: function (i) { var c = chatOf(i); return !!(c && c.waits) },
      run: function (i) { return M.markReplied(chatOf(i)) } })
    kit.action({ id: "reply", label: T("Reply"), icon: "reply", key: "r", item: true, when: function (i) { return !!chatOf(i) },
      run: function (i) { if (!M.openJid) M.open(chatOf(i).jid); M.focusReply() } })
    kit.action({ id: "convert", label: T("Convert to"), icon: "arrow-up-right", item: true, when: function (i) { return !!chatOf(i) },
      run: function (i) { M.convert(chatOf(i)) } })
    kit.action({ id: "schedule", label: T("Schedule on the calendar"), icon: "calendar-days", item: true, when: function (i) { return !!chatOf(i) },
      run: function (i) { M.schedule(chatOf(i), null) } })
    kit.action({ id: "read", label: T("Read your chats now"), icon: "refresh-cw", run: function () { M.refresh() } })
  }

  function onClick(e) {
    var at = function (name) { return e.target.closest("[" + name + "]") }
    if (at("data-jid") && !e.shiftKey) M.open(at("data-jid").getAttribute("data-jid"))
    else if (at("data-refresh")) M.refresh()
    else if (at("data-clear")) {
      $("search").value = ""
      M.draw()
    }
  }

  function onKey(e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    if (e.key !== "Escape") return
    if (M.unconfirm()) return
    if (typing) e.target.blur()
    else if (M.openJid) M.back()
  }

  /* Read: the chat list, then the open chat's messages. */
  M.refresh = function () {
    if (reading) return
    reading = true
    trouble = null
    M.draw()
    M.tidy()
    kit.job("refresh", { manual: true }).catch(function (e) {
      trouble = { title: T("Could not read your chats."), text: T("The board says: {why}", { why: M.errText(e) }), again: true }
    }).then(function () {
      reading = false
      return M.load()
    }).then(function () {
      if (!trouble) M.follow(true)
    })
  }

  /* /chats/<jid> opens a chat; /, /crm, /all and /groups are the views, ?q= their search. */
  function route(data) {
    var path = String((typeof data === "string" ? data : data && data.path) || "")
    var m = /^\/chats\/([^/?#]+)/.exec(path)
    if (m) return M.open(decodeURIComponent(m[1]))
    var v = /^\/(crm|all|groups)?\/?(\?|$)/.exec(path)
    if (!v) return
    var q = /[?&]q=([^&#]*)/.exec(path)
    view = v[1] || "needs"
    $("search").value = q ? decodeURIComponent(q[1]) : ""
    M.openJid = null
    listed = LISTED
    M.draw()
  }

  /* Changes come in bursts (a sync writes many rows): one reload for each burst. */
  var later = null
  function soon(fn) {
    clearTimeout(later)
    later = setTimeout(fn, 150)
  }

  M.start = function () {
    var start = rev0.path || "/"
    M.shell = kit.shell({ name: T("Messaging"), icon: "message-square", views: [], current: view, go: route, here: here,
      add: { label: T("Write"), icon: "pencil", run: function () { M.write() } },
      keys: { move: function (by) { M.step(by); return true } } })
    actions()
    var search = $("search")
    search.before(kit.node(kit.icon("search")))
    $("refresh").innerHTML = kit.icon("refresh-cw")
    $("list").innerHTML = kit.waiting(6)
    search.addEventListener("input", function () { listed = LISTED; drawList(); drawBar() })
    $("list").parentNode.addEventListener("scroll", onListScroll, { passive: true })
    $("refresh").onclick = M.refresh
    document.addEventListener("click", onClick)
    document.addEventListener("keydown", onKey)
    rev0.on("route", route)
    rev0.on("data", function (ev) {
      var tables = (ev && ev.tables) || []
      soon(function () {
        var settings = tables.indexOf("settings") >= 0 ? rev0.call("settings.get", {}).then(function (s) { M.settings = s }) : null
        Promise.resolve(settings).then(M.load)
      })
    })
    var shares = null
    rev0.on("share", function () { clearTimeout(shares); shares = setTimeout(M.loadShares, 150) })
    rev0.on("outbox", function () { M.settle() })
    rev0.call("db.watch", { tables: ["chat", "message", "chat_crm_link", "sync_meta", "settings"] }).catch(function () {})
    rev0.call("shares.watch", { shares: ["crm.leads", "calendar.events"] }).catch(function () {})
    rev0.call("settings.get", {}).then(function (s) { M.settings = s }, function () {}).then(function () {
      M.loadShares()
      /* The board opens the frame at the path it was asked for (a deep link). */
      return M.load()
    }).then(function () {
      ready = true
      if (start !== "/") route(start)
      M.settle()
      if (!M.chats.length && !M.meta.last_sync_at) return M.refresh()
      /* The badge says what is on the screen, also right after an update that counts otherwise. */
      return M.count().catch(function (e) { console.warn("Messaging: badge", e) })
    })
  }
})()
