/* Calendar app: the month, what is next, the days and their hours, as HTML. Uses window.Cal. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var kit = window.kit
  var esc = kit.esc
  var HOUR = 62
  // The least height of an event on the hours: its title on one line.
  var MIN_SLOT = 23
  Cal.HOUR = HOUR

  Cal.tone = function (event) {
    return Cal.people.on && !Cal.people.contact(event) ? "k3" : "accent"
  }

  function eventsOn(events, key) {
    return events.filter(function (e) { return Cal.isOn(e, key) })
  }

  function weekday(d, style) { return d.toLocaleDateString(T.locale, { weekday: style }) }

  /* ---------- beside the days ---------- */

  function month(state) {
    var first = new Date(state.day.getFullYear(), state.day.getMonth(), 1)
    var from = Cal.weekStart(first, Cal.prefs.sundayFirst())
    var today = Cal.dayKey(new Date())
    var shown = state.days.map(Cal.dayKey)
    var html = ""
    for (var w = 0; w < 7; w++) html += "<b>" + esc(weekday(Cal.addDays(from, w), "narrow")) + "</b>"
    for (var i = 0; i < 42; i++) {
      var d = Cal.addDays(from, i)
      if (i % 7 === 0 && i > 27 && d.getMonth() !== first.getMonth()) break
      var key = Cal.dayKey(d)
      var cls = [
        d.getMonth() === first.getMonth() ? "" : "out",
        shown.indexOf(key) === -1 ? "" : "in-view",
        key === today ? "to" : "",
      ].filter(Boolean).join(" ")
      html += '<button type="button" class="' + cls + '" data-go="' + key + '" title="' + esc(Cal.fmtDay(d, true)) + '"><span>' + d.getDate() + "</span></button>"
    }
    return '<section class="col g4">' + monthHead(state) + '<div class="mini">' + html + "</div></section>"
  }

  /** The month's name with the steps before and after; Today shows once today is out of sight. */
  function monthHead(state) {
    var here = state.days.some(function (d) { return Cal.sameDay(d, new Date()) })
    var step = function (icon, title, by) { return kit.button({ icon: icon, kind: "ghost", size: "sm", title: title, attrs: { "data-step": by } }) }
    return '<div class="row mhead"><span class="m sp">' + esc(state.day.toLocaleDateString(T.locale, { month: here ? "long" : "short", year: "numeric" })) + "</span>" +
      (here ? "" : kit.button({ label: T("Today"), kind: "ghost", size: "sm", attrs: { "data-today": true } })) +
      step("chevron-left", T("Before"), -1) + step("chevron-right", T("After"), 1) + "</div>"
  }

  /** When the calendar was last read; a press reads it now. */
  function lastRead(state) {
    return '<button type="button" class="view vadd' + (state.reading ? " spin" : "") + '" data-refresh title="' + esc(state.readSaid || "") + '"' + (state.reading ? " disabled" : "") + ">" +
      kit.icon("refresh-cw") + "<span>" + esc(state.reading ? T("Reading...") : state.lastOk ? T("Last read: {when}", { when: kit.when(state.lastOk) }) : T("Read now")) + "</span></button>"
  }

  function next(event) {
    if (!event) return ""
    var now = new Date()
    var at = event.start <= now ? T("Now, until {time}", { time: kit.time(event.end) }) : kit.day(event.start) + ", " + kit.time(event.start)
    var who = Cal.people.contact(event)
    return '<section><h2 class="lab">' + T("Next up") + '</h2><button type="button" class="card press" data-event="' + esc(event.id) + '">' +
      '<span class="b">' + esc(event.title) + '</span><span class="quiet">' + esc(at) + "</span>" +
      (who ? '<span class="row">' + kit.avatar(who.title) + "<span>" + esc(who.title) + "</span></span>" : "") + "</button></section>"
  }

  /** The accounts of the events shown: a meeting that is in two names both. */
  function accountsOf(state) {
    var list = []
    state.events.forEach(function (e) {
      e.account.split(", ").forEach(function (a) { if (a && list.indexOf(a) === -1) list.push(a) })
    })
    return list
  }

  function legend() {
    if (!Cal.people.on) return ""
    return '<section class="col g8"><h2 class="lab">' + T("Shown as") + '</h2><div class="row">' + kit.dot("accent", "sq") +
      T("With a CRM contact") + '</div><div class="row">' + kit.dot("k3", "sq") + T("Everything else") + "</div></section>"
  }

  function accountsList(state) {
    var accts = accountsOf(state)
    if (accts.length < 2) return ""
    return '<section class="col g8"><h2 class="lab">' + T("Accounts") + "</h2>" +
      accts.map(function (a) { return '<div class="row"><span class="quiet">' + esc(a) + "</span></div>" }).join("") + "</section>"
  }

  /** What is beside the days, part by part (Cal.put). */
  Cal.nearParts = function (state) {
    return [["month", month(state)], ["next", next(state.next)], ["zones", Cal.zones.render(state)], ["legend", legend()], ["accounts", accountsList(state)], ["read", lastRead(state)]]
  }

  /** The week as seven buttons over the one day a phone shows. */
  Cal.renderStrip = function (state) {
    var today = Cal.dayKey(new Date())
    var html = ""
    for (var i = 0; i < 7; i++) {
      var d = Cal.addDays(state.weekStart, i)
      var key = Cal.dayKey(d)
      html += '<button type="button" data-go="' + key + '"' + (key === today ? ' class="to"' : "") +
        ' aria-pressed="' + Cal.sameDay(d, state.day) + '" aria-label="' + esc(Cal.fmtDay(d, true)) + '">' + esc(weekday(d, "narrow")) +
        "<b>" + d.getDate() + "</b><i" + (eventsOn(state.events, key).length ? "" : ' class="no"') + "></i></button>"
    }
    return '<div class="strip">' + html + "</div>"
  }

  /* ---------- the days ---------- */

  /** A day with meetings side by side is wider; an empty weekend day is narrower. */
  function width(d, timed) {
    var most = timed.reduce(function (n, p) { return Math.max(n, p.cols) }, 1)
    if (most > 1) return Math.min(1 + 0.9 * (most - 1), 2.8)
    return !timed.length && (d.getDay() === 0 || d.getDay() === 6) ? 0.72 : 1
  }

  function data(e, state) {
    return ' data-item data-event="' + esc(e.id) + '" data-beside="/events/' + esc(encodeURIComponent(e.id)) + '" aria-current="' + (state.selected === e.id) + '" style="--c:' + kit.color(Cal.tone(e)) + ";"
  }

  /** What a quiet event says of itself, beside its title. */
  Cal.quietText = function (e) {
    return e.answer === "declined" ? T("You declined it") : e.free ? T("Marked as free time") : ""
  }

  function look(e) {
    return (e.clash ? " is-clash" : "") + (Cal.isQuiet(e) ? " soft" : "") + (e.answer === "declined" ? " no" : "")
  }

  /** One day's part of an event on the hours (Cal.layoutDay). */
  function block(p, state) {
    var e = p.event
    var height = Math.max(((p.to - p.from) / 60) * HOUR - 2, MIN_SLOT)
    var top = Math.min((p.from / 60) * HOUR + 1, 24 * HOUR - height)
    var part = 100 / p.cols
    var time = T("{start} to {end}", { start: kit.time(e.start), end: kit.time(e.end) })
    var one = height < 40
    var lines = Math.max(1, Math.floor((height - 8) / (state.days.length === 1 ? 18 : 15)))
    var said = [e.title + ", " + time + (e.account ? " (" + e.account + ")" : ""), Cal.quietText(e),
      e.clash ? T("Clashes with {events}", { events: e.clashWith.join(", ") }) : ""].filter(Boolean).join(". ")
    var many = accountsOf(state).length > 1
    return '<button type="button" class="ev' + (one ? " sh" : "") + look(e) + '" title="' + esc(said) + '"' +
      data(e, state) + "top:" + top + "px;height:" + height + "px;left:calc(" + p.col * part + "% + 2px);width:calc(" + part + "% - 4px);--lines:" + lines + '">' +
      "<b>" + esc(e.title) + "</b><span>" + esc(one || state.days.length > 1 ? kit.time(e.start) : time) + "</span>" +
      (e.location && !one ? "<span>" + esc(e.location) + "</span>" : "") +
      (many && e.account && !one ? '<span class="quiet">' + esc(e.account) + "</span>" : "") +
      (e.clash ? '<i class="cl">' + kit.icon("triangle-alert") + "</i>" : "") + "</button>"
  }

  function head(d, state) {
    var key = Cal.dayKey(d)
    var n = state.clashes[key]
    return '<button type="button" class="' + (Cal.sameDay(d, new Date()) ? "to" : "") + '" data-day="' + key + '" title="' + T("Open this day") + '">' +
      esc(weekday(d, "short")) + "<b>" + d.getDate() + "</b>" +
      (n ? '<i class="warn-text" title="' + T(n === 1 ? "{n} clash" : "{n} clashes", { n: n }) + '">' + kit.icon("triangle-alert") + "</i>" : "") + "</button>"
  }

  /** The events of a whole day and more, over the hours, each across its days. */
  function allDay(state) {
    var keys = state.days.map(Cal.dayKey)
    var bars = state.events.filter(function (e) { return e.over }).map(function (e) {
      var on = keys.map(function (k, i) { return Cal.isOn(e, k) ? i : -1 }).filter(function (i) { return i !== -1 })
      if (!on.length) return ""
      return '<button type="button" class="bar-ev' + look(e) + '" title="' + esc([e.title + ", " + Cal.whenText(e), Cal.quietText(e)].filter(Boolean).join(". ")) + '"' + data(e, state) +
        "grid-column:" + (on[0] + 2) + " / " + (on[on.length - 1] + 3) + '">' + esc(e.title) + "</button>"
    }).join("")
    return bars ? '<div class="allday"><span class="lab">' + T("All day") + "</span>" + bars + "</div>" : ""
  }

  /** Your hours, and beside them those of each zone picked (zones.js). */
  function hours(state) {
    var html = ""
    var left = Cal.zones.gutter() - 52
    for (var h = 1; h < 24; h++) {
      var label = kit.time(new Date(2026, 0, 5, h))
      html += Cal.zones.hours(state.days[0], h) + '<span class="hl" style="top:' + (h * HOUR - 6) + "px;left:" + left + 'px">' + esc(label) + "</span>"
    }
    return html
  }

  /** A line across today, where the day is now. */
  function nowLine(d) {
    var now = new Date()
    if (!Cal.sameDay(d, now)) return ""
    return '<i class="now" style="top:' + (Cal.minutesOn(now, Cal.startOfDay(now)) / 60) * HOUR + 'px" aria-hidden="true"></i>'
  }

  /** The word over the hours: days that were not read, with their button, or nothing planned.
      None before the page knows its events. */
  function word(state) {
    if (!state.loaded) return ""
    var one = state.days.length === 1
    var missing = Cal.days.unread(state.days).length
    var text = ""
    var action = ""
    if (!state.lastOk) text = T("Your calendar has not been read yet")
    else if (missing) {
      text = Cal.days.busy() ? T(missing === 1 ? "Reading this day..." : "Reading these days...")
        : missing < state.days.length ? T(missing === 1 ? "{n} day here is not read yet" : "{n} days here are not read yet", { n: missing })
        : T(one ? "This day is not read yet" : "These days are not read yet")
      if (!Cal.days.busy()) action = kit.button({ label: T(missing === 1 ? "Read it" : "Read them"), size: "sm", attrs: { "data-look": true } })
    } else {
      var keys = state.days.map(Cal.dayKey)
      if (state.events.some(function (e) { return keys.some(function (k) { return Cal.isOn(e, k) }) })) return ""
      text = T(one ? "Nothing planned on this day" : "Nothing planned this week")
    }
    return '<div class="free" role="status"><p class="pill line">' + esc(text) + action + "</p></div>"
  }

  Cal.renderGrid = function (state) {
    var columns = []
    var missing = state.loaded ? Cal.days.unread(state.days) : []
    var body = state.days.map(function (d) {
      var key = Cal.dayKey(d)
      var parts = Cal.layoutDay(eventsOn(state.events, key).filter(function (e) { return !e.over }), d, ((MIN_SLOT + 2) / HOUR) * 60)
      var unread = missing.indexOf(key) !== -1
      columns.push("minmax(0," + (state.days.length === 1 ? 1 : width(d, parts)) + "fr)")
      return '<div class="dcol' + (unread ? " unread" : "") + '"' + (unread ? ' title="' + esc(T("This day is not read yet")) + '"' : "") + ">" +
        parts.map(function (p) { return block(p, state) }).join("") + nowLine(d) + "</div>"
    }).join("")
    return '<div class="grid"' + (state.loaded ? "" : ' aria-busy="true"') + ' style="--gut:' + Cal.zones.gutter() + "px;--cols:" + columns.join(" ") + '"><div class="heads">' + Cal.zones.heads() +
      state.days.map(function (d) { return head(d, state) }).join("") + "</div>" + allDay(state) + word(state) +
      '<div class="hours"><div class="hgrid" style="height:' + 24 * HOUR + 'px">' + hours(state) + "<span></span>" + body + "</div></div></div>"
  }
})()
