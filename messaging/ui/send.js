/* What you send. A message is a row before it leaves, so it is on the page at once and what
   became of it is written on it, in every window and after a refresh. It leaves once: the board
   knows it by its word, and WhatsApp's own message takes its place when it comes back. */
(function () {
  "use strict"

  var M = window.Messaging
  var kit = window.kit
  var DAY = 86400000
  var leaving = {} // the ones this page waits for
  var doubts = false // the board's Outbox asks about one that may have left

  function word(m, tries) { return "message:" + m.id + ":" + (tries || m.tries) }

  /* The connection's own answer, however the board hands it over. */
  function answerOf(v) {
    if (v == null) return {}
    if (typeof v === "string") {
      try { return answerOf(JSON.parse(v)) } catch (e) { return { message: v } }
    }
    if (Array.isArray(v)) return answerOf(v[0])
    if (v.structuredContent) return answerOf(v.structuredContent)
    if (v.result !== undefined) return answerOf(v.result)
    return Array.isArray(v.content) ? answerOf((v.content[0] || {}).text) : v
  }

  /* Did it leave? The same rule as the job's (jobs/sync.js). WhatsApp's connection says no in an
     ordinary answer; one that broke off while it waited may have sent it all the same. `spent`:
     its word is used up, so the next press takes a new one. */
  function became(answer) {
    if (answer && answer.outbox != null) return { state: answer.state || "waiting", why: "", spent: answer.state === "unsure" }
    var said = answerOf(answer)
    if (said.success !== false) return { state: "sent", why: "", spent: false }
    var why = String(said.message || "")
    var never = /refused|NewConnection|ConnectTimeout|not connected|not logged/i.test(why)
    return { state: !never && /tim(e|ed).?out|disconnected|deadline|aborted|reset|closed|broken pipe|HTTP 50[24]|parsing|unexpected/i.test(why) ? "unsure" : "failed", why: why, spent: true }
  }

  /* What the board's own record of a send says. */
  function recorded(item) {
    if (item.leaving) return { state: "sending" }
    if (item.state === "sent") return became(item.result)
    return { state: item.state, why: item.state === "failed" ? item.error || "" : "", spent: item.state === "unsure" }
  }

  function records() {
    return rev0.call("outbox.list", { limit: 200 }).then(function (items) {
      var by = {}
      ;(items || []).forEach(function (item) { if (item.once) by[item.once] = item })
      doubts = (items || []).some(function (item) { return item.state === "unsure" })
      return by
    })
  }

  /* A doubt ends where the person ends it: the board would go on offering to send the message
     again. It is a part of their press, which it does not use up. */
  M.noDoubt = function (id) { return rev0.call("outbox.discard", { id: id }).catch(function () {}) }

  function doubted(by, once) {
    var item = by[once]
    return item && item.state === "unsure" ? M.noDoubt(item.id) : null
  }

  /* At a press: one in doubt that WhatsApp shows by now has given its place to WhatsApp's own
     message, so nobody is asked about it any more. */
  M.tidy = function () {
    if (!doubts) return Promise.resolve()
    return records().then(function (by) {
      var asked = Object.keys(by).filter(function (once) { return by[once].state === "unsure" && once.indexOf("message:") === 0 })
      function idOf(once) { return once.split(":")[1] }
      if (!asked.length) return
      return M.query("SELECT sent_as FROM message WHERE sent_as IN (" + asked.map(function (_, i) { return "?" + (i + 1) }).join(", ") + ")", asked.map(idOf)).then(function (there) {
        there = there.map(function (m) { return m.sent_as })
        return Promise.all(asked.filter(function (once) { return there.indexOf(idOf(once)) >= 0 }).map(function (once) { return doubted(by, once) }))
      })
    }).catch(function () { /* at the next press */ })
  }

  /* Writes what became of `m`, unless another window did, and what follows from it. */
  function ended(m, end) {
    if (end.state === m.state) return Promise.resolve()
    return rev0.call("db.batch", { statements: [
      { sql: "UPDATE message SET state = ?4, why = ?5, tries = tries + ?6, heard_at = ?7 WHERE id = ?1 AND tries = ?2 AND state = ?3",
        params: [m.id, m.tries, m.state, end.state, end.why || "", end.spent ? 1 : 0, new Date().toISOString()] },
      { sql: "UPDATE chat SET replied_to = MAX(COALESCE(replied_to, ''), ?2) WHERE jid = ?1 AND ?2 <> '' AND ?3 = 'sent'",
        params: [m.chat_jid, m.answers || "", end.state] },
    ] }).then(function () {
      if (end.state === "unsure") doubts = true
      if (end.state === "failed" || end.state === "unsure") say(m, end)
      if (end.state !== "sent" && end.state !== "unsure") return
      // WhatsApp has it by now: its own message takes this one's place.
      M.reread(m.chat_jid)
      return M.count()
    })
  }

  /* One that did not leave says so where you are looking. */
  function say(m, end) {
    if (M.openJid === m.chat_jid) return
    var c = M.chats.filter(function (one) { return one.jid === m.chat_jid })[0]
    var name = M.name(c)
    kit.toast(end.state === "failed" ? T("Your message to {name} was not sent", { name: name }) : T("Your message to {name} may have left", { name: name }),
      { icon: "triangle-alert", ms: 9000, action: { label: T("Open"), run: function () { M.open(m.chat_jid) } } })
  }

  /* On a person's press. An error is read from the board's record: the line can break while the
     message leaves, and one the board never took has no record. */
  function leave(m) {
    leaving[m.id] = true
    return rev0.call("tools.call", {
      server: "whatsapp", tool: "send_message", arguments: { recipient: m.chat_jid, message: m.body }, once: word(m),
    }).then(became, function (e) {
      return records().then(function (by) {
        var item = by[word(m)]
        return item ? recorded(item) : { state: "failed", why: M.errText(e), spent: false }
      }, function () { return { state: "sending" } })
    }).then(function (end) { return ended(m, end) }).catch(function (e) {
      M.complain(M.errText(e))
    }).then(function () {
      delete leaving[m.id]
      return M.load()
    })
  }

  /* Sends `text` to the chat `c`. Answers once the message is kept and on the page: from then on
     it says itself what became of it. Fails when it could not be kept, and nothing left. */
  M.send = function (c, text) {
    var now = new Date().toISOString()
    var m = { id: "out-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10), chat_jid: c.jid, body: text, state: "sending",
      tries: 1, answers: c.last_is_from_me ? "" : c.last_message_at || "" }
    return keep(m, now).then(function () {
      leave(m)
      return M.load()
    })
  }

  function keep(m, at) {
    return rev0.call("db.exec", {
      sql: "INSERT OR IGNORE INTO message (id, chat_jid, sender_jid, sender_display, is_from_me, body, timestamp, created_at, state, why, tries, answers) " +
        "VALUES (?1, ?2, 'me', 'Me', 1, ?3, ?4, ?4, ?5, ?6, ?7, ?8)",
      params: [m.id, m.chat_jid, m.body, at, m.state, m.why || "", m.tries, m.answers || ""],
    })
  }

  /* Send on one that waits, Send again on one that did not leave: in one window only. */
  M.sendAgain = function (m) {
    var now = new Date().toISOString()
    return rev0.call("db.exec", {
      sql: "UPDATE message SET state = 'sending', why = '', timestamp = ?4, heard_at = ?4 WHERE id = ?1 AND tries = ?2 AND state = ?3",
      params: [m.id, m.tries, m.state, now],
    }).then(function (done) {
      if (done && done.changes) {
        leave(Object.assign({}, m, { state: "sending" }))
        if (m.tries > 1) records().then(function (by) { return doubted(by, word(m, m.tries - 1)) }).catch(function () {})
      }
      return M.load()
    })
  }

  /* Takes one that did not leave off the page, and its draft with it. Undo brings it back. */
  M.remove = function (m) {
    return records().then(function (by) {
      var item = by[word(m)]
      if (item && !item.leaving && (item.state === "waiting" || item.state === "failed")) return rev0.call("outbox.discard", { id: item.id })
      if (!item && m.tries > 1) return doubted(by, word(m, m.tries - 1))
    }).then(function () {
      return rev0.call("db.exec", { sql: "DELETE FROM message WHERE id = ?1 AND tries = ?2 AND state = ?3", params: [m.id, m.tries, m.state] })
    }).then(function (done) {
      if (done && done.changes) {
        kit.toast(T("Message removed"), { action: { label: T("Undo"), run: function () {
          var back = Object.assign({}, m, { state: m.state === "waiting" ? "declined" : m.state })
          keep(back, m.timestamp).then(M.load, function (e) { M.complain(M.errText(e)) })
        } } })
      }
      return M.load()
    }).catch(function (e) {
      M.complain(M.errText(e))
      return M.settle()
    })
  }

  /* What became of the ones this page does not wait for: sent before a refresh or in another
     window, or sent or discarded in the board's Outbox, a draft however old it is. One the board
     has no record of after a minute never left. */
  M.settle = function () {
    var since = new Date(Date.now() - DAY).toISOString()
    return M.query("SELECT id, chat_jid, body, state, tries, answers, COALESCE(heard_at, created_at) AS heard FROM message " +
      "WHERE state = 'waiting' OR (state IN ('sending', 'failed', 'unsure') AND COALESCE(heard_at, created_at) > ?1) ORDER BY created_at DESC LIMIT 200", [since]).then(function (mine) {
      mine = mine.filter(function (m) { return !leaving[m.id] })
      return records().then(function (by) {
        return Promise.all(mine.map(function (m) {
          var item = by[word(m)]
          // One in doubt that leaves again from the board's Outbox, under its word of before: its
          // end is what counts here.
          if (!item && m.tries > 1 && m.state !== "sending") {
            item = by[word(m, m.tries - 1)]
            if (!item || item.leaving || item.state === "declined") return
            return ended(m, Object.assign(recorded(item), { spent: false }))
          }
          if (item) return ended(m, recorded(item))
          if (m.state === "sending" && Date.now() - Date.parse(m.heard) > 60000) return ended(m, { state: "failed", why: "", spent: false })
        }))
      })
    }).catch(function () { /* asked again at the next word from the Outbox */ })
  }

  /* The state of a message of yours, under it. */
  M.stateOf = function (m) {
    function button(label, name) { return kit.button({ label: label, size: "sm", attrs: { "data-send": m.id, "data-do": name } }) }
    function line(text, buttons) {
      return '<div class="state" role="status"><span>' + kit.esc(text) + '</span><span class="row">' + buttons + "</span></div>"
    }
    var remove = button(T("Remove"), "remove")
    if (m.state === "sending") return '<span class="row quiet">' + kit.mark("working") + kit.esc(T("Sending")) + "</span>"
    if (m.state === "waiting") return line(T("Waits for your Send"), button(T("Send"), "again") + button(T("Discard"), "remove"))
    if (m.state === "unsure") return line(T("This may have left. Look in WhatsApp before you send it again."), button(T("Send again"), "again") + remove)
    if (m.state === "failed") {
      return line(m.why ? T("Not sent: {why}", { why: M.errText(m.why) }) : T("Not sent"), button(T("Send again"), "again") + remove)
    }
    if (m.state === "declined") return line(T("Not sent: you discarded it."), button(T("Send again"), "again") + remove)
    return ""
  }
})()
