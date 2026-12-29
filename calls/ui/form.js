// A new room: its title, who it is with (a CRM contact, or a name and an email) and its time.
// And what can be done with one that is there: another title, or gone, each with Undo.
;(function () {
  "use strict"
  var C = window.Calls
  var kit = window.kit

  C.emailOf = function (rec) {
    var f = (rec && rec.fields) || {}
    if (typeof f.email === "string") return f.email
    var found = Object.keys(f).filter(function (k) { return typeof f[k] === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f[k]) })[0]
    return found ? f[found] : ""
  }

  function ask(label, box, hint) { return '<label class="ask">' + label + box + (hint ? "<small>" + hint + "</small>" : "") + "</label>" }

  function html() {
    return '<h2 class="head">' + T("New room") + '</h2><form class="col g12" novalidate>' +
      ask(T("Title"), '<input class="in" name="title" maxlength="200" autocomplete="off" placeholder="' + T("Intro call with Acme") + '">') +
      '<div class="col g8" data-pick>' + ask(T("With"), '<input class="in" name="search" type="search" autocomplete="off" placeholder="' + T("Search your CRM contacts") + '">') +
      '<div class="found" hidden></div></div><div class="sheet row" data-chosen hidden></div>' +
      '<div class="two" data-typed>' + ask(T("Name"), '<input class="in" name="name" maxlength="200" autocomplete="off">') +
      ask(T("Email"), '<input class="in" name="email" type="email" maxlength="200" autocomplete="off">') + "</div>" +
      ask(T("Starts at"), '<input class="in" name="starts" type="datetime-local">', T("A room with a time shows under Upcoming.")) +
      '<p class="bad-text" role="alert" hidden></p><div class="row"><span class="sp"></span>' +
      kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-cancel": true } }) + '<button type="submit" class="btn pri">' + T("Make the room") + '</button></div></form>'
  }

  C.newRoom = function () {
    var d = kit.dialog(html())
    var at = function (sel) { return d.root.querySelector(sel) }
    var form = at("form")
    var f = form.elements
    var found = at(".found")
    var contact = null
    var timer = null

    function say(text) {
      at("[role=alert]").textContent = text
      at("[role=alert]").hidden = !text
    }

    function pick(rec) {
      contact = rec
      found.hidden = true
      at("[data-pick]").hidden = at("[data-typed]").hidden = !!rec
      at("[data-chosen]").hidden = !rec
      if (!rec) return f.search.focus()
      at("[data-chosen]").innerHTML = kit.avatar(rec.title, { size: "l" }) + '<span class="col sp"><span class="b">' + kit.esc(rec.title) + '</span><span class="quiet">' +
        kit.esc(C.emailOf(rec) || T("From the CRM")) + "</span></span>" + kit.button({ label: T("Change"), kind: "ghost", attrs: { "data-change": true } })
      at("[data-change]").onclick = function () { pick(null) }
    }

    function find() {
      var q = f.search.value.trim()
      if (!q) return void (found.hidden = true)
      rev0.call("shares.find", { share: "crm.leads", query: q, limit: 8 }).then(function (answer) {
        if (f.search.value.trim() !== q) return
        var recs = (answer && answer.records) || []
        found.innerHTML = recs.map(function (r) {
          return '<button type="button" class="row">' + kit.avatar(r.title) + '<span class="sp">' + kit.esc(r.title) + '</span><span class="quiet">' + kit.esc(C.emailOf(r)) + "</span></button>"
        }).join("") || '<span class="quiet">' + T("No contact matches. Type a name and an email instead.") + '</span>'
        found.hidden = false
        Array.prototype.forEach.call(found.querySelectorAll("button"), function (b, i) { b.onclick = function () { pick(recs[i]) } })
      }, function (e) {
        // With no CRM on the board, a name and an email are all there is.
        if (e.code === "not_found") at("[data-pick]").hidden = true
        else say(C.say(e, T("Could not search the CRM")))
      })
    }

    function create(ev) {
      ev.preventDefault()
      var title = f.title.value.trim()
      if (!title) {
        say(T("Give the room a title first."))
        return f.title.focus()
      }
      var name = contact ? contact.title : f.name.value.trim()
      var email = contact ? C.emailOf(contact) : f.email.value.trim()
      var starts = f.starts.value ? new Date(f.starts.value).toISOString().replace(/\.\d+Z$/, "Z") : null
      var id = C.roomId(title)
      C.exec(
        "INSERT INTO room (id, title, with_name, with_email, lead_key, starts_at, secret, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
        [id, title, name || null, email || null, contact ? contact.key : null, starts, C.letters(10), C.nowIso()]
      ).then(function () {
        d.close()
        C.go("/rooms/" + id)
      }, function (e) { say(C.say(e, T("Could not make the room"))) })
    }

    f.search.addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(find, 250) })
    at("[data-cancel]").onclick = d.close
    form.addEventListener("submit", create)
  }

  function undo(run) { return { label: T("Undo"), run: function () { run().catch(failed) } } }

  function failed(e) { kit.toast(C.say(e, T("That did not work")), { icon: "triangle-alert", ms: 6000 }) }

  /** Renames a room that is still called `was`. Fails when somebody else renamed it first, with
      its name of now as `title`. */
  async function named(id, title, was) {
    var done = await C.exec("UPDATE room SET title = ?2 WHERE id = ?1 AND title = ?3", [id, title, was])
    if (done.changes) return
    var now = (await C.query("SELECT title FROM room WHERE id = ?1", [id]))[0]
    if (!now) throw { message: T("This room is not there any more.") }
    if (now.title !== title) throw { message: T("Somebody else just named it “{title}”.", { title: now.title }), title: now.title }
  }

  C.renameRoom = function (room) {
    var was = room.title
    var d = kit.dialog('<h2 class="head">' + T("Rename the room") + '</h2><form class="col g12" novalidate>' +
      ask(T("Title"), '<input class="in" name="title" maxlength="200" autocomplete="off" value="' + kit.esc(was) + '">') +
      '<p class="bad-text" role="alert" hidden></p><div class="row"><span class="sp"></span>' +
      kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-cancel": true } }) + '<button type="submit" class="btn pri">' + T("Rename") + "</button></div></form>")
    var form = d.root.querySelector("form"), box = form.elements.title, bad = form.querySelector("[role=alert]")
    box.select()
    d.root.querySelector("[data-cancel]").onclick = d.close
    form.addEventListener("submit", function (ev) {
      ev.preventDefault()
      var title = box.value.trim()
      if (title === was) return d.close()
      bad.hidden = !!title
      bad.textContent = T("Give the room a title first.")
      if (!title) return box.focus()
      named(room.id, title, was).then(function () {
        d.close()
        kit.toast(T("Renamed: {title}", { title: title }), { action: undo(function () { return named(room.id, was, title) }) })
      }, function (e) {
        bad.hidden = false
        // Pressed again, it is the name one wants over theirs.
        if (e.title) was = e.title
        bad.textContent = e.title ? e.message : C.say(e, T("Not saved"))
      })
    })
  }

  /** Brings a deleted room back, with its notes and its link. */
  C.bringBack = function (id) { return C.exec("UPDATE room SET deleted_at = NULL WHERE id = ?1", [id]) }

  C.deleteRoom = function (room) {
    return C.exec("UPDATE room SET deleted_at = ?2 WHERE id = ?1", [room.id, C.nowIso()]).then(function () {
      C.left(room.id)
      kit.toast(T("Deleted: {title}", { title: room.title }), { icon: "trash-2", ms: 8000, action: undo(function () { return C.bringBack(room.id) }) })
    }, failed)
  }

  /** What can be done with a room, for its menu. */
  C.roomMenu = function (room) {
    return [
      { label: T("Rename"), icon: "pencil", run: function () { C.renameRoom(room) } },
      { label: T("Delete"), icon: "trash-2", bad: true, run: function () { C.deleteRoom(room) } },
    ]
  }

  // Cmd+K on a room of the list, or on the one that is open.
  function on(row) {
    var id = row && row.getAttribute("data-room")
    return id ? { id: id, title: row.getAttribute("data-title") } : C.openRoom()
  }
  kit.action({ id: "room.rename", label: T("Rename the room"), icon: "pencil", item: true, when: on, run: function (row) { C.renameRoom(on(row)) } })
  kit.action({ id: "room.delete", label: T("Delete the room"), icon: "trash-2", item: true, when: on, run: function (row) { return C.deleteRoom(on(row)) } })
})()
