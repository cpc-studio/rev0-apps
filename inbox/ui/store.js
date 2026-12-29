/* What the page knows of the mail kept here. It asks for the part it shows, a hundred lines at a
   time; the counts and the search are made in SQL over the view `line`, which says once which
   view a thread is in and whether it waits on you (migrations/005_whole_mail.sql). */
(function () {
  "use strict"

  var M = (window.Inbox = window.Inbox || {})
  var kit = window.kit
  var PAGE = 100
  var LATE = 45 * 60000 // three reads missed

  M.lines = [] // the lines shown, of the view and the search
  M.more = false // whether there are lines after them
  M.counts = {}
  M.places = [] // how far each account is read (`reading`)
  M.accounts = [] // the app's own sign ins: { id, account, signed_out }
  M.state = {}
  M.loads = 0 // how many times it was read: what stands on it is read again after
  M.loaded = false
  M.trouble = null // why the last load failed, with the lines of before still there
  M.thread = null // the open one

  /** The rows of a query, as objects. */
  M.rows = function (sql, params) {
    return rev0.call("db.query", { sql: sql, params: params || [] }).then(function (answer) {
      return (answer.rows || []).map(function (r) {
        var o = {}
        answer.columns.forEach(function (c, i) { o[c] = r[i] })
        return o
      })
    })
  }

  M.batch = function (statements) { return rev0.call("db.batch", { statements: statements }) }

  /* ---------- the list ---------- */

  var VIEWS = {
    focus: "open AND kind = 'focus'",
    signal: "open AND kind = 'signal'",
    noise: "open AND kind = 'noise'",
    later: "later",
    done: "done AND NOT later",
  }

  // The rows of a line, its own and the ones of your other accounts behind it, each with the mail
  // it had when it was read here: { id: last_in }.
  var HELD = "(SELECT json_group_object(b.id, b.last_in) FROM thread b WHERE b.id = line.id OR b.twin_of = line.id) AS held"
  function heldBy(id) { return "(SELECT b.id FROM thread b WHERE b.id = " + id + " OR b.twin_of = " + id + ")" }

  // What a line shows, no more: a thousand of them are one small answer.
  var LINE = "SELECT " + HELD + ", id, substr(subject, 1, 300) AS subject, substr(COALESCE(NULLIF(summary, ''), snippet), 1, 300) AS text, from_name, from_email, last_at, " +
    "fresh, done, later, due, remind_at, important, why, message_count, account, also, contact IS NOT NULL AS crm, " +
    "json_extract(contact, '$.fields.deal') AS deal, json_extract(contact, '$.fields.stage') AS stage, " +
    "(SELECT s.state FROM sent s WHERE s.thread_id IN " + heldBy("line.id") + " AND s.closed = 0 AND s.state IN ('failed', 'unsure', 'waiting') ORDER BY s.created_at DESC LIMIT 1) AS sending FROM line WHERE "

  /** The lines of `ask` ({ view, search }) after `last`, newest first. A search looks through all
      the mail kept, whichever view it is in, each of its words anywhere in a line, without
      accents; words in quotes stand together. */
  function page(ask, last, count) {
    var words = (ask.search.match(/"[^"]+"|[^\s"]+/g) || []).map(function (w) { return w.replace(/"/g, "") }).slice(0, 8)
    var params = words.slice()
    var where = words.length ? words.map(function (w, i) {
      return "instr(fold(subject || ' ' || from_name || ' ' || from_email || ' ' || snippet || ' ' || COALESCE(summary, '') || ' ' || account || ' ' || also || ' ' || people), (SELECT fold(?" + (i + 1) + "))) > 0"
    }).join(" AND ") : VIEWS[ask.view]
    if (last) {
      params.push(last.last_at, last.id)
      where += " AND (last_at < ?" + (params.length - 1) + " OR (last_at = ?" + (params.length - 1) + " AND id > ?" + params.length + "))"
    }
    return M.rows(LINE + where + " ORDER BY last_at DESC, id LIMIT " + (count + 1), params)
  }

  /** As many lines as are shown, or the first hundred, in answers of 500 at most. */
  function lines(ask, wanted) {
    var all = []
    function next() {
      var room = Math.min(500, wanted - all.length)
      return page(ask, all[all.length - 1], room).then(function (got) {
        var more = got.length > room
        all = all.concat(got.slice(0, room))
        return more && all.length < wanted ? next() : { lines: all, more: more }
      })
    }
    return next()
  }

  var COUNTS = "SELECT COUNT(*) AS total, SUM(waits) AS waits, SUM(waits AND kind = 'focus') AS focus, SUM(open AND fresh AND kind = 'signal') AS signal, " +
    "SUM(open AND fresh AND kind = 'noise') AS noise, SUM(later) AS later, SUM(done AND NOT later) AS done, MIN(NULLIF(last_at, '')) AS oldest, COUNT(DISTINCT NULLIF(account, '')) AS accounts FROM line"

  /* ---------- a load ---------- */

  // The line of a thread, also when it stands behind another one. `words` is the row whose answer
  // is being written: it stays where it was begun when another row comes in front.
  var FRONT = "(SELECT COALESCE(twin_of, id) FROM thread WHERE id = ?1)"
  function kept(column) { return "(SELECT b." + column + " FROM thread b WHERE (b.id = line.id OR b.twin_of = line.id) AND b.answer != '' ORDER BY b.twin_of IS NULL DESC LIMIT 1)" }
  var OPEN = "SELECT line.*, " + HELD + ", COALESCE(" + kept("id") + ", id) AS words, COALESCE(" + kept("answer") + ", '') AS answer FROM line WHERE id = " + FRONT

  var asked = null // what the list was last asked for
  var running = false
  var again = false
  var timer = null

  function read() {
    var ask = M.ask()
    var openId = M.openId
    var same = asked && asked.view === ask.view && asked.search === ask.search
    var wanted = same ? Math.max(PAGE, M.lines.length) : PAGE
    asked = ask
    return Promise.all([
      M.rows(COUNTS),
      M.rows("SELECT * FROM reading ORDER BY account"),
      M.rows("SELECT key, value FROM state"),
      lines(ask, wanted),
      M.openId ? M.rows(OPEN, [M.openId]) : [],
      M.rows("SELECT * FROM sent WHERE closed = 0 AND (thread_id IN " + heldBy(FRONT) + " OR state != 'sent') ORDER BY created_at DESC LIMIT 100", [M.openId || "-"]),
      rev0.call("settings.get", {}),
    ]).then(function (out) {
      // Something else was asked for meanwhile: that answer follows.
      if (M.ask().view !== ask.view || M.ask().search !== ask.search || M.openId !== openId) return true
      M.counts = out[0][0]
      M.places = out[1]
      M.state = {}
      out[2].forEach(function (r) { M.state[r.key] = r.value })
      // More lines came under them meanwhile: they are all read again, never fewer shown.
      if (same && M.lines.length > wanted) again = true
      else {
        M.lines = out[3].lines
        M.more = out[3].more
      }
      M.thread = out[4][0] || null
      if (M.thread) M.openId = M.thread.id
      M.sends = out[5]
      M.accounts = (out[6].sign_ins && out[6].sign_ins.google) || []
      M.connection = (out[6].connections && out[6].connections.mail) || ""
      M.loads += 1
      M.loaded = true
      M.trouble = null
      badge()
    }, function (e) {
      M.trouble = M.errText(e)
    }).then(function (old) { if (!old) M.draw() })
  }

  /** Loads what is shown. Asked again while it does, it does so once more after. */
  M.load = function () {
    clearTimeout(timer)
    timer = null
    if (running) {
      again = true
      return running
    }
    running = read().then(function () {
      running = false
      if (!again) return
      again = false
      return M.load()
    })
    return running
  }

  /** News of the rows: a burst of it is one load. A read this page asked for loads the list when
      it ends, so while it goes on a look now and then is enough. */
  M.soon = function () {
    if (!timer) timer = setTimeout(M.load, M.reading ? 1500 : 300)
  }

  var adding = false
  /** The next hundred lines, under the ones there. */
  M.further = function () {
    if (running) return running.then(M.further)
    if (adding || !M.more || !M.lines.length) return
    var ask = M.ask()
    adding = true
    return page(ask, M.lines[M.lines.length - 1], PAGE).then(function (got) {
      if (M.ask().view !== ask.view || M.ask().search !== ask.search) return
      M.more = got.length > PAGE
      M.lines = M.lines.concat(got.slice(0, PAGE))
    }, function (e) { M.trouble = M.errText(e) }).then(function () {
      adding = false
      M.draw()
    })
  }

  var shown = -1
  function badge() {
    var count = Math.min(M.counts.waits || 0, 9999)
    if (count === shown) return
    shown = count
    rev0.call("badge.set", { count: count }).catch(function () { shown = -1 })
  }

  /* ---------- what you do with a thread ---------- */

  /** Whether the row `id` is one of the line's. */
  M.holds = function (t, id) {
    if (!t.rows) t.rows = JSON.parse(t.held || "{}")
    return id === t.id || Object.prototype.hasOwnProperty.call(t.rows, id)
  }

  // The same conversation in your other account is the same thing to you. SHOWN is the mail each of
  // them had on the screen: one that came since still waits.
  var SHOWN = "(SELECT value FROM json_each(?1) WHERE key = thread.id)"

  function change(sql, t, params) {
    return rev0.call("db.exec", { sql: "UPDATE thread SET " + sql + " WHERE id IN (SELECT key FROM json_each(?1))", params: [t.held].concat(params || []) }).then(M.load)
  }

  /** Opened here: it no longer waits, until somebody writes again. Gmail is not told. */
  M.seen = function (t) {
    var now = new Date().toISOString()
    if (!t.fresh && !(t.due && (t.seen_at || "") < t.remind_at)) return Promise.resolve()
    t.fresh = 0
    return change("seen_for = " + SHOWN + ", seen_at = ?2", t, [now])
  }

  M.setDone = function (t, done) {
    var now = new Date().toISOString()
    if (!done) return change("done_for = NULL, done_at = NULL", t)
    return change("done_for = " + SHOWN + ", done_at = ?2, seen_for = " + SHOWN + ", seen_at = ?2, remind_at = NULL, reminded_at = NULL", t, [now])
  }

  /** Puts back what Done took: its reminder and whether it was new. */
  M.undoDone = function (t) {
    return change("done_for = NULL, done_at = NULL, remind_at = ?2, seen_for = CASE WHEN ?3 = 1 THEN NULL ELSE " + SHOWN + " END", t, [t.remind_at || null, t.fresh ? 1 : 0])
  }

  M.setReminder = function (t, at) {
    return change("remind_at = ?2, reminded_at = NULL, done_for = NULL, done_at = NULL", t, [at])
  }

  /* ---------- the reads ---------- */

  M.reading = false
  var goesOn = null
  var pressed = 0 // when this page last asked for a read
  var rest = 60000

  /** Whether an account has more to read by itself, and may ask for it today. */
  function unfinished(p) { return p.gap_query || (p.back_query && p.back_left !== 0) }
  function ai() { return !M.accounts.length && /^claude\.ai /i.test(M.connection || "") }
  function spent(p) { return ai() && p.calls >= 20 && p.calls_on === new Date().toISOString().slice(0, 10) }

  /** How the reads are going: { got, total, back, spent, late, at, whole }. */
  M.progress = function () {
    var open = M.places.filter(unfinished)
    var sum = function (name) { return open.reduce(function (n, p) { return n + (p[name] || 0) }, 0) }
    var at = M.state.last_read_at || null
    return {
      left: open.length > 0,
      older: open.length > 0 && open.every(function (p) { return p.older }),
      got: sum("got"),
      total: open.every(function (p) { return p.total }) ? sum("total") : null,
      spent: open.length > 0 && open.every(spent),
      at: at,
      late: !!at && Date.now() - kit.date(at) > LATE,
      cut: M.places.some(function (p) { return p.asked_at && Date.now() - kit.date(p.asked_at) > 60000 }),
      whole: M.places.length > 0 && M.places.every(function (p) { return p.whole }),
      oldest: M.places.map(function (p) { return p.oldest }).filter(Boolean).sort()[0] || null,
    }
  }

  /** Reads the mail now; `ask` is { more: true } to go on, { older: true } to go further back. */
  M.read = function (ask) {
    if (M.reading) return Promise.resolve()
    M.reading = ask && ask.more ? "more" : "now"
    pressed = Date.now()
    M.draw()
    return kit.job("refresh", ask || { now: true }).then(function () { return null }, function (e) { return e || {} }).then(function (e) {
      M.reading = false
      rest = e ? 5 * 60000 : 60000
      if (e && !(ask && ask.more)) kit.toast(T("Your mail could not be read: {why}", { why: M.errText(e) }), { icon: "triangle-alert", ms: 6000 })
      return M.load()
    })
  }

  /** How long ago the mail was last read, or asked for here. */
  function since() {
    var last = M.places.map(function (p) { return p.read_at }).filter(Boolean).sort().pop()
    return Date.now() - Math.max(pressed, last ? kit.date(last).getTime() : 0)
  }

  /* While there is more to read the page asks for run after run, a minute apart: that is what
     Gmail allows one person. Another window that does so too is heard by its time. */
  M.goOn = function () {
    var p = M.progress()
    if (goesOn || M.reading || !p.left || p.spent || document.hidden) return
    goesOn = setTimeout(function () {
      goesOn = null
      if (since() < rest - 5000) return M.goOn()
      M.read({ more: true })
    }, Math.max(1000, rest - since()))
  }
})()
