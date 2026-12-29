/* Calendar app: a new event, sent to the guests when the human presses Send. What is typed
   stays in the form until the calendar took it. The word that names the event (`once`) is
   kept in the app's rows before it leaves, so the board knows it when it is pressed again. When
   nobody knows whether it was made, the calendar is read first: what is there is not made
   twice. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var kit = window.kit
  var esc = kit.esc
  var FIELDS = ["summary", "day", "start", "end", "guests", "description"]

  function ask(label, box) { return '<label class="ask">' + label + box + "</label>" }
  function keep(name) { return ' name="' + name + '" data-keep="event:' + name + '"' }
  function forget() { FIELDS.forEach(function (name) { rev0.forget("event:" + name) }) }

  /** Which account it goes out from, when there are several. */
  function from() {
    var list = Cal.prefs.accounts()
    if (list.length < 2) return ""
    var first = list.filter(function (a) { return !a.signed_out })[0]
    return ask(T("Account"), '<select class="in" name="account">' + list.map(function (a) {
      return '<option value="' + esc(a.id) + '"' + (a === first ? " selected" : "") + (a.signed_out ? " disabled" : "") + ">" + esc(a.account || a.id) + "</option>"
    }).join("") + "</select>")
  }

  Cal.showInvite = function (day) {
    var d = kit.dialog(
      '<h2 class="head">' + T("New event") + '</h2><form class="col g12" novalidate>' +
      ask(T("Title"), "<input class=\"in\"" + keep("summary") + ' autocomplete="off">') +
      '<div class="when">' + ask(T("Day"), '<input class="in"' + keep("day") + ' type="date" value="' + Cal.dayKey(day) + '">') +
      ask(T("Start"), '<input class="in"' + keep("start") + ' type="time" value="10:00">') +
      ask(T("End"), '<input class="in"' + keep("end") + ' type="time" value="10:30">') + '</div><p class="quiet" role="status" data-next hidden></p>' + from() +
      ask(T("Guests, one email per line"), '<textarea class="in"' + keep("guests") + ' rows="3" placeholder="name@example.com"></textarea>') +
      ask(T("Notes"), '<textarea class="in"' + keep("description") + ' rows="3"></textarea>') +
      '<p class="bad-text" role="alert" hidden></p><div class="row wraps"><span class="quiet sp">' + T("Your guests get it when you press Send.") + "</span>" +
      kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-cancel": true } }) +
      '<button type="submit" class="btn pri">' + T("Send") + "</button></div></form>"
    )
    d.root.querySelector("[data-cancel]").onclick = function () { forget(); d.close() }
    remember(d.root.querySelector("form"))
    // What is typed, and what comes back into the form from before.
    d.root.querySelector("form").addEventListener("input", function (ev) { sayNext(ev.target.form) })
    d.root.querySelector("form").addEventListener("submit", function (ev) {
      ev.preventDefault()
      send(ev.target, d)
    })
  }

  /** The day the event ends on: an end before the start is past midnight. */
  function lastDay(f) {
    var day = Cal.parseDay(f.day.value)
    return day && f.end.value && f.end.value < f.start.value ? Cal.addDays(day, 1) : day
  }

  function sayNext(f) {
    var line = f.querySelector("[data-next]")
    var last = lastDay(f.elements)
    line.hidden = !last || Cal.dayKey(last) === f.elements.day.value
    line.textContent = line.hidden ? "" : T("It ends the next day: {day}, {time}.", { day: Cal.fmtDay(last, false), time: f.elements.end.value })
  }

  /** The invite as the calendar tool takes it, or the words of what is missing. Its times are
      the ones on this person's wall, and they say so. */
  function read(f) {
    var summary = f.summary.value.trim()
    var day = f.day.value
    var start = f.start.value
    var end = f.end.value
    var guests = f.guests.value.split(/[\n,;]+/).map(function (s) { return s.trim() }).filter(Boolean)
    var bad = guests.filter(function (s) { return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) })
    if (!summary) return T("Give the invite a title.")
    if (!Cal.parseDay(day)) return T("Pick a day.")
    if (!/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) return T("Pick a start and an end time.")
    if (end === start) return T("The end must come after the start.")
    if (bad.length) return T("These do not look like emails: {list}", { list: bad.join(", ") })
    return {
      summary: summary,
      startTime: day + "T" + start + ":00",
      endTime: Cal.dayKey(lastDay(f)) + "T" + end + ":00",
      timeZone: Cal.zones.local,
      attendees: guests.map(function (email) { return { email: email } }),
      description: f.description.value,
    }
  }

  /* ---------- the word of the event being made ---------- */

  function kept() {
    return rev0.call("db.query", { sql: "SELECT value FROM state WHERE key = 'making'" }).then(function (res) {
      var row = res && res.rows && res.rows[0]
      return row ? JSON.parse(Array.isArray(row) ? row[0] : row.value) : null
    })
  }

  function note(making) {
    return rev0.call("db.exec", making
      ? { sql: "INSERT INTO state (key, value) VALUES ('making', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", params: [JSON.stringify(making)] }
      : { sql: "DELETE FROM state WHERE key = 'making'" })
  }

  function newWord() { return "event:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) }

  /** The board's own record of the event of this word, in this state; null when there is none. */
  function recordOf(once, state) {
    return rev0.call("outbox.list", { state: state, limit: 200 }).then(function (items) {
      return (items || []).filter(function (i) { return i.once === once })[0] || null
    })
  }

  /** Whether the calendar holds the event by now, read for its day. `name`: its account's. */
  function isThere(invite, name) {
    var start = new Date(invite.startTime)
    return Cal.days.look(Cal.startOfDay(start), Cal.addDays(start, 1)).then(function (told) {
      if (told && told.waiting) throw { message: told.waiting }
      if (told && (told.failed || []).indexOf(name) !== -1) throw { message: name }
      return rev0.call("db.query", { sql: "SELECT id FROM event WHERE title = ? AND starts = ?", params: [invite.summary, +start] })
    }).then(function (res) { return res.rows.length > 0 })
  }

  /** Says `html` in the form; `again`: what its button says from then on. */
  function say(form, html, again) {
    var msg = form.querySelector("[role=alert]")
    var button = form.querySelector("[type=submit]")
    msg.innerHTML = html
    msg.hidden = false
    button.disabled = false
    if (again) button.textContent = again
  }

  /** Nobody knows whether it was made. `words`: what more is known of it. */
  function sayDoubt(form, start, words) {
    var link = Cal.calendarLink(new Date(start))
    say(form, esc(words || T("It may have been created: look in your calendar before you try again.")) +
      (link ? " " + kit.button({ label: T("Open your calendar"), icon: "external-link", kind: "ghost", size: "sm", attrs: { "data-look-there": link } }) : ""), T(words ? "Send it again" : "Try again"))
  }

  /** One of before, that nobody knows of yet: said as soon as its words are in the form again,
      after the page opened anew. */
  function remember(form) {
    kept().then(function (before) {
      if (!before || !before.unsure) return
      function look() {
        var f = form.elements
        var said = !form.querySelector("[role=alert]").hidden
        if (said || form.querySelector("[type=submit]").disabled || f.summary.value.trim() !== before.title) return
        if (f.day.value + "T" + f.start.value + ":00" === before.start) sayDoubt(form, before.start)
      }
      form.addEventListener("input", look)
      look()
    }).catch(function () { /* the press on Send looks for it too */ })
  }

  /* ---------- sending ---------- */

  function send(form, dialog) {
    var msg = form.querySelector("[role=alert]")
    var button = form.querySelector("[type=submit]")
    var invite = read(form.elements)
    var account = form.elements.account ? form.elements.account.value : ""
    var name = Cal.prefs.accounts().filter(function (a) { return a.id === account }).map(function (a) { return a.account || a.id })[0] || ""
    if (typeof invite === "string") return say(form, esc(invite))
    msg.hidden = true
    button.disabled = true
    // The word of this very event, sent before, when nobody knows what became of it.
    var doubt = ""

    /** It was found there or goes out again under a word of its own: the app's menu must not
        go on offering "Send again" for the one that was in doubt. */
    function settle() {
      var once = doubt
      doubt = ""
      if (once) recordOf(once, "unsure").then(function (it) { if (it) return rev0.call("outbox.discard", { id: it.id }) }).catch(function () {})
    }

    /** It is in the calendar: its day, with it there. */
    function made(words, link) {
      settle()
      note(null).catch(function () {})
      // A page closed before it read them again would leave the event out for an hour.
      Cal.days.old(new Date(invite.startTime), new Date(invite.endTime)).catch(function () {})
      forget()
      dialog.close()
      kit.toast(words, { ms: 5000 })
      return Cal.showMade({
        id: "new:" + Cal.hash(invite.summary + invite.startTime), title: invite.summary, start_at: invite.startTime, end_at: invite.endTime,
        description: invite.description, attendees: JSON.stringify(invite.attendees), url: link || "",
        account: name,
      })
    }

    /** Nobody knows, or not this one is there. `words`: what the person needs to know to
        decide by themselves, and then the next press sends it again. */
    function unsure(making, words) {
      making.unsure = true
      making.sure = !!words
      note(making).catch(function () {})
      sayDoubt(form, invite.startTime, words)
    }

    /** Sends it under its word, which says that it may have left before it does: a page that
        goes away in the middle leaves the truth behind. `again`: nobody knew what became of it
        before. */
    function leave(making, again) {
      var call = { role: "calendar", tool: "create_event", arguments: invite, once: making.once }
      if (account) call.account = account
      making.unsure = true
      if (making.once !== doubt) settle()
      return note(making).then(function () { return rev0.call("tools.call", call) }).then(function (res) {
        var state = res && res.outbox != null && res.state !== "sent" ? res.state || "waiting" : "made"
        if (state === "unsure" && again) return lookFirst(making)
        if (state === "unsure" || state === "sending") return unsure(making)
        if (state === "failed" || state === "declined") {
          stayed(making, state === "declined")
          return say(form, esc(T("The invite was not sent. Your words are still here.")), T("Try again"))
        }
        if (state !== "waiting") return made(invite.attendees.length ? T("Invite sent") : T("It is in your calendar"), res && res.result && res.result.htmlLink)
        note(null).catch(function () {})
        forget()
        dialog.close()
        kit.toast(T("Kept as a draft: send it from this app's menu"), { ms: 5000 })
      }, function (err) {
        // The line may have dropped after the calendar took it.
        if (err && (err.code === "timeout" || err.code === "unavailable")) return unsure(making)
        stayed(making)
        throw err
      })
    }

    /** It surely did not leave: its word is free for what is in the form next. */
    function stayed(making, gone) {
      making.unsure = false
      note(gone ? null : making).catch(function () {})
    }

    /** The calendar is read before it is sent once more, under a new word. One that is there
        with other words than the form's is not this one: the person decides. */
    function lookFirst(making) {
      return isThere(invite, name).then(function (there) {
        if (!there) return leave(fresh())
        if (making.words === fresh().words) return made(T("It was there already: nothing was sent twice"))
        unsure(making, T("It is in your calendar already, without what you changed since. Change it there, or send this one too."))
      }, function (err) { unsure(making, T("It may be there already, and your calendar could not be read to see: {why}", { why: Cal.say(err) })) })
    }

    function fresh() {
      return { once: newWord(), title: invite.summary, start: invite.startTime, words: JSON.stringify([invite, account]) }
    }

    return kept().then(function (before) {
      var making = fresh()
      if (!before || before.title !== making.title || before.start !== making.start) return leave(making)
      if (before.unsure) doubt = before.once
      if (before.sure) return leave(making)
      // Corrected since: the board would take the word for the one before.
      if (before.unsure && before.words !== making.words) return lookFirst(before)
      making.once = before.once
      making.unsure = before.unsure
      if (!before.unsure) return leave(making)
      // One let go of in the app's menu would leave once more: it is looked for first.
      return recordOf(before.once, "declined").then(function (gone) { return gone ? lookFirst(before) : leave(making, true) })
    }).catch(function (err) {
      say(form, esc(err && err.code === "not_allowed"
        ? T("Your calendar is not connected to this app. The board says: {why}", { why: T.said(err.message || "") })
        : T("The invite was not sent: {why}", { why: Cal.say(err) })))
    })
  }

  /** The day in the person's own calendar, when it is one of Google. */
  Cal.calendarLink = function (day) {
    if (!Cal.prefs.accounts().length && !Cal.linksToGoogle()) return ""
    return "https://calendar.google.com/calendar/r/day/" + [day.getFullYear(), day.getMonth() + 1, day.getDate()].join("/")
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-look-there]")
    if (b) rev0.call("open", { url: b.getAttribute("data-look-there") }).catch(function (err) { kit.toast(Cal.say(err), { icon: "triangle-alert", ms: 6000 }) })
  })
})()
