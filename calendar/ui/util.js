/* Calendar app: dates, rows to events, clashes and the day layout. Sets window.Cal. */
;(function () {
  "use strict"
  var Cal = (window.Cal = window.Cal || {})

  function pad(n) {
    return (n < 10 ? "0" : "") + n
  }
  Cal.pad = pad

  Cal.dayKey = function (d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
  }

  Cal.parseDay = function (key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ""))
    if (!m) return null
    var d = new Date(+m[1], +m[2] - 1, +m[3])
    return isNaN(d.getTime()) ? null : d
  }

  /** A date time (with or without offset) or a bare date, as a local Date. */
  Cal.parseWhen = function (text) {
    var s = String(text || "")
    if (!s) return null
    if (s.length <= 10) return Cal.parseDay(s)
    var d = new Date(s)
    return isNaN(d.getTime()) ? null : d
  }

  Cal.startOfDay = function (d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate())
  }

  Cal.addDays = function (d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
  }

  Cal.weekStart = function (d, sundayFirst) {
    var s = sundayFirst ? 0 : 1
    var back = (d.getDay() - s + 7) % 7
    return Cal.addDays(Cal.startOfDay(d), -back)
  }

  /** "December 2026"; the two months of a week that has both, "Nov to Dec 2026". */
  Cal.fmtMonth = function (a, b) {
    var year = " " + b.getFullYear()
    if (a.getMonth() === b.getMonth()) return b.toLocaleDateString(T.locale, { month: "long" }) + year
    var short = function (d) { return d.toLocaleDateString(T.locale, { month: "short" }) }
    return T("{first} to {last}", { first: short(a), last: short(b) }) + year
  }

  Cal.sameDay = function (a, b) {
    return Cal.dayKey(a) === Cal.dayKey(b)
  }

  Cal.fmtDay = function (d, long) {
    return d.toLocaleDateString(T.locale, long
      ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
      : { weekday: "short", day: "numeric", month: "short" })
  }

  /** A short stable hash of a text (FNV 1a, 32 bits) in base 36. */
  Cal.hash = function (text) {
    var h = 0x811c9dc5
    var s = String(text)
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
    return h.toString(36)
  }

  /** The first moment of the day after. */
  function nextDay(d) { return Cal.addDays(d, 1) }

  /** The minutes since midnight that a clock on the wall shows, on the day `day`: 0 before it
      and 1440 after it. The day the clocks change has 24 hours on the wall too. */
  Cal.minutesOn = function (at, day) {
    if (at <= day) return 0
    if (at >= nextDay(day)) return 1440
    return at.getHours() * 60 + at.getMinutes()
  }

  /** Whether the event is on the day `key`; one that ends at midnight is not on the day after. */
  Cal.isOn = function (e, key) { return key >= e.first && key <= e.last }

  function guestsOf(text) {
    try {
      var list = JSON.parse(text || "[]")
      return Array.isArray(list) ? list.filter(function (a) { return a && (a.email || a.name) }) : []
    } catch (e) {
      return []
    }
  }

  /** A row of the meeting view (by column name) as the page's event. */
  Cal.toEvent = function (r) {
    var allDay = Number(r.all_day) === 1 || String(r.start_at || "").length <= 10
    var start = Cal.parseWhen(r.start_at)
    var end = Cal.parseWhen(r.end_at) || start
    if (!start) return null
    if (end < start) end = start
    return {
      id: String(r.id),
      title: r.title || T("(no title)"),
      start: start,
      end: end,
      allDay: allDay,
      // Over the hours, in a line across its days: a whole day, or a day's time and more.
      over: allDay || end - start >= 24 * 3600000,
      first: Cal.dayKey(start),
      last: Cal.dayKey(end > start ? new Date(end - 1) : start),
      location: r.location || "",
      description: r.description || "",
      attendees: guestsOf(r.attendees),
      organizer: r.organizer || "",
      url: r.url || "",
      account: r.account || "",
      answer: r.answer || "",
      free: Number(r.free) === 1,
      clash: false,
      clashWith: [],
    }
  }

  /** One the person declined, or that does not take their time: shown quietly, in nobody's way. */
  Cal.isQuiet = function (e) { return e.free || e.answer === "declined" }

  /** Marks events that overlap in time (not all day); answers the clash count per day key. */
  Cal.markClashes = function (events) {
    var timed = events.filter(function (e) { return !e.allDay && !Cal.isQuiet(e) }).sort(function (a, b) { return a.start - b.start })
    var perDay = {}
    events.forEach(function (e) { e.clash = false; e.clashWith = [] })
    timed.forEach(function (a, i) {
      for (var j = i + 1; j < timed.length && timed[j].start < a.end; j++) {
        var b = timed[j]
        if (a.start >= b.end) continue
        a.clash = b.clash = true
        a.clashWith.push(b.title)
        b.clashWith.push(a.title)
        // On the day they meet: the start of the later one.
        var key = Cal.dayKey(b.start)
        perDay[key] = (perDay[key] || 0) + 1
      }
    })
    return perDay
  }

  /** What a day's hours show of its timed events: { event, from, to } in minutes on the wall,
      one that passes midnight in part on each of its days, with col and cols for its group of
      overlaps. A part takes at least `least` minutes, so short ones never cover each other. */
  Cal.layoutDay = function (events, day, least) {
    var list = events.map(function (e) {
      return { event: e, from: Cal.minutesOn(e.start, day), to: Cal.minutesOn(e.end, day), col: 0, cols: 1 }
    }).sort(function (a, b) { return a.from - b.from || b.to - a.to })
    function until(p) { return Math.max(p.to, p.from + least) }
    var group = []
    var groupEnd = -1
    function close() {
      var cols = group.reduce(function (n, p) { return Math.max(n, p.col + 1) }, 0)
      group.forEach(function (p) { p.cols = cols })
      group = []
    }
    list.forEach(function (p) {
      if (p.from >= groupEnd) close()
      var used = {}
      group.forEach(function (g) { if (until(g) > p.from) used[g.col] = 1 })
      while (used[p.col]) p.col++
      group.push(p)
      groupEnd = Math.max(groupEnd, until(p))
    })
    close()
    return list
  }

  /* ---------- drawing again ---------- */

  /** What finds the button again that has the focus, once its part was drawn anew. */
  function nameOf(el) {
    if (el.id) return "#" + el.id
    var names = Array.prototype.filter.call(el.attributes, function (a) { return /^data-/.test(a.name) })
    return names.map(function (a) { return "[" + a.name + '="' + String(a.value).replace(/["\\]/g, "\\$&") + '"]' }).join("")
  }

  /** Draws `parts`, each [name, HTML or a node], into `box`. A part that says the same stays as
      it is, with the words somebody types there; the focus goes back to where it was. */
  Cal.put = function (box, parts) {
    var before = box.parts || {}
    var held = document.activeElement
    var name = held && held !== box && box.contains(held) ? nameOf(held) : ""
    var now = (box.parts = {})
    parts.forEach(function (p) {
      var was = before[p[0]]
      var same = was && was.said === p[1]
      now[p[0]] = same ? was : { said: p[1], node: typeof p[1] === "string" ? window.kit.node(p[1]) : p[1] }
    })
    Object.keys(before).forEach(function (key) {
      if (before[key].node && (!now[key] || now[key].node !== before[key].node)) before[key].node.remove()
    })
    var at = box.firstChild
    parts.forEach(function (p) {
      var node = now[p[0]].node
      if (!node) return
      if (node === at) at = at.nextSibling
      else box.insertBefore(node, at)
    })
    if (name && !held.isConnected) {
      var again = box.querySelector(name)
      if (again) again.focus({ preventScroll: true })
    }
  }

  /** The event's time, in words. */
  Cal.whenText = function (e) {
    if (e.allDay) {
      var last = e.end > e.start ? Cal.addDays(e.end, -1) : e.start
      if (last < e.start || Cal.sameDay(last, e.start)) return T("{day}, all day", { day: Cal.fmtDay(e.start, true) })
      return T("{from} to {to}, all day", { from: Cal.fmtDay(e.start, true), to: Cal.fmtDay(last, true) })
    }
    var end = (Cal.sameDay(e.start, e.end) ? "" : Cal.fmtDay(e.end, false) + " ") + window.kit.time(e.end)
    return T("{day}, {from} to {to}", { day: Cal.fmtDay(e.start, true), from: window.kit.time(e.start), to: end })
  }

  /** An error from the bridge, or what an account was refused with, in plain words. */
  Cal.say = function (err) {
    var why = window.kit.why(err)
    if (!why) return T("Something went wrong.")
    if (err.code === "not_allowed") return T("Not allowed: {why}", { why: T.said(why) })
    // A service that was late is said by the kit already.
    if (err.code === "timeout" && why === err.message) return T("It took too long: {why}", { why: T.said(why) })
    return T.said(why)
  }
})()
