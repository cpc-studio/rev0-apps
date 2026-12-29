/* What the page knows of the list. The counts of the views and the search are made in SQL over
   every line; the lines themselves come a part at a time, for one answer of the board holds 1 MB
   and 5,000 rows. What you decide is written here too, one after the other. */
(function () {
  "use strict"

  var H = (window.Home = window.Home || {})
  var kit = window.kit
  var PART = 200

  H.items = [] // the lines read, of the view and the search
  H.all = 0 // how many the view and the search hold
  H.counts = [] // [{ st, source, lane, n }]: every line there is
  H.meta = {} // what the last read of the apps left (`state`)
  H.trouble = null // why the list on the screen could not be read again
  H.loaded = null // what the list was read for: { view, search }

  H.rows = function (sql, params) {
    return rev0.call("db.query", { sql: sql, params: params || [] }).then(function (answer) {
      return (answer.rows || []).map(function (r) {
        var o = {}
        answer.columns.forEach(function (c, i) { o[c] = r[i] })
        return o
      })
    })
  }

  /* ---------- what is asked ---------- */

  // ?1 is now: a reminder whose time came is open again.
  var LINES = "(SELECT i.*, t.state AS state, t.until AS until, t.decided_at AS decided_at, " +
    "CASE WHEN t.state = 'done' THEN 'done' WHEN t.state = 'later' AND t.until > ?1 THEN 'later' ELSE 'open' END AS st, " +
    "fold(i.title || ' ' || i.who || ' ' || i.snippet || ' ' || coalesce(i.email, '')) AS said " +
    "FROM item i LEFT JOIN triage t ON t.id = i.id)"
  var ORDER = " ORDER BY CASE lane WHEN 'today' THEN 0 ELSE 1 END, coalesce(since, at) DESC, id LIMIT "

  var TWO = " 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 "
  /* The digits a typed number ends with, without its country and its leading 0, so it finds every
     way to write it; "" for fewer than four and for what is no number (the rule of the board's own
     search). */
  function digits(text) {
    text = text.trim().replace(/\(0\)/g, "")
    var all = text.replace(/\D/g, "")
    if (all.length < 4 || !/^[\d\s\u00a0\u202f().\/+-]+$/.test(text)) return ""
    var abroad = /^00/.test(all) ? all.slice(2) : text.charAt(0) === "+" || (all.length > 10 && all.charAt(0) !== "0") ? all : ""
    var own = abroad ? abroad.slice(/^[17]/.test(abroad) ? 1 : TWO.indexOf(" " + abroad.slice(0, 2) + " ") >= 0 ? 2 : 3) : all
    own = own.replace(/^0/, "")
    return own.length < 4 ? abroad || all : own
  }

  // What people write between the digits of a number, by its sign's number.
  var BARE = [32, 160, 8239, 45, 46, 47, 40, 41, 43].reduce(function (sql, c) { return "replace(" + sql + ", char(" + c + "), '')" }, "title || 'x' || who || 'x' || snippet")

  /** The view and the search as SQL: every word anywhere in a line, or the number that was typed. */
  function where(ask, params) {
    var view = "st = 'open'"
    if (ask.view === "later" || ask.view === "done") view = "st = '" + ask.view + "'"
    else if (ask.view !== "needs") {
      params.push(ask.view)
      view += " AND source = ?" + params.length
    }
    var words = ask.search.split(/\s+/).filter(Boolean).slice(0, 8)
    if (!words.length) return " WHERE " + view
    var found = words.map(function (word) {
      params.push(word)
      return "instr(said, (SELECT fold(?" + params.length + "))) > 0"
    }).join(" AND ")
    var number = digits(ask.search)
    if (number) {
      params.push(number)
      found = "(" + found + ") OR instr(" + BARE + ", ?" + params.length + ") > 0"
    }
    return " WHERE " + view + " AND (" + found + ")"
  }

  /** `count` lines of the view after the first `from`, asked in parts. */
  function part(ask, from, count) {
    var asks = []
    for (var at = from; at < from + count; at += PART) {
      var params = [new Date().toISOString()]
      var sql = "SELECT * FROM " + LINES + where(ask, params) + ORDER + Math.min(PART, from + count - at) + " OFFSET " + at
      asks.push(H.rows(sql, params))
    }
    return Promise.all(asks).then(function (parts) { return Array.prototype.concat.apply([], parts) })
  }

  /* ---------- a load ---------- */

  var running = null
  var again = false
  var decisions = 0 // taken on this page: an answer asked for before one of them is an old one
  var writing = Promise.resolve()

  function same(a, b) { return !!a && a.view === b.view && a.search === b.search }

  function read() {
    var ask = H.ask()
    var wanted = same(H.loaded, ask) ? Math.max(PART, H.items.length) : PART
    var taken
    // What was decided is written first, so the counts and the list know of it.
    return writing.then(function () {
      taken = decisions
      var now = new Date().toISOString()
      var held = [now]
      return Promise.all([
        H.rows("SELECT st, source, lane, COUNT(*) AS n FROM " + LINES + " GROUP BY st, source, lane", [now]),
        H.rows("SELECT COUNT(*) AS n FROM " + LINES + where(ask, held), held),
        part(ask, 0, wanted),
        H.rows("SELECT key, value FROM state"),
      ])
    }).then(function (out) {
      // Something else was asked for, or decided, meanwhile: the next answer knows it.
      if (taken !== decisions || !same(ask, H.ask())) return void (again = true)
      H.counts = out[0]
      H.all = out[1][0].n
      H.items = out[2]
      H.meta = {}
      out[3].forEach(function (r) { H.meta[r.key] = r.value })
      H.loaded = ask
      H.trouble = null
      badge()
      H.draw()
    }, function (e) {
      H.trouble = e
      if (same(ask, H.ask())) H.draw()
      else again = true
    })
  }

  /** Reads what is shown. Asked again while it does, it does so once more after. */
  H.load = function () {
    if (running) {
      again = true
      return running
    }
    running = read().then(function () {
      running = null
      if (!again) return
      again = false
      return H.load()
    })
    return running
  }

  /** The next part, under the lines there are. */
  H.further = function () {
    if (running) return running.then(H.further)
    if (H.items.length >= H.all) return Promise.resolve()
    var ask = H.loaded
    var taken = decisions
    running = writing.then(function () { return part(ask, H.items.length, PART) }).then(function (next) {
      if (taken !== decisions || !same(ask, H.ask())) return void (again = true)
      var there = {}
      H.items.forEach(function (it) { there[it.id] = true })
      var fresh = next.filter(function (it) { return !there[it.id] })
      H.items = H.items.concat(fresh)
      // The list moved since its first lines were read: they are read again too.
      if (fresh.length < next.length) again = true
      if (!next.length) H.all = H.items.length
      H.draw()
    }, function (e) {
      H.trouble = e
      H.draw()
    }).then(function () {
      running = null
      if (again) return H.load()
    })
    return running
  }

  /* ---------- the counts ---------- */

  /** How many lines are in a state, of a source or a lane when it is named. */
  H.count = function (st, source, lane) {
    return H.counts.reduce(function (n, c) { return n + (c.st === st && (!source || c.source === source) && (!lane || c.lane === lane) ? c.n : 0) }, 0)
  }

  /** One line more, or less, in the state it is in. */
  function counted(it, by) {
    var st = H.stateOf(it)
    var has = H.counts.filter(function (c) { return c.st === st && c.source === it.source && c.lane === it.lane })[0]
    if (has) has.n += by
    else H.counts.push({ st: st, source: it.source, lane: it.lane, n: by })
  }

  var told = null
  function badge() {
    var today = H.count("open", "", "today")
    if (today === told) return
    told = today
    rev0.call("badge.set", { count: today }).catch(function () { told = null })
  }

  /* ---------- what you decide ---------- */

  /** open, later (reminded, not back yet) or done. */
  H.stateOf = function (it) {
    if (it.state === "done") return "done"
    if (it.state === "later" && it.until && Date.parse(it.until) > Date.now()) return "later"
    return "open"
  }

  function put(it, now) {
    counted(it, -1)
    Object.assign(it, now)
    counted(it, 1)
    H.items = H.items.filter(function (x) { return x !== it })
    badge()
  }

  /** `it` is done, reminded or back in the list: it leaves the view at once, and is written one
      after the other, so an Undo is never kept before what it undoes. A decision that could not be
      kept is taken back, and fails. */
  H.keep = function (it, state, until) {
    var was = { state: it.state, until: it.until, decided_at: it.decided_at }
    var at = H.items.indexOf(it)
    var now = new Date().toISOString()
    decisions++
    put(it, { state: state, until: until || null, decided_at: now })
    if (at >= 0) H.all--
    var write = function () {
      return rev0.call("db.exec", state
        ? { sql: "INSERT INTO triage (id, state, until, decided_at, seen) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO UPDATE SET " +
          "state = excluded.state, until = excluded.until, decided_at = excluded.decided_at, seen = excluded.seen",
          params: [it.id, state, until || null, now, H.sinceOf(it) || null] }
        : { sql: "DELETE FROM triage WHERE id = ?1", params: [it.id] })
    }
    var kept = writing.then(write)
    writing = kept.catch(function () {})
    return kept.then(function () { H.load() }, function (e) {
      decisions++
      put(it, was)
      if (at >= 0) {
        H.items.splice(Math.min(at, H.items.length), 0, it)
        H.all++
      }
      H.load()
      throw e
    })
  }

  /** Since when it waits, as its app says it; an app that does not say gives `at` alone. */
  H.sinceOf = function (it) { return it.since || it.at }

  /** "200 of 5,003" and the press for the next part, which comes by itself near its end. */
  H.more = function () {
    var left = H.all - H.items.length
    if (left <= 0) return ""
    return '<div class="foot"><span class="quiet num">' + kit.esc(T("{shown} of {all}", { shown: kit.number(H.items.length), all: kit.number(H.all) })) + "</span>" +
      kit.button({ label: T("Show {n} more", { n: kit.number(Math.min(PART, left)) }), kind: "ghost", size: "sm", attrs: { "data-more": true } }) + "</div>"
  }

  var ends = window.IntersectionObserver && new IntersectionObserver(function (seen) {
    if (!seen.some(function (e) { return e.isIntersecting })) return
    ends.disconnect()
    H.further()
  }, { rootMargin: "600px" })
  H.watchEnd = function (foot) {
    if (!ends) return
    ends.disconnect()
    if (foot) ends.observe(foot)
  }
})()
