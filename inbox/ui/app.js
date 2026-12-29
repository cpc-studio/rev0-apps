/* Inbox app: the threads the sync job keeps, one line each, by day, in three views: Focus
   (important mail, mail from a CRM contact and reminders come due), Signal (the rest of the
   mail people write) and Noise (what Gmail files as promotions, social, updates or forums,
   and robots' mail). Done mail and mail waiting for a reminder leave them. A thread opens in
   place of the list (thread.js), with its sender and their CRM record beside it (person.js).
   What it shows comes from store.js. */
(function () {
  "use strict"

  var M = (window.Inbox = window.Inbox || {})
  var kit = window.kit

  M.openId = null
  var tab = "focus"
  var picked = null // the line the keyboard is on, and its place in the list
  var place = 0
  var filter = "" // the search, once the typing rests

  function $(id) { return document.getElementById(id) }
  M.$ = $

  M.why = function (e) { return typeof e === "string" ? e : (e && (e.message || e.code)) || "" }

  /* A refusal as a person reads it. */
  M.errText = function (e) { return T.said(kit.why(e, T("Your mail service"))) || T("Something went wrong.") }

  /* A day and its time, for a message and a title. */
  M.moment = function (iso) {
    var d = kit.date(iso)
    return d ? kit.day(d) + ", " + kit.time(d) : String(iso || "")
  }

  /* The same inside a sentence: "Last read yesterday, 23:09". */
  M.at = function (iso) {
    var d = kit.date(iso)
    var said = M.moment(iso)
    return d && Math.abs(kit.daysFrom(d)) < 2 ? said.charAt(0).toLowerCase() + said.slice(1) : said
  }

  /* A mail's first words as the service cuts them, which says nothing of the cut. */
  M.first = function (text) {
    return text && text.length > 150 && !/[.!?:\u2026]$/.test(text) ? text + "\u2026" : text || ""
  }

  /* In a line: the time today, the date before. */
  M.short = function (iso) {
    var d = kit.date(iso)
    return d && kit.daysFrom(d) === -1 ? d.toLocaleDateString(T.locale, { month: "short", day: "numeric" }) : kit.when(d)
  }

  M.name = function (t) { return t.from_name || t.from_email || T("Unknown sender") }
  M.subject = function (t) { return t.subject || T("(no subject)") }
  M.avatar = function (t, size) { return kit.avatar(M.name(t), { size: size }) }
  M.accountOf = function (t) { return t.account + (t.also ? ", " + t.also : "") }
  /* The same in a line: what is before the @, unless two of your accounts have it alike. */
  function shortAccount(t) {
    var before = function (a) { return a.split("@")[0] }
    var names = M.accounts.map(function (a) { return before(a.account) })
    var alike = names.some(function (n, i) { return names.indexOf(n) !== i })
    return alike ? M.accountOf(t) : M.accountOf(t).split(", ").map(before).join(", ")
  }
  /** Whether a mail has to say which account it came to. */
  M.several = function () { return M.accounts.length > 1 || (M.counts.accounts || 0) > 1 }

  /** What the list is asked for. */
  M.ask = function () { return { view: tab, search: filter } }

  M.complain = function (text) { kit.toast(text, { icon: "triangle-alert", ms: 6000 }) }

  /* ---------- the views ---------- */

  var TABS = [["focus", T("Focus"), "star"], ["signal", T("Signal"), "zap"], ["noise", T("Noise"), "layers"], ["later", T("Reminders"), "alarm-clock"], ["done", T("Done"), "check"]]

  function viewPath(id) { return id === "focus" ? "/" : "/" + id }

  function threadPath(id) { return "/threads/" + encodeURIComponent(id) }
  M.threadPath = threadPath

  /* The path shown now, which Create view keeps: the view, the search and the open thread. */
  function here() {
    if (M.openId) return threadPath(M.openId)
    return viewPath(tab) + (filter ? "?q=" + encodeURIComponent(filter) : "")
  }

  function drawBar() {
    M.shell.set(TABS.map(function (x) {
      // Focus counts what waits on you, Signal and Noise what is new there, the others all they hold.
      return { id: x[0], label: x[1], icon: x[2], count: M.counts[x[0]] || null, path: viewPath(x[0]) }
    }), tab)
    var p = M.progress()
    var now = M.reading === "now"
    var said = now ? T("Reading your mail") : T("Read your mail now")
    var b = $("refresh")
    b.disabled = now
    b.title = said
    b.setAttribute("aria-label", said)
    b.classList.toggle("spin", now)
    $("read-at").textContent = p.at && !p.late ? T("Read at {time}", { time: kit.when(p.at) }) : ""
    document.body.classList.toggle("reading", !!M.openId)
    $("tools-list").hidden = !!M.openId
    // Something of its own open: Escape closes it before the board's pane beside (kit).
    document.body.toggleAttribute("data-open", !!M.openId)
  }

  /* ---------- what stands in the way ---------- */

  /** Opens the app's own settings, where an account is signed in again. */
  function openSettings() {
    rev0.call("open", { url: "rev0:settings" }).then(function (r) { return r && r.opened }, function () { return false }).then(function (opened) {
      if (!opened) kit.toast(T("Open this app's menu, then Settings"), { icon: "settings", ms: 6000 })
    })
  }

  /** The accounts that need a new sign in, by the board's word or their last read's. */
  M.signedOut = function () {
    return M.accounts.filter(function (a) {
      var place = M.places.filter(function (p) { return p.account_id === String(a.id) })[0]
      return a.signed_out || (place && place.error_code === "not_allowed")
    })
  }

  function placeOf(a) { return M.places.filter(function (p) { return p.account_id === String(a.id) })[0] || {} }

  /** Nothing is connected yet: neither an account nor a connection. */
  function unconnected() {
    return !M.accounts.length && M.places.some(function (p) { return p.error_code === "not_allowed" })
  }

  function retry(label) { return kit.button({ label: label || T("Try again"), attrs: { "data-refresh": true } }) }

  /** One line for each thing to know about the mail itself. The board says itself, over the
      page, when the reads fail (AppTrouble): here is only what is on this screen. */
  function notes() {
    var out = []
    var p = M.progress()
    if (M.trouble) {
      out.push(kit.hint({ icon: "triangle-alert", text: T("The list could not be brought up to date: {why}", { why: M.trouble }),
        action: kit.button({ label: T("Try again"), attrs: { "data-again": true } }) }))
    }
    M.signedOut().forEach(function (a) {
      var at = placeOf(a).read_at
      out.push(kit.hint({ icon: "triangle-alert",
        text: at ? T("{account} needs a new sign in. Its mail stops at {when}.", { account: a.account, when: M.at(at) }) : T("{account} needs a new sign in.", { account: a.account }),
        action: kit.button({ label: T("Sign in again"), attrs: { "data-settings": true } }) }))
    })
    if (unconnected() && M.counts.total) out.push(kit.hint({ icon: "mail", text: T("No mail account is connected any more."), action: kit.button({ label: T("Connect it"), attrs: { "data-settings": true } }) }))
    if (p.late && !unconnected()) {
      out.push(kit.hint({ icon: "triangle-alert", text: (p.cut ? T("Your mail service answers too slowly.") + " " : "") + T("Last read {when}: newer mail is not here yet.", { when: M.at(p.at) }), action: retry(T("Read now")) }))
    }
    // A late read is standing still: the line that turns comes back with the next one.
    if (p.left && !p.older && (!p.late || p.spent || M.reading)) out.push(progress(p))
    return out.concat(M.sendNotes ? M.sendNotes() : []).join("")
  }

  function progress(p) {
    var got = { done: kit.number(p.got), total: kit.number(p.total) }
    if (p.spent) return kit.hint({ icon: "clock", text: (p.total ? T("{done} of {total} mails read.", got) : T("{done} mails read.", got)) + " " + T("The rest comes tomorrow, the newest first: a page costs one AI call, and 20 a day is the most.") })
    return '<div class="k-line" role="status">' + kit.mark("working") + "<span>" + kit.esc(p.total ? T("Reading your mail: {done} of {total}", got) : T("Reading your mail: {done} so far", got)) + "</span></div>"
  }

  /* ---------- list ---------- */

  function group(iso) {
    var d = kit.date(iso)
    if (!d) return T("No date")
    var now = new Date()
    var from = kit.daysFrom(d)
    if (from >= 0) return T("Today")
    if (from === -1) return T("Yesterday")
    if (-from <= (now.getDay() + 6) % 7) return T("Earlier this week")
    var same = d.getFullYear() === now.getFullYear()
    if (same && d.getMonth() === now.getMonth()) return T("Earlier this month")
    return d.toLocaleDateString(T.locale, same ? { month: "long" } : { month: "long", year: "numeric" })
  }

  var SENDING = { failed: [T("Not sent"), "bad"], unsure: [T("May have left"), "warn"], waiting: [T("Draft"), "accent"] }

  /* What a line says besides its words: the one thing that matters most, the deal last. */
  function tag(t) {
    if (t.sending) return kit.pill(SENDING[t.sending][0], { tone: SENDING[t.sending][1] })
    if (t.remind_at) return kit.pill(t.due ? T("Reminder") : M.short(t.remind_at), { tone: t.due ? "warn" : "quiet" })
    var deal = M.dealOf(t.crm ? { fields: { deal: t.deal, stage: t.stage } } : null)
    return (t.important ? kit.pill(T("Important"), { tone: "warn", title: t.why || "" }) : "") +
      (M.several() && t.account ? kit.pill(shortAccount(t), { tone: "quiet", title: M.accountOf(t) }) : "") +
      (deal ? kit.pill(deal.name, { tone: "quiet", title: deal.stage }) : "")
  }

  function line(t) {
    return kit.row({
      fresh: t.fresh, name: M.name(t), count: t.message_count, title: M.subject(t), text: M.first(t.text), tag: tag(t),
      when: M.short(t.last_at), on: t.id === picked, attrs: { "data-id": t.id, "data-beside": threadPath(t.id) },
    })
  }

  var EMPTY = {
    focus: function () { return { icon: "check", title: T("Nothing waits on you"), text: T("Important mail, mail from your CRM contacts and reminders come due show here.") } },
    signal: function () { return { icon: "check", title: T("You are all caught up."), text: T("The mail people write you shows here.") } },
    noise: function () { return { icon: "layers", title: T("No noise"), text: T("Promotions, newsletters and robots' mail go here.") } },
    later: function () { return { icon: "alarm-clock", title: T("No reminder waiting"), text: T("Press Remind in a thread: it leaves your views and comes back when you said.") } },
    done: function () { return { icon: "check", title: T("Nothing done yet"), text: T("Press Done in a thread, or E on its line.") } },
  }

  /** How far back the mail kept here goes, for the end of the list and a search that found nothing. */
  function reach() {
    return M.counts.oldest ? T("The mail here goes back to {day}.", { day: kit.day(M.counts.oldest) }).replace(/\.\.$/, ".") : ""
  }

  function older() {
    var p = M.progress()
    if (p.whole || p.spent || (p.left && !p.older) || !M.places.length || unconnected()) return ""
    var busy = M.reading || (p.left && p.older)
    return kit.button({ label: busy ? T("Reading older mail") : T("Read older mail"), icon: busy ? "" : "clock", kind: "ghost", attrs: { "data-older": true, disabled: !!busy } })
  }

  function nothing() {
    if (filter) {
      return { icon: "search", title: T("No mail matches “{search}”", { search: filter }), text: reach(),
        action: '<span class="row wraps centre">' + kit.button({ label: T("Clear the search"), attrs: { "data-clear": true } }) + older() + "</span>" }
    }
    if (M.counts.total) return EMPTY[tab]()
    if (unconnected()) return { icon: "mail", title: T("Your mail is not connected yet"), text: T("Pick your mail account in this app's settings: it is read here a minute later."), action: kit.button({ label: T("Connect it"), kind: "pri", attrs: { "data-settings": true } }) }
    if (!M.state.last_read_at) return { icon: "mail", title: T("Read your mail here"), text: T("Your last mail shows on one line each, beside what the CRM knows of its sender."), action: retry(T("Read now")) }
    return { icon: "inbox", title: T("No mail at the last read"), text: T("New mail shows here by itself. Which mail is read is in this app's Settings, in its menu.") }
  }

  function drawList() {
    var list = M.lines
    var ids = list.map(function (t) { return t.id })
    // The line that left (done, put off) gives its place to the next one, never to the first.
    if (ids.indexOf(picked) < 0) picked = ids.length ? ids[Math.min(place, ids.length - 1)] : null
    place = Math.max(0, ids.indexOf(picked))
    if (!list.length) {
      M.newThread()
      M.put($("view"), M.loaded ? kit.empty(nothing()) : kit.empty({ icon: "triangle-alert", title: T("Your mail could not load"), text: M.trouble || "", action: kit.button({ label: T("Try again"), icon: "refresh-cw", attrs: { "data-again": true } }) }))
      return
    }
    var last = null
    var held = $("view").contains(document.activeElement) && (document.activeElement.getAttribute("data-id") || picked)
    var drawn = M.put($("view"), '<div class="k-list">' + list.map(function (t) {
      var g = group(t.last_at)
      var head = g === last ? "" : '<h2 class="k-group">' + kit.esc(g) + "</h2>"
      last = g
      return head + line(t)
    }).join("") + "</div>" +
      (M.more ? '<div id="further" class="foot"><span class="quiet">' + T("More lines follow") + "</span></div>"
        : '<div class="foot"><span class="quiet">' + kit.esc(reach()) + "</span>" + older() + "</div>"))
    if (!drawn) return
    if (held) (rowOf(held) || rowOf(picked)).focus({ preventScroll: true })
    if (M.more) watchEnd()
  }

  function rowOf(id) {
    return [].filter.call($("view").querySelectorAll(".k-row"), function (row) { return row.getAttribute("data-id") === id })[0]
  }

  /* The next lines come as the end of the list comes near. */
  var ends = window.IntersectionObserver && new IntersectionObserver(function (seen) {
    if (seen.some(function (e) { return e.isIntersecting })) M.further()
  }, { rootMargin: "600px" })

  function watchEnd() {
    if (!ends) return
    ends.disconnect()
    ends.observe($("further"))
  }

  /* Everything but an open thread's messages and reply, which keep what is typed. */
  M.draw = function () {
    if (!M.loaded && !M.trouble) return
    drawBar()
    M.put($("notice"), notes())
    // A load that failed says so over what is there: an open mail stays open.
    if (M.openId) M.drawThread()
    else drawList()
    M.drawPerson(M.openId ? M.thread : M.lines.filter(function (t) { return t.id === picked })[0])
    M.goOn()
  }

  /* ---------- moving about ---------- */

  var scrolled = 0
  function page() { return $("view").parentNode }

  M.open = function (id) {
    if (!M.openId) scrolled = page().scrollTop
    M.openId = picked = id
    M.thread = null
    M.newThread()
    rev0.at(threadPath(id))
    return M.load().then(function () {
      if (M.openId !== id && !(M.thread && M.thread.id === M.openId)) return
      page().scrollTop = page().parentNode.scrollTop = 0
    })
  }

  M.back = function () {
    M.openId = null
    M.thread = null
    rev0.at(here())
    M.draw()
    page().scrollTop = scrolled
    var row = $("view").querySelector('[aria-current="true"]')
    if (row) row.focus({ preventScroll: true })
    return M.load()
  }

  function step(by) {
    var at = M.lines.map(function (t) { return t.id }).indexOf(picked)
    var next = M.lines[Math.max(0, Math.min(M.lines.length - 1, at + by))]
    if (!next) return
    if (M.openId) return next.id === M.openId ? null : M.open(next.id)
    picked = next.id
    M.draw()
    var row = $("view").querySelector('[aria-current="true"]')
    row.focus({ preventScroll: true })
    row.scrollIntoView({ block: "nearest" })
  }
  M.step = step

  /* The kit's key map (J, K, Enter, /, Cmd+K) moves on the lines; the arrows do too, and in
     an open thread J and K open the next one. */
  function onKey(e) {
    var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)
    if (e.key === "Escape") {
      if (typing) e.target.blur()
      else if (M.openId) M.back()
      return
    }
    var by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    // A window over the list has the keys to itself.
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !by || M.openId || document.querySelector(".veil")) return
    e.preventDefault()
    step(by)
  }

  /* The thread the keys or Cmd+K act on: the one open, else the line the keys are on. */
  function threadOf(item) {
    if (M.openId) return M.thread
    var id = (item && item.getAttribute("data-id")) || picked
    return M.lines.filter(function (t) { return t.id === id })[0] || null
  }

  /* Done takes a thread out of the views (and its reminder with it); on a done thread it
     brings it back. An open thread then gives its place to the next one. */
  M.done = function (t) {
    var was = { held: t.held, remind_at: t.remind_at, fresh: t.fresh }
    if (t.done) {
      kit.toast(T("Back in the views"), { icon: "inbox" })
      return M.setDone(t, false).catch(refused)
    }
    var next = M.openId === t.id ? neighbour(t.id) : null
    return M.setDone(t, true).then(function () {
      kit.toast(T("Done"), { state: "done", action: { label: T("Undo"), run: function () { M.undoDone(was).catch(refused) } } })
      if (M.openId === t.id) return next ? M.open(next.id) : M.back()
    }, refused)
  }

  /* Remind: out of the views until `at`, then back in Focus with a notification. */
  M.remind = function (t, at) {
    return M.setReminder(t, at).then(function () { kit.toast(T("Reminder set for {when}", { when: M.at(at) }), { icon: "alarm-clock" }) }, refused)
  }

  function refused(e) { M.complain(T("That was not kept: {why}", { why: M.errText(e) })) }

  /* The line after this one in the view, else the one before. */
  function neighbour(id) {
    var at = M.lines.map(function (t) { return t.id }).indexOf(id)
    return at < 0 ? null : M.lines[at + 1] || M.lines[at - 1] || null
  }

  function show(view, search) {
    tab = TABS.some(function (x) { return x[0] === view }) ? view : "focus"
    filter = String(search || "").trim()
    if (document.activeElement !== $("search")) $("search").value = filter
    M.openId = null
    M.thread = null
    place = page().scrollTop = 0
    rev0.at(here())
    return M.load()
  }

  /* A person's chip: their mail, in every view. */
  M.searchFor = function (who) { return show(tab, who) }

  function actions() {
    var is = function (test) { return function (i) { var t = threadOf(i); return !!t && test(t) } }
    kit.action({ id: "done", label: T("Done"), icon: "check", key: "e", item: true, when: is(function (t) { return !t.done }), run: function (i) { return M.done(threadOf(i)) } })
    kit.action({ id: "undone", label: T("Back in the views"), icon: "inbox", item: true, when: is(function (t) { return t.done }), run: function (i) { return M.done(threadOf(i)) } })
    kit.action({ id: "remind", label: T("Remind me"), icon: "alarm-clock", key: "h", item: true, when: is(Boolean), run: function (i) { M.askRemind(threadOf(i)) } })
    kit.action({ id: "mark-read", label: T("Mark as seen"), icon: "check", item: true, when: is(function (t) { return t.fresh }), run: function (i) { return M.seen(threadOf(i)) } })
    kit.action({ id: "reply", label: T("Reply"), icon: "reply", key: "r", item: true, when: is(Boolean), run: function (i) { return reply(threadOf(i)) } })
    kit.action({ id: "read", label: T("Read your mail now"), icon: "refresh-cw", run: function () { M.read() } })
  }

  function reply(t) {
    return (M.openId ? Promise.resolve() : M.open(t.id)).then(function () { M.focusReply() })
  }
  M.reply = reply

  function onClick(e) {
    var at = function (name) { return e.target.closest("[" + name + "]") }
    if (at("data-id")) M.open(at("data-id").getAttribute("data-id"))
    else if (at("data-refresh")) M.read()
    else if (at("data-older")) M.read({ older: true })
    else if (at("data-settings")) openSettings()
    else if (at("data-again")) M.load()
    else if (at("data-clear")) {
      $("search").value = ""
      show(tab, "")
    }
  }

  /* /threads/<id> opens a thread; /, /signal, /noise, /later and /done are the views, ?q= their
     search; /write?to=&subject=&text= a new mail, filled and not sent. The old /unread and /crm
     (a saved view) open Focus. */
  function route(data) {
    var path = String((typeof data === "string" ? data : data && data.path) || "")
    var m = /^\/threads\/([^/?#]+)/.exec(path)
    if (m) return M.open(decodeURIComponent(m[1]))
    var asked = new URLSearchParams(path.indexOf("?") < 0 ? "" : path.slice(path.indexOf("?") + 1))
    if (/^\/write\/?(\?|$)/.test(path)) {
      // Its words may be private (the link of a call): they do not stay in the address.
      rev0.at(here())
      return M.write({ to: asked.get("to") || "", subject: asked.get("subject") || "", body: asked.get("text") || "" })
    }
    var view = /^\/(signal|noise|later|done|unread|crm)?\/?(\?|$)/.exec(path)
    return view ? show(view[1] || "focus", asked.get("q")) : null
  }

  function onSearch() {
    var typed = $("search").value.trim()
    clearTimeout(onSearch.timer)
    // Each letter is one question: the last one, once the typing rests.
    onSearch.timer = setTimeout(function () { if (typed !== filter || M.openId) show(tab, typed) }, 150)
  }

  M.start = function () {
    M.shell = kit.shell({ name: T("Inbox"), icon: "inbox", views: [], current: tab, go: route, here: here,
      add: { label: T("Write"), icon: "plus", run: function () { M.write() } },
      keys: { move: function (by) { step(by); return true } } })
    actions()
    $("search").before(kit.node(kit.icon("search")))
    $("view").innerHTML = kit.waiting(9)
    $("search").addEventListener("input", onSearch)
    $("refresh").innerHTML = kit.icon("refresh-cw")
    $("refresh").onclick = function () { M.read() }
    document.addEventListener("click", onClick)
    // A line reached with Tab is the one the keys go on from.
    $("view").addEventListener("focusin", function (e) {
      var id = !M.openId && e.target.getAttribute("data-id")
      if (id) picked = id
    })
    document.addEventListener("keydown", onKey)
    document.addEventListener("visibilitychange", function () { if (!document.hidden) M.soon() })
    rev0.on("route", route)
    rev0.on("data", M.soon)
    rev0.on("outbox", function () { M.settle() })
    rev0.call("db.watch", { tables: ["thread", "state", "reading", "sent", "contact"] }).catch(function () {})
    // The time a read is late by passes while nothing else changes.
    setInterval(function () { if (!document.hidden) M.draw() }, 60000)
    /* The board opens the frame at the path it was asked for (a deep link). One that is shown
       already is not opened again: the person may be moving in it by now. */
    M.load().then(M.settle).then(function () { if (!M.openId && rev0.path && rev0.path !== here()) return route(rev0.path) })
  }
})()
