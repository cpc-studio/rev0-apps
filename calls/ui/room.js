// One room: its call, which opens in a window of its own (a browser gives an app's page neither
// the camera nor the microphone), the ways to give its link to the other person, and its notes.
;(function () {
  "use strict"
  var C = window.Calls
  var kit = window.kit
  var room = null
  var notes = null
  // Another app's "Open a Calls room" (Calendar's) asks the open-room job to make the room
  // and opens it at once, and the job runs a moment later: a room not here yet is waited
  // for this long, and its insert draws it (app.js), before the page says it is missing.
  var WAIT_MS = 6000
  var awaited = null
  // The longest address inside an app that a link of the board takes.
  var LINK_MAX = 512
  // The rooms whose call was opened from here, while this page lives.
  var opened = {}
  // Whether the Inbox is there to write a mail with.
  var inbox = false

  /** The page waits for room `id` to be made. */
  C.awaits = function (id) { return !!awaited && awaited.id === id }

  /** The room on screen, or nothing. */
  C.openRoom = function () { return room }

  /** Leaves the room on screen: what its notes still hold is saved first. */
  C.leaveRoom = function (closing) {
    var last = notes
    room = notes = null
    return last ? last.leave(closing) : Promise.resolve()
  }

  /** Somebody wrote in the notes or the steps. */
  C.notesNews = function () { if (notes) notes.news() }

  function page(root, title, html) {
    root.innerHTML = '<header class="bar">' + kit.button({ title: T("Rooms"), icon: "arrow-left", kind: "ghost", attrs: { "data-back": true } }) + title + "</header>" + html
    root.querySelector("[data-back]").onclick = function () { C.go("/") }
  }

  function message(root, opts) { page(root, "", '<main class="main">' + kit.empty(opts) + "</main>") }

  function missing(root, id) {
    if (!C.awaits(id)) awaited = { id: id, until: Date.now() + WAIT_MS }
    var left = awaited.until - Date.now()
    if (left > 0) {
      var mine = awaited
      page(root, "", '<main class="main"><div class="empty"><span class="g">' + kit.mark("working") + '</span><span class="k-live">' + T("Opening the room") + '</span></div></main>')
      setTimeout(function () { if (awaited === mine) C.retryRoom(id) }, left + 50)
      return
    }
    awaited = null
    message(root, { icon: "video", title: T("There is no such room"), text: T("It may have been deleted. Your other rooms are one step back."),
      action: kit.button({ label: T("See your rooms"), attrs: { "data-rooms": true } }) })
    root.querySelector("[data-rooms]").onclick = function () { C.go("/") }
  }

  function deleted(root, was) {
    var until = new Date(new Date(was.deleted_at).getTime() + C.KEPT_MS)
    message(root, { icon: "trash-2", title: T("This room was deleted"), text: T("{title} is kept with its notes until {day}.", { title: was.title, day: until.toLocaleDateString(T.locale, { day: "numeric", month: "long", year: "numeric" }) }),
      action: kit.button({ label: T("Bring it back"), attrs: { "data-restore": true } }) })
    root.querySelector("[data-restore]").onclick = function () {
      C.bringBack(was.id).then(function () { C.retryRoom(was.id) }, function (e) { kit.toast(C.say(e, T("That did not work")), { icon: "triangle-alert", ms: 6000 }) })
    }
  }

  function read(id) { return C.query("SELECT * FROM room WHERE id = ?1", [id]).then(function (rows) { return rows[0] }) }

  C.renderRoom = async function (root, id, still) {
    var found, held
    try {
      found = await read(id)
      if (found && !found.deleted_at) held = await C.readNotes(id)
    } catch (e) {
      if (!still()) return
      message(root, { icon: "triangle-alert", title: T("The room could not be opened"), text: C.say(e),
        action: kit.button({ label: T("Try again"), attrs: { "data-again": true } }) })
      root.querySelector("[data-again]").onclick = function () { C.retryRoom(id) }
      return
    }
    if (!still()) return
    if (!found) return missing(root, id)
    awaited = null
    if (found.deleted_at) return deleted(root, found)
    room = found
    page(root, '<h1 class="name"></h1><span class="quiet desktop" data-when></span><span class="sp"></span>' +
      kit.button({ icon: "ellipsis", kind: "ghost", title: T("Rename or delete"), attrs: { "data-more": true, "aria-haspopup": "menu" } }),
      '<div class="split"><aside class="live" aria-label="' + T("The call") + '"></aside><main class="notes" aria-label="' + T("Notes") + '"></main></div>')
    root.querySelector("[data-more]").onclick = function () { kit.menu(this, C.roomMenu(room)) }
    draw(root)
    notes = C.notesPanel(root.querySelector(".notes"), room, held)
  }

  /** The room itself changed: its name, or it is gone. */
  C.roomNews = async function (root) {
    if (!room) return
    var id = room.id, now = await read(id)
    if (!room || room.id !== id) return
    if (!now || now.deleted_at) return C.retryRoom(id)
    Object.assign(room, now)
    notes.named(room.title)
    draw(root)
  }

  /** Draws the call again after a change in the app's Settings. */
  C.redrawCall = function (root) { if (room) draw(root) }

  function draw(root) {
    root.querySelector(".bar .name").textContent = room.title
    root.querySelector("[data-when]").textContent = C.when(room.starts_at)
    drawCall(root.querySelector(".live"))
  }

  /* ---------- the call ---------- */

  function drawCall(box) {
    var who = room.with_name || room.with_email || ""
    var on = opened[room.id]
    box.innerHTML = '<div class="vid">' + (who ? kit.avatar(who, { size: "xl" }) : '<span class="av xl">' + kit.icon("video") + "</span>") +
      '<div class="col g4"><h2 class="head">' + (on ? T("The call is open in its own window") : T("Ready to join?")) + "</h2><p>" +
      (who ? kit.esc(T("With {who}", { who: who })) : T("Nobody else is named on this room.")) + "</p></div>" +
      kit.button({ label: on ? T("Open it again") : T("Join the call"), icon: on ? "external-link" : "video", kind: "pri", size: "lg", attrs: { "data-join": true } }) +
      '<div class="row wraps give">' + kit.button({ label: T("Copy the link"), icon: "link", kind: "ghost", attrs: { "data-copy": true } }) +
      (inbox && room.with_email ? kit.button({ label: T("Write to {who}", { who: who }), icon: "mail", kind: "ghost", attrs: { "data-write": true } }) : "") + "</div></div>" +
      '<p class="quiet">' + T("The call opens in its own window, so that your camera and your microphone work. Your notes stay here.") +
      (C.signsIn() ? " " + T("The first person to join signs in at Jitsi with Google, Facebook or GitHub.") : "") + "</p>"
    box.querySelector("[data-join]").onclick = function () { join(box, this) }
    box.querySelector("[data-copy]").onclick = copy
    var mail = box.querySelector("[data-write]")
    if (mail) mail.onclick = write
  }

  function join(box, button) {
    var id = room.id
    button.disabled = true
    rev0.call("open", { url: C.callUrl(room) }).then(function (answer) {
      if (answer && answer.opened) opened[id] = true
      if (room && room.id === id) drawCall(box)
    }, function (e) {
      button.disabled = false
      kit.toast(C.say(e, T("Could not open the call")), { icon: "triangle-alert", ms: 6000 })
    })
  }

  function copy() {
    var link = C.callUrl(room)
    rev0.call("clipboard.write", { text: link }).then(function () {
      kit.toast(T("Copied. Whoever has this link can join."))
    }, function () {
      // The browser keeps the clipboard to itself: the link, to copy by hand.
      var d = kit.dialog('<h2 class="head">' + T("The link of this call") + '</h2><input class="in" readonly aria-label="' + T("The link of this call") + '" value="' + kit.esc(link) + '">' +
        '<div class="row"><span class="sp quiet">' + T("Whoever has this link can join.") + "</span>" + kit.button({ label: T("Close"), attrs: { "data-close": true } }) + "</div>")
      d.root.querySelector("input").select()
      d.root.querySelector("[data-close]").onclick = d.close
    })
  }

  /** The Inbox's New mail, filled, as an address inside it. A title too long for one is cut, and a
      mail too long holds the link alone. */
  function mailPath() {
    var link = C.callUrl(room), start = C.parseDate(room.starts_at)
    var zone = { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "short" }
    var words = start && start.getTime() > Date.now() ? T("Here is the link for our call on {when}:", { when: start.toLocaleString(T.lang, zone) }) : T("Here is the link for our call:")
    function path(subject, text) {
      return "/write?to=" + encodeURIComponent(room.with_email) + "&subject=" + encodeURIComponent(subject) + "&text=" + encodeURIComponent(text)
    }
    var title = Array.from(room.title), whole = path(room.title, words + "\n" + link)
    var texts = [words + "\n" + link, link]
    for (var t = 0; t < texts.length; t++) {
      for (var cut = title.length; whole.length > LINK_MAX && cut > 0; cut--) whole = path(title.slice(0, cut).join("").trim() + "...", texts[t])
      if (whole.length > LINK_MAX && t === 0) whole = path(room.title, link)
    }
    return whole
  }

  function write() {
    rev0.call("open", { url: "/?app=inbox&path=" + encodeURIComponent(mailPath()) }).then(function (answer) {
      if (!answer || !answer.opened) kit.toast(T("The Inbox is not on this board any more."), { icon: "info", ms: 6000 })
    }, function (e) { kit.toast(C.say(e), { icon: "triangle-alert", ms: 6000 }) })
  }

  /** Whether this board has the Inbox: asked as a room opens, it may have come or gone. */
  C.lookForInbox = function (root) {
    return rev0.call("open", { look: "/?app=inbox" }).then(function (answer) { return !!(answer && answer.there) }, function () { return false }).then(function (there) {
      if (there === inbox) return
      inbox = there
      C.redrawCall(root)
    })
  }
})()
