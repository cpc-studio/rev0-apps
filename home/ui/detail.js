/* Home app: the focused item at the right of the list, with what can be done to it (open it in
   its app or beside, done, remind later, convert to) and, for a record of an app, where the
   board mentions it. */
(function () {
  "use strict"

  var H = window.Home
  var kit = window.kit
  var shownId = null
  var said = {} // the references already read, as HTML, by item

  function sourceOf(it) { return H.SOURCES[it.source] || H.SOURCES.mail }

  /* A record of another app, record:<app>/<share>/<key>; a ticket is not one. */
  function isRecord(it) { return /^record:/.test(String(it.id || "")) }

  H.canConvert = function (it) { return isRecord(it) && sourceOf(it).to.length > 0 }

  H.convert = function (it) {
    if (!it || !H.canConvert(it)) return
    kit.convertMenu({
      to: sourceOf(it).to,
      record: it.id,
      title: it.title,
      body: it.snippet,
      source: T("Home, from {source}", { source: sourceOf(it).label }),
      email: it.email || undefined,
      done: function () {
        delete said[it.id]
        if (it.id === shownId) refs(it)
      },
    })
  }

  function when(it) {
    var st = H.stateOf(it)
    if (st === "later") return T("Back {when}", { when: kit.day(it.until) + ", " + kit.time(it.until) })
    if (st === "done") return T("Done {when}", { when: kit.when(it.decided_at) })
    if (!H.sinceOf(it)) return ""
    if (it.source === "invite") return T("Starts {when}", { when: kit.day(it.at) + ", " + kit.time(it.at) })
    if (it.source === "follow_up") return it.at ? T("Last reply {when}", { when: kit.day(it.at) }) : T("No reply since {when}", { when: H.sinceWhen(it.since) })
    var at = H.sinceOf(it)
    if (it.source === "chat") return T("Last message {when}", { when: kit.day(at) + ", " + kit.time(at) })
    return kit.day(at) + ", " + kit.time(at)
  }

  function buttons(it) {
    var open = H.stateOf(it) === "open"
    return '<div class="row wraps">' +
      (it.link ? kit.button({ label: T("Open in its app"), kind: "pri", attrs: { "data-act": "open" } }) : "") +
      (open ? kit.button({ label: T("Done"), title: "E", attrs: { "data-act": "done" } }) : kit.button({ label: T("Back to the list"), attrs: { "data-act": "restore" } })) +
      kit.button({ icon: "ellipsis", kind: "ghost", title: T("More"), attrs: { "data-act": "more" } }) + "</div>"
  }

  /* What is done less often: later, beside, into something else. */
  function more(it, button) {
    var open = H.stateOf(it) === "open"
    kit.menu(button, [
      open && { label: T("Remind me tomorrow"), icon: "alarm-clock", run: function () { H.later(it) } },
      it.link && { label: T("Open beside"), icon: "panel-right", run: function () { H.open(it, true) } },
      H.canConvert(it) && { label: T("Convert to"), icon: "arrow-up-right", run: function () { H.convert(it) } },
    ])
  }

  /* On a narrow page the item comes over the list when its row is pressed, until it is put away. */
  var narrow = window.matchMedia("(max-width: 900px)")
  var up = false
  H.sheet = function (open) {
    var el = H.$("detail")
    var was = up
    up = open && narrow.matches && !el.hidden
    el.classList.toggle("stay", !up)
    if (up && !was) el.scrollTop = 0
  }
  narrow.addEventListener("change", function () { H.sheet(false) })

  function refs(it) {
    var el = H.$("refs")
    if (!el || !isRecord(it)) return
    if (said[it.id]) {
      el.innerHTML = said[it.id]
      return
    }
    kit.referencesPanel(el, it.id).then(function () {
      if (el.querySelector(".refs")) said[it.id] = el.innerHTML
    })
  }

  H.drawDetail = function (it) {
    var el = H.$("detail")
    if (!it) {
      shownId = null
      el.hidden = true
      el.innerHTML = ""
      return
    }
    var src = sourceOf(it)
    var name = H.nameOf(it)
    var words = [name === it.title ? "" : it.title || T("(no title)"), H.snippet(it)].filter(Boolean)
    shownId = it.id
    el.hidden = false
    el.innerHTML = '<div class="col g16">' + kit.button({ icon: "x", kind: "ghost k-x", title: T("Close"), attrs: { "data-act": "close" } }) +
      '<div class="col g8 top">' + kit.avatar(name, { size: "xl" }) + '<h2 class="head">' + kit.esc(name) + "</h2></div>" +
      (words.length ? '<div class="k-say">' + kit.esc(words.join("\n")) + "</div>" : "") +
      kit.facts([[src.icon, T("From"), kit.esc(src.label)], ["clock", T("When"), kit.esc(when(it))]]) +
      buttons(it) + (isRecord(it) ? '<div id="refs"></div>' : "") + "</div>"
    refs(it)
  }

  function onClick(e) {
    var b = e.target.closest("[data-act]")
    var it = H.current()
    if (!b || !it) return
    var act = b.getAttribute("data-act")
    if (act === "more") return more(it, b)
    if (act === "open") H.open(it)
    else if (act === "done") H.done(it)
    else if (act === "restore") H.restore(it)
    H.sheet(false)
  }

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && up && !document.querySelector(".veil, .k-menu")) H.sheet(false)
  })

  document.getElementById("detail").addEventListener("click", onClick)
})()
