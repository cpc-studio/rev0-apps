// Beside a call: its notes, saved as they are typed, and its next steps, filed in the CRM and
// offered to Issues. Several people and an agent may write at once: what each adds shows in
// every window as it comes, also while one types (lines.js puts the two together).
;(function () {
  "use strict"
  var C = window.Calls
  var L = C.lines
  var kit = window.kit
  var SAVE_MS = 600
  var MOST_MS = 1500 // the longest that typing without a pause waits to be saved
  var AGAIN_MS = 5000
  var LEAVE_MS = 3000 // the most the page waits for a save before it shows something else
  var left = {} // by room: hands over what a page that was left still has to save
  var TALL = 1200

  function html(room) {
    return '<div class="col g16"><section class="col g8"><div class="row"><h2 class="name sp">' + T("Notes") + '</h2><span class="quiet" data-saved role="status"></span></div>' +
      '<textarea class="in pad" rows="7" data-keep="notes:' + kit.esc(room.id) + '" aria-label="' + T("Notes") + '" placeholder="' + T("Type during the call. It is saved as you type.") + '"></textarea></section>' +
      '<section><h2 class="lab">' + T("Next steps") + '</h2><ul class="steps"></ul><form class="add">' + kit.icon("plus") +
      '<input maxlength="300" data-keep="step:' + kit.esc(room.id) + '" aria-label="' + T("A next step") + '" placeholder="' + T("Add a next step") + '" autocomplete="off"></form></section>' +
      '<section class="col g8">' + kit.button({ label: T("File the notes in the CRM"), icon: "file-plus", attrs: { "data-file": true } }) +
      '<p class="row quiet" data-filed></p></section></div>'
  }

  function forget(key) { if (rev0.forget) rev0.forget(key) }

  /** Fills `box` for a room with what C.readNotes read. Answers { leave (saves what still waits),
      news (somebody wrote), named (its new title) }. */
  C.notesPanel = function (box, room, held) {
    box.innerHTML = html(room)
    var at = function (sel) { return box.querySelector(sel) }
    var saved = at("[data-saved]")
    var pad = at("textarea")
    // The lines in the box, and what the rows said when they were last read or written from here.
    var lines = L.follow([], ""), base = {}
    var steps = [], filed = null
    var timer = null, running = null, more = false, composing = false, gone = false
    var since = 0 // when the first letter was typed that no save took up yet
    // The save whose answer did not come yet, or never will: { mark, sent, before (the base) }.
    var doubt = null
    // The words that got a line of their own in saves the box has not heard of yet.
    var under = {}

    function waits() { return !!doubt || L.writes(room.id, lines, base, "").statements.length > 0 }

    function say(text, bad) {
      saved.textContent = text
      saved.className = bad ? "bad-text" : "quiet"
    }

    function soon(ms) {
      clearTimeout(timer)
      timer = setTimeout(sync, ms)
    }

    /* ---------- the box ---------- */

    // Where in the lines a place of the box is, and back.
    function placeOf(index) {
      for (var i = 0; i < lines.length - 1 && index > lines[i].text.length; i++) index -= lines[i].text.length + 1
      return { i: i, line: lines[i], col: index }
    }
    function indexOf(place, before) {
      var i = lines.indexOf(place.line)
      // Its line was taken away: the end of the one above it.
      for (var up = place.i - 1; i < 0 && up >= 0; up--) {
        i = lines.indexOf(before[up])
        if (i >= 0) place.col = lines[i].text.length
      }
      if (i < 0) return 0
      return L.textOf(lines.slice(0, i)).length + (i ? 1 : 0) + Math.min(place.col, lines[i].text.length)
    }

    function take(now) {
      if (!composing || !changes(now)) takeLines(now)
      if (JSON.stringify(steps) !== JSON.stringify(now.steps)) {
        steps = now.steps
        drawSteps()
      }
      filed = now.filed_at
      drawFiled()
    }

    // A word in the middle of being composed is left alone: what would change the box waits for
    // its end. A phone's keyboard composes every word, so what is typed is saved meanwhile.
    function changes(now) {
      var copy = lines.map(function (l) { return { id: l.id, text: l.text } })
      return L.textOf(L.merge({ after: base, under: under }, copy, now.lines, true)) !== L.textOf(lines)
    }

    function takeLines(now) {
      var on = document.activeElement === pad
      // Where the caret is, before the lines above it change their length.
      var before = lines, empty = !pad.value.trim()
      var from = placeOf(pad.selectionStart), to = placeOf(pad.selectionEnd)
      lines = L.merge({ after: base, under: under }, before, now.lines, on)
      // An empty box somebody else wrote in: one goes on under their words.
      if (empty && lines !== before) from = to = { i: 0, line: lines[lines.length - 1], col: 0 }
      show(on, function (place) { return indexOf(place, before) }, from, to)
      base = {}
      under = {}
      now.lines.forEach(function (l) { base[l.id] = l })
    }
    function show(on, index, from, to) {
      var text = L.textOf(lines)
      if (pad.value === text) return
      var scroll = pad.scrollTop
      pad.value = text
      if (on) pad.setSelectionRange(index(from), index(to))
      fit()
      pad.scrollTop = scroll
    }

    // As high as its words. What it stands in is shorter for a moment, and would lose its place.
    function fit() {
      var around = []
      for (var el = pad.parentElement; el; el = el.parentElement) if (el.scrollTop) around.push([el, el.scrollTop])
      pad.style.height = "auto"
      pad.style.height = Math.min(pad.scrollHeight + pad.offsetHeight - pad.clientHeight, TALL) + "px"
      around.forEach(function (at) { at[0].scrollTop = at[1] })
    }

    /* ---------- saving ---------- */

    /* Writes what is typed and reads what others wrote, one round at a time. */
    function sync() {
      clearTimeout(timer)
      timer = null
      since = 0
      more = true
      if (!running) running = rounds().then(function () { running = null })
      return running
    }

    /* One save of what the rows do not say yet. After one whose answer never came the page asks
       first whether it was written. */
    async function write() {
      if (doubt) {
        var kept = await C.wasKept(doubt.mark)
        base = kept ? doubt.sent.after : doubt.before
        if (kept) Object.assign(under, doubt.sent.under)
        doubt = null
      }
      var sent = L.writes(room.id, lines, base, new Date().toISOString())
      if (!sent.statements.length) return sent
      doubt = { mark: L.newId(), sent: sent, before: base }
      base = sent.after
      await C.keep(room.id, sent.statements, null, doubt.mark)
      doubt = null
      Object.assign(under, sent.under)
      return sent
    }

    async function rounds() {
      // A round that leaves something to write is tried again, some times at once and then later.
      for (var turn = 0; more && !gone; turn++) {
        if (turn > 9) return soon(AGAIN_MS)
        more = false
        try {
          var sent = await write()
        } catch (e) {
          if (gone) return
          say(C.say(e, T("Not saved")), true)
          return soon(AGAIN_MS)
        }
        if (gone) return
        try {
          var now = await C.readNotes(room.id)
          if (gone) return
          take(now)
        } catch (e) {
          console.warn("Calls: notes", e)
          return soon(AGAIN_MS)
        }
        if (timer !== null) continue // more was typed: it has its own moment
        if (waits()) more = true
        else if (sent.long) say(T("One line is too long to be saved: cut it in two."), true)
        else {
          forget("notes:" + room.id)
          say(now.lines.length || sent.statements.length ? T("Saved") : "")
        }
      }
    }

    /** The page leaves this room. What still waits is saved now, also what a save under way did
        not bring; one that fails is said, and tried again as long as this page is open. `closing`:
        the page itself ends, and waits for nothing. */
    function leave(closing) {
      gone = true
      clearTimeout(timer)
      if (closing) {
        // At once, beside a save under way and the one below: the same words twice are one line.
        var rest = L.writes(room.id, lines, base, new Date().toISOString())
        if (rest.statements.length) C.keep(room.id, rest.statements).catch(function () {})
      }
      var over = false
      left[room.id] = function () {
        over = true
        return { lines: lines, base: base, doubt: doubt, under: under }
      }
      var name = { title: room.title }
      async function finish() {
        await running
        for (var told = false; !over;) {
          try {
            while (!over && waits()) await write()
            if (over) return
            if (L.writes(room.id, lines, base, "").long) throw { message: T("One line is too long to be saved: cut it in two.") }
            delete left[room.id]
            forget("notes:" + room.id)
            if (told) kit.toast(T("The notes in {title} are saved now", name))
            return
          } catch (e) {
            if (!told && !over) kit.toast(C.say(e, T("The last words of your notes in {title} are not saved", name)), { icon: "triangle-alert", ms: 9000 })
            told = true
            await new Promise(function (later) { setTimeout(later, AGAIN_MS) })
          }
        }
      }
      return Promise.race([finish(), new Promise(function (later) { setTimeout(later, LEAVE_MS) })])
    }

    pad.addEventListener("input", function () {
      lines = L.follow(lines, pad.value)
      fit()
      say(T("Saving..."))
      since = since || Date.now()
      soon(Math.max(0, Math.min(SAVE_MS, since + MOST_MS - Date.now())))
    })
    pad.addEventListener("blur", function () { if (timer) sync() })
    pad.addEventListener("compositionstart", function () { composing = true })
    pad.addEventListener("compositionend", function () {
      composing = false
      soon(0)
    })

    /* ---------- next steps ---------- */

    function drawSteps() {
      var on = document.activeElement && at(".steps").contains(document.activeElement) ? document.activeElement : null
      var held = on && ["data-done", "data-remove", "data-offer"].filter(function (a) { return on.hasAttribute(a) }).map(function (a) { return "[" + a + '="' + on.getAttribute(a) + '"]' })[0]
      at(".steps").innerHTML = steps.map(function (s) {
        return '<li><input type="checkbox" data-done="' + kit.esc(s.id) + '" aria-label="' + kit.esc(T("Done: {step}", { step: s.text })) + '"' + (s.done ? " checked" : "") + '><span class="sp' + (s.done ? " done" : "") + '">' +
          kit.esc(s.text) + "</span>" + kit.button({ icon: "x", kind: "ghost", title: T("Remove"), attrs: { "data-remove": s.id } }) +
          (s.offered_at ? kit.pill(T("Offered"), { title: T("Offered to Issues {when}", { when: C.when(s.offered_at) }) })
            : kit.button({ label: T("Offer to Issues"), kind: "ghost", attrs: { "data-offer": s.id } })) + "</li>"
      }).join("")
      var again = held && at(".steps " + held)
      if (again) again.focus()
    }

    /** One write to the steps, then the list as it is. */
    function step(sql, params, words) {
      return C.keep(room.id, [{ sql: sql, params: params }]).then(sync, function (e) {
        kit.toast(C.say(e, words || T("Not saved")), { icon: "triangle-alert", ms: 6000 })
        drawSteps()
        throw e
      })
    }

    function add(s) {
      return step("INSERT OR IGNORE INTO next_step (id, room_id, place, text, done, offered_at, changed_at) " +
        "SELECT ?1, ?2, COALESCE(?3, (SELECT MAX(place) FROM next_step WHERE room_id = ?2) + 1, 1), ?4, ?5, ?6, ?7",
        [s.id, room.id, s.place === undefined ? null : s.place, s.text, s.done ? 1 : 0, s.offered_at || null, new Date().toISOString()])
    }

    function summary() {
      return room.title + "\n" + C.when(room.starts_at || room.created_at) + "\n\n" + (pad.value.trim() || T("(no notes)"))
    }

    function trouble(e, absent, words) {
      kit.toast(e.code === "not_found" ? absent : C.say(e, words), { icon: "triangle-alert", ms: 7000 })
    }

    function offer(s, button) {
      button.disabled = true
      rev0.call("shares.call", { share: "issues.issues", action: "propose", params: { title: s.text, body: summary(), source: "Calls", record: "record:calls/rooms/" + encodeURIComponent(room.id) } }).then(function () {
        kit.toast(T("Offered to Issues: {step}", { step: s.text }))
        return step("UPDATE next_step SET offered_at = ?2, changed_at = ?2 WHERE id = ?1", [s.id, C.nowIso()]).catch(function () {})
      }, function (e) {
        button.disabled = false
        trouble(e, T("Issues is not on this board, so there is nowhere to offer next steps yet."), T("Could not offer it to Issues"))
      })
    }

    at(".steps").addEventListener("click", function (ev) {
      var b = ev.target.closest("[data-done], [data-remove], [data-offer]")
      if (!b) return
      var id = b.getAttribute("data-done") || b.getAttribute("data-remove") || b.getAttribute("data-offer")
      var s = steps.filter(function (one) { return one.id === id })[0]
      if (b.hasAttribute("data-offer")) return offer(s, b)
      if (b.hasAttribute("data-done")) {
        b.nextElementSibling.classList.toggle("done", b.checked)
        return step("UPDATE next_step SET done = ?2, changed_at = ?3 WHERE id = ?1", [id, b.checked ? 1 : 0, new Date().toISOString()]).catch(function () {})
      }
      step("DELETE FROM next_step WHERE id = ?1", [id]).then(function () {
        kit.toast(T("Removed: {step}", { step: s.text }), { action: { label: T("Undo"), run: function () { add(s).catch(function () {}) } } })
      }, function () {})
    })
    at(".add").addEventListener("submit", function (ev) {
      ev.preventDefault()
      var input = at(".add input"), text = input.value.trim()
      if (!text) return
      input.value = ""
      var one = { id: L.newId(), text: text }
      function added() { forget("step:" + room.id) }
      add(one).then(added, function () {
        // It may be there all the same, its answer lost.
        return sync().then(function () {
          if (steps.some(function (s) { return s.id === one.id })) added()
          else if (!input.value) input.value = text
        })
      })
    })

    /* ---------- the CRM ---------- */

    function drawFiled() {
      at("[data-filed]").innerHTML = filed ? kit.icon("check") + kit.esc(T("Filed in the CRM {when}", { when: C.when(filed) })) : ""
    }

    /** The room's CRM contact: the one it was made with, else the one with its email. */
    async function contact() {
      var name = room.with_name || room.with_email || T("the contact")
      if (room.lead_key) return { key: room.lead_key, name: name }
      if (!room.with_email) throw { message: T("This room has no CRM contact and no email to find one by.") }
      var answer = await rev0.call("shares.find", { share: "crm.leads", query: room.with_email, limit: 20 })
      var match = ((answer && answer.records) || []).filter(function (r) { return C.emailOf(r).toLowerCase() === room.with_email.toLowerCase() })[0]
      if (!match) throw { message: T("No CRM contact has the email {email}. Add them in the CRM, then file again.", { email: room.with_email }) }
      room.lead_key = match.key
      await C.exec("UPDATE room SET lead_key = ?1 WHERE id = ?2", [match.key, room.id])
      return { key: match.key, name: match.title || name }
    }

    async function file() {
      if (!pad.value.trim()) {
        kit.toast(T("Type some notes first, then file them"), { icon: "info" })
        return pad.focus()
      }
      var button = at("[data-file]")
      button.disabled = true
      try {
        var who = await contact()
        await rev0.call("shares.call", { share: "crm.leads", key: String(who.key), action: "add_note", params: { text: summary(), source: "call", record: "record:calls/rooms/" + encodeURIComponent(room.id) } })
        kit.toast(T("Added to {name}'s notes in the CRM", { name: who.name }))
        await C.keep(room.id, [], [{ sql: "UPDATE call_note SET filed_at = ?2 WHERE room_id = ?1", params: [room.id, C.nowIso()] }])
        await sync()
      } catch (e) {
        trouble(e, T("The CRM is not on this board, so there is nowhere to file the notes."))
      } finally {
        button.disabled = false
      }
    }
    at("[data-file]").onclick = file

    // Back in a room whose last words are not saved yet: they stand here, and are saved now.
    var mine = left[room.id] && left[room.id]()
    delete left[room.id]
    if (mine) {
      lines = mine.lines
      base = mine.base
      doubt = mine.doubt
      under = mine.under
      pad.value = L.textOf(lines)
      steps = held.steps
      drawSteps()
      filed = held.filed_at
      drawFiled()
      say(T("Saving..."))
      sync()
    } else {
      take(held)
      say(held.lines.length ? T("Saved") : "")
    }
    fit()
    return { leave: leave, news: sync, named: function (title) { room.title = title } }
  }
})()
