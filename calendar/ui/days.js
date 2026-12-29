/* Calendar app: which days were read, for which accounts, and reading the ones on the screen
   that were not. The sync keeps the spans it read (days_read) and the accounts it read them
   for. A day is read when every account that answers was read for it. Uses window.Cal. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var HOUR = 3600000
  // A look at the same week is not begun again by itself for so long.
  var REST = 5 * 60000

  var spans = []
  var accounts = null
  var failed = []
  var looking = null
  var looked = {}

  function listOf(text) {
    try {
      var list = JSON.parse(text || "null")
      return Array.isArray(list) ? list : null
    } catch (e) {
      return null
    }
  }

  /** Whether every account that answers was read from `from` to `to`, since `since`. */
  function covered(from, to, since) {
    if (!accounts) return false
    return accounts.every(function (account) {
      if (failed.some(function (f) { return f.account === account })) return true
      var at = from
      spans.forEach(function (s) {
        if (s.account === account && s.began >= since && s.starts <= at) at = Math.max(at, s.ends)
      })
      return at >= to
    })
  }

  var days = (Cal.days = {
    /** What the app's rows say: days_read by its start, and the state's words. */
    set: function (rows, state) {
      spans = rows
      accounts = listOf(state.accounts)
      failed = listOf(state.failed) || []
    },
    /** The accounts that the last read could not read: { account, why }. */
    failed: function () { return failed },
    /** The keys of the days that were never read. */
    unread: function (list) {
      return list.filter(function (d) { return !covered(+d, +Cal.addDays(d, 1), "") }).map(Cal.dayKey)
    },
    busy: function () { return !!looking },
  })

  /** Reads the days from `from` to `to` now, after the read that is under way. Answers what
      it came to. */
  days.look = function (from, to) {
    if (looking) return new Promise(function (go) {
      // The read under way is nobody's press, and what the form sends after this one is.
      var next = rev0.carry(function () { go(days.look(from, to)) })
      looking.then(next, next)
    })
    looked[+from] = Date.now()
    var end = function () { looking = null }
    looking = window.kit.job("read-days", { from: +from, to: +to, only: true })
    looking.then(end, end)
    return looking
  }

  /** What was read of the days from `from` to `to` is old by now: whoever looks at them next
      reads them again, also on a page that opens later. */
  days.old = function (from, to) {
    return rev0.call("db.exec", { sql: "UPDATE days_read SET began = '' WHERE starts < ? AND ends > ?", params: [+to, +from] })
  }

  /** The same by itself, for the week on the screen: when it was never read or long ago (an
      hour; six for a connection, whose reads cost more). Null when there is no need. */
  days.watch = function (from, to) {
    var stays = accounts && accounts[0] ? HOUR : 6 * HOUR
    if (looking || document.hidden || Date.now() - (looked[+from] || 0) < REST) return null
    if (covered(+from, +to, new Date(Date.now() - stays).toISOString())) return null
    return days.look(from, to)
  }
})()
