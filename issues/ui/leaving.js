/* Issues app: what became of an issue or a comment that was sent. The service may take it and
   never answer: then nobody knows, and the page says so, with a link to look. Pressed again,
   the job looks there first (jobs/send.js); when it cannot, the person looks and decides. */
(function () {
  "use strict"

  var M = window.Issues
  var kit = window.kit
  var Prefs = window.Prefs

  /** The app's own row of what leaves under `key`, or null. */
  function rowOf(key) {
    return rev0.call("db.query", { sql: "SELECT once, words, left_at FROM leaving WHERE key = ?1", params: [key] }).then(function (found) {
      var row = found.rows[0]
      return row ? { once: row[0], words: row[1], left: !!row[2] } : null
    })
  }

  /** Whether `params` sends the very one in doubt, and not another one typed in its place. */
  function isSame(key, doubt, params) {
    if (key === "issue") return JSON.parse(doubt.words)[0] === params.title
    return key.indexOf("offer:") === 0 || doubt.words === params.body
  }

  /** It was found there or sent again, under a word of its own: the app's menu must not go on
      offering "Send again" for the one that was in doubt. */
  function settle(key, doubt) {
    rowOf(key).then(function (now) {
      if (now && now.once === doubt.once) return
      return rev0.call("outbox.list", { state: "unsure", limit: 200 }).then(function (items) {
        var one = (items || []).filter(function (i) { return i.once === doubt.once })[0]
        if (one) return rev0.call("outbox.discard", { id: one.id })
      })
    }).catch(function () {})
  }

  /** Runs the job that sends. Answers what it answered, with `unsure` when nobody knows;
      rejects when it surely did not leave. `key` is its row in the table leaving. */
  M.deliver = function (job, key, params) {
    var doubt = null
    function dealt() { if (doubt) settle(key, doubt) }
    function mayHaveLeft(row) { return !!(row && row.left && isSame(key, row, params)) }
    return rowOf(key).then(function (row) {
      if (mayHaveLeft(row) && row.once) doubt = row
      return kit.job(job, params).catch(function (err) {
        // A run that was cut at its time says nothing of it: the app's own row does, when it
        // is this one's. What a run answers by itself is told as it is.
        return rowOf(key).then(function (row) {
          if (mayHaveLeft(row)) return { unsure: true }
          throw err
        })
      })
    }).then(function (answer) {
      if (answer && answer.ok === false && !answer.unsure) throw answer
      return answer || {}
    }).then(function (answer) {
      dealt()
      return answer
    }, function (err) {
      dealt()
      throw err
    })
  }

  /** The words for one nobody knows of, as HTML, with the link to look. what: "issue" or
      "comment"; answer: the job's, when it just ran; url: where to look. */
  M.unsureHtml = function (what, answer, url) {
    var service = Prefs.serviceName()
    if (answer && answer.url) url = answer.url
    var said = answer && answer.changed ? T("It was created already, without what you changed since. Change it there, or send this one too.")
      : answer && answer.blind
      ? T("It may be there already, and {service} could not be read to see: {why}", { service: service, why: M.plain(answer) })
      : T(what === "issue" ? "It may have been created: look on {service} before you try again." : "It may have been posted: look on {service} before you try again.", { service: service })
    return kit.esc(said) + (url ? " " + kit.button({ label: T("Look on {service}", { service: service }), icon: "external-link", kind: "ghost", size: "sm", attrs: { "data-look": url } }) : "")
  }

  /** What the button says then: it looks first, or the person did. */
  M.againLabel = function (answer) { return M.decides(answer) ? T("Send it again") : T("Try again") }

  /** Whether the person knows enough to decide by themselves: the next press sends it. */
  M.decides = function (answer) { return !!(answer && (answer.blind || answer.changed)) }

  /** Where the service shows its newest issues. */
  M.newestLink = function () {
    var known = M.issues.filter(function (i) { return i.url })[0]
    return Prefs.newest(known && known.url)
  }
})()
