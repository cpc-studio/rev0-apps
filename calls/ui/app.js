// The Calls page: routes between the rooms list (/) and one room (/rooms/<id>).
;(function () {
  "use strict"
  var C = window.Calls
  var root = document.getElementById("app")
  var current = "/"
  var turn = 0
  // A deleted room is kept this long.
  C.KEPT_MS = 30 * 24 * 60 * 60 * 1000

  function roomOf(path) {
    var m = /^\/rooms\/([a-z0-9-]+)\/?$/.exec(String(path || ""))
    return m ? m[1] : null
  }

  /* The shared layout: the rooms are its one view, New room its New button. */
  var shell = window.kit.shell({
    name: T("Calls"), icon: "video", current: "rooms", go: function (path) { C.go(path) }, here: function () { return current },
    views: [{ id: "rooms", label: T("Rooms"), icon: "video", path: "/" }],
    add: { label: T("New room"), icon: "plus", run: function () { C.newRoom() } },
  })

  async function show(path) {
    var mine = ++turn
    current = path || "/"
    await C.leaveRoom()
    if (mine !== turn) return
    var id = roomOf(current)
    shell.set(null, id ? null : "rooms")
    try {
      if (id) {
        await C.renderRoom(root, id, function () { return mine === turn })
        C.lookForInbox(root)
      } else await C.renderRooms(root)
    } catch (e) {
      root.innerHTML = window.kit.empty({ icon: "triangle-alert", title: T("The page could not be shown"), text: C.say(e) })
    }
    if (mine !== turn) return
    shell.set()
    tellPlace()
  }

  // The board keeps where one is: a refresh or a new version comes back here.
  function tellPlace() {
    var room = C.openRoom()
    if (rev0.at) rev0.at(current, room ? room.title : T("Rooms"))
  }

  C.go = function (path) { show(path) }

  /** Looks for room `id` again, while the page still shows it (room.js waits for it). */
  C.retryRoom = function (id) {
    if (roomOf(current) === id) show(current)
  }

  /** Room `id` is gone: the page goes back to the others. */
  C.left = function (id) {
    if (roomOf(current) === id) show("/")
  }

  rev0.on("route", function (data) {
    if (!data || typeof data.path !== "string") return
    // The room that is open stays as it is, with what is typed in it.
    var room = C.openRoom()
    if (!room || roomOf(data.path) !== room.id) show(data.path)
  })
  rev0.on("data", function (data) {
    var tables = (data && data.tables) || []
    var has = function (name) { return tables.indexOf(name) >= 0 }
    if (has("settings")) C.loadPrefs().then(function () { C.redrawCall(root) }, function () {})
    var id = roomOf(current)
    if (!id) return C.refreshRooms()
    if (has("room")) {
      if (C.openRoom()) C.roomNews(root).then(tellPlace, function (e) { console.warn("Calls: room", e) })
      else show(current)
    }
    if (has("note_line") || has("next_step") || has("call_note")) C.notesNews()
  })
  rev0.call("db.watch", { tables: ["room", "call_note", "note_line", "next_step", "settings"] }).catch(function () {})

  // Closed, reloaded or replaced: the last words typed leave first. A phone may end a page that
  // is only hidden.
  window.addEventListener("pagehide", function () { C.leaveRoom(true) })
  // One the browser had only put aside goes on.
  window.addEventListener("pageshow", function (ev) { if (ev.persisted) show(current) })
  document.addEventListener("visibilitychange", function () { if (document.hidden) C.notesNews() })

  // "Started 20 minutes ago" stays true.
  setInterval(function () { if (!document.hidden) C.refreshRooms() }, 60000)

  C.exec("DELETE FROM room WHERE deleted_at < ?1", [new Date(Date.now() - C.KEPT_MS).toISOString()]).catch(function (e) { console.warn("Calls: old rooms", e) })
  C.loadPrefs()
    .catch(function (e) { console.warn("Calls: settings", e) })
    .then(function () { show(rev0.path || "/") })
})()
