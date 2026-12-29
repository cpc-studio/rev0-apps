// Helpers shared by the Calls page: the database, dates, ids and errors.
;(function () {
  "use strict"
  var C = (window.Calls = window.Calls || {})
  var kit = window.kit

  /** Rows as objects, whether the bridge answers arrays or objects. */
  C.rows = function (answer) {
    var a = answer || {}
    var cols = a.columns || []
    return (a.rows || []).map(function (row) {
      if (!Array.isArray(row)) return row
      var o = {}
      cols.forEach(function (c, i) { o[c] = row[i] })
      return o
    })
  }

  C.query = function (sql, params) {
    return rev0.call("db.query", { sql: sql, params: params || [] }).then(C.rows)
  }

  C.exec = function (sql, params) {
    return rev0.call("db.exec", { sql: sql, params: params || [] })
  }

  C.nowIso = function () {
    return new Date().toISOString().replace(/\.\d+Z$/, "Z")
  }

  C.letters = function (count, alphabet) {
    var abc = alphabet || "abcdefghijklmnopqrstuvwxyz"
    var out = ""
    var bytes = new Uint32Array(count)
    try { crypto.getRandomValues(bytes) } catch (e) {
      for (var j = 0; j < count; j++) bytes[j] = Math.floor(Math.random() * 4294967296)
    }
    for (var i = 0; i < count; i++) out += abc[bytes[i] % abc.length]
    return out
  }

  /** A room id from its title: lowercase letters, digits and hyphens, plus a short tail. */
  C.roomId = function (title) {
    var base = String(title || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    base = base.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "")
    return (base || "room") + "-" + C.letters(4, "abcdefghijklmnopqrstuvwxyz0123456789")
  }

  C.parseDate = function (s) {
    if (!s) return null
    var d = new Date(s)
    return isNaN(d.getTime()) ? null : d
  }

  /** A start time in words: "Today, 16:30", "Fri, Dec 18, 14:00". */
  C.when = function (s) {
    var d = C.parseDate(s)
    if (!d) return s ? String(s) : T("No time set")
    if (Math.abs(kit.daysFrom(d)) <= 1) return kit.day(d) + ", " + kit.time(d)
    return d.toLocaleDateString(T.locale, { weekday: "short", day: "numeric", month: "short" }) + ", " + kit.time(d)
  }

  /** The same for a narrow column: "16:30", "Fri 14:00", "Dec 10". */
  C.short = function (s) {
    var d = C.parseDate(s)
    if (!d) return ""
    var from = Math.abs(kit.daysFrom(d))
    if (from === 0) return kit.time(d)
    return from < 7 ? d.toLocaleDateString(T.locale, { weekday: "short" }) + " " + kit.time(d) : kit.day(d)
  }

  /** How far a start is: "Started 20 minutes ago", "Starts in 2 hours", "Tomorrow". */
  C.until = function (s) {
    var d = C.parseDate(s)
    if (!d) return ""
    var min = Math.round((d - Date.now()) / 60000)
    var size = Math.abs(min)
    var count = size < 60 ? size : Math.round(size / 60)
    var many = { n: count }
    if (size < 1) return T("Starting now")
    if (min < 0) {
      if (size < 60) return T(count === 1 ? "Started {n} minute ago" : "Started {n} minutes ago", many)
      return T(count === 1 ? "Started {n} hour ago" : "Started {n} hours ago", many)
    }
    var days = kit.daysFrom(d)
    if (days === 0) {
      if (size < 60) return T(count === 1 ? "Starts in {n} minute" : "Starts in {n} minutes", many)
      return T(count === 1 ? "Starts in {n} hour" : "Starts in {n} hours", many)
    }
    return days === 1 ? T("Tomorrow") : T("In {n} days", { n: days })
  }

  C.steps = function (text) {
    try {
      var v = JSON.parse(text || "[]")
      return Array.isArray(v) ? v.filter(function (s) { return s && typeof s.text === "string" }) : []
    } catch (e) {
      return []
    }
  }

  /** A failed call in plain words. */
  C.say = function (e, fallback) {
    var m = T.said(kit.why(e && e.message))
    if (e && e.code === "timeout") return T("The board took too long to answer. Try again in a moment.")
    if (e && e.code === "limit") return T("A daily limit of this app is spent: {why}", { why: m || T("try again tomorrow.") })
    return m ? (fallback ? T("{what}: {why}", { what: fallback, why: m }) : m) : fallback || T("Something went wrong. Try again.")
  }
})()
