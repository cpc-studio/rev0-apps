// The rooms: the next call on top, then what is coming up and what is past.
;(function () {
  "use strict"
  var C = window.Calls
  var kit = window.kit
  var esc = kit.esc
  // A call that started less than this ago is still the next one.
  var RUNNING_MS = 60 * 60 * 1000

  function newButton(kind, size) {
    return kit.button({ label: T("New room"), icon: "plus", kind: kind, size: size, attrs: { "data-new": true } })
  }

  function person(r) { return r.with_name || r.with_email || "" }

  /* The next call, ready to open. */
  function hero(r) {
    if (!r) return ""
    return '<div class="hero"><div class="sp"><span class="sec">' + esc(C.until(r.starts_at)) + "</span>" +
      '<h1 class="title">' + esc(r.title) + '</h1><div class="row sec wraps">' +
      (person(r) ? kit.avatar(person(r)) + "<span>" + esc(person(r)) + "</span>" : "") + "<span>" + esc(C.when(r.starts_at)) + "</span></div></div>" +
      kit.button({ label: T("Open the room"), icon: "video", kind: "pri", size: "lg", attrs: { "data-room": r.id } }) + "</div>"
  }

  /* What a call left: its next steps, and notes that are not in the CRM yet. */
  function past(r) {
    var steps = C.steps(r.next_steps).length
    var words = [steps ? T(steps === 1 ? "{n} next step" : "{n} next steps", { n: steps }) : "", r.filed_at ? T("Filed in the CRM") : r.note_len ? T("Notes not filed") : ""]
    return words.filter(Boolean).join(", ")
  }

  function row(r, says) {
    var name = person(r) || r.title
    return kit.row({ name: name, lead: person(r) ? "" : kit.icon("video"), title: person(r) ? r.title : "", text: says(r), when: C.short(r.starts_at) || T("No time"),
      attrs: { "data-room": r.id, "data-title": r.title, "data-beside": "/rooms/" + r.id } })
  }

  function section(title, rooms, says) {
    return rooms.length ? '<h2 class="k-group">' + title + "</h2>" + rooms.map(function (r) { return row(r, says) }).join("") : ""
  }

  function html(rooms) {
    if (!rooms.length) {
      return kit.empty({ icon: "video", title: T("No rooms yet"), action: newButton(),
        text: T("Make a room for a call, or open one from a meeting in Calendar. Each keeps its call, its notes and its next steps.") })
    }
    var since = Date.now() - RUNNING_MS
    var time = function (r) { return C.parseDate(r.starts_at) }
    var coming = rooms.filter(function (r) { return time(r) && time(r).getTime() >= since }).sort(function (a, b) { return time(a) - time(b) })
    var old = rooms.filter(function (r) { return coming.indexOf(r) < 0 })
    var none = function () { return "" }
    return hero(coming[0]) + '<div class="k-list">' + section(T("Upcoming"), coming.slice(1), none) + section(T("Recent"), old, past) + "</div>"
  }

  function fill(main) {
    return C.query(
      "SELECT r.id, r.title, r.with_name, r.with_email, r.starts_at, r.created_at, n.filed_at, n.next_steps, " +
        "length(trim(n.notes)) AS note_len FROM room r LEFT JOIN call_note n ON n.room_id = r.id WHERE r.deleted_at IS NULL " +
        "ORDER BY COALESCE(r.starts_at, r.created_at) DESC LIMIT 300"
    ).then(function (rooms) { main.innerHTML = html(rooms) }, function (e) {
      main.innerHTML = kit.empty({ icon: "triangle-alert", title: T("Your rooms could not load"), text: C.say(e), action: kit.button({ label: T("Try again"), attrs: { "data-again": true } }) })
    })
  }

  C.renderRooms = function (root) {
    root.innerHTML = '<main id="rooms" class="main">' + kit.waiting(5) + "</main>"
    var main = root.querySelector("#rooms")
    main.addEventListener("click", function (ev) {
      var b = ev.target.closest("button")
      if (!b) return
      if (b.hasAttribute("data-new")) C.newRoom()
      else if (b.hasAttribute("data-again")) fill(main)
      else if (b.hasAttribute("data-room")) C.go("/rooms/" + b.getAttribute("data-room"))
    })
    return fill(main)
  }

  C.refreshRooms = function () {
    var main = document.getElementById("rooms")
    if (main) fill(main)
  }
})()
