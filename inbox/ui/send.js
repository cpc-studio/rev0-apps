/* What leaves from here. A mail is written in `sent` before it goes, under a word of its own
   (tools.call's `once`), so what became of it stands on the mail itself after a look at another
   app, and the same press never sends twice. What the page did not hear, the board's Outbox
   knows (settle). */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit

  M.sends = [] // the open thread's, and all that did not leave
  var going = {} // the ones this page waits for

  function word() {
    return "inbox:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 12)
  }

  function list(text) { try { return JSON.parse(text || "[]") } catch (e) { return [] } }

  function became(once, state, why, outbox) {
    return { sql: "UPDATE sent SET state = ?2, why = ?3, outbox = COALESCE(?4, outbox), changed_at = ?5 WHERE once = ?1", params: [once, state, why || "", outbox == null ? null : Number(outbox), new Date().toISOString()] }
  }

  /* What an answer of tools.call says became of it: with an `outbox` it did not clearly leave. */
  function stateOf(answer) {
    if (!answer || answer.outbox == null) return "sent"
    return ["waiting", "sending", "sent", "failed", "unsure", "declined"].indexOf(answer.state) >= 0 ? answer.state : "waiting"
  }

  /** Sends `mail` ({ thread_id, answers, account_id, account, to, cc, subject, body, once? }).
      `written` runs once its words are kept: the box may be emptied. Answers its state. */
  M.send = function (mail, written) {
    var once = mail.once || word()
    var now = new Date().toISOString()
    going[once] = true
    var args = { to: mail.to, cc: mail.cc, subject: mail.subject, body: mail.body }
    if (mail.answers) args.replyToMessageId = mail.answers
    var ask = { role: "mail", tool: "send_message", arguments: args, once: once }
    if (mail.account_id) ask.account = mail.account_id
    return M.batch([{
      sql: "REPLACE INTO sent (once, thread_id, answers, account_id, account, to_list, cc_list, subject, body, state, created_at, changed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'sending', ?10, ?10)",
      params: [once, mail.thread_id || "", mail.answers || "", mail.account_id || "", mail.account || "", JSON.stringify(mail.to), JSON.stringify(mail.cc), mail.subject, mail.body, now],
    }]).then(function () {
      if (written) written()
      M.soon()
      return rev0.call("tools.call", ask).then(function (answer) {
        return { state: stateOf(answer), why: "", outbox: answer && answer.outbox }
      }, function (e) {
        // An error is not always a "no": the Outbox knows whether it left. When nobody answers
        // there either, the mail stays on its way until somebody does.
        return found(once).then(function (item) { return item || { state: "failed", why: M.why(e) } }, function () { return { state: "sending" } })
      })
    }).then(function (end) {
      delete going[once]
      // A word that cannot be written now is written once the board is back (settle).
      return M.batch([became(once, end.state, end.why, end.outbox)]).catch(askAgain).then(function () { return end })
    }).then(function (end) {
      if (end.state === "sending") askAgain()
      M.load()
      return end
    }, function (e) {
      delete going[once]
      throw e
    })
  }

  /* ---------- what the page did not hear ---------- */

  function outcome(item) {
    var state = item.leaving ? "sending" : item.state
    return { state: state, why: state === "failed" || state === "unsure" ? item.error || "" : "", outbox: item.id, request: item.request }
  }

  /** What the Outbox says of a mail, null when it never heard of it; an error is no answer. */
  function found(once) {
    return rev0.call("outbox.list", { limit: 100 }).then(function (answer) {
      var item = ((answer && answer.items) || answer || []).filter(function (i) { return i.once === once })[0]
      return item ? outcome(item) : null
    })
  }

  var asking = null
  function askAgain() {
    if (!asking) asking = setTimeout(function () { asking = null; M.settle() }, 3000)
  }

  /** Every mail that is not clearly sent, against the board's Outbox: another window, the app's
      menu or an answer that came late may have settled it. */
  M.settle = function () {
    return M.rows("SELECT once, state, why, outbox, created_at FROM sent WHERE closed = 0 AND state != 'sent'").then(function (open) {
      open = open.filter(function (s) { return !going[s.once] })
      if (!open.length) return
      if (open.some(function (s) { return s.state === "sending" })) askAgain()
      return rev0.call("outbox.list", { limit: 200 }).then(function (answer) {
        var items = (answer && answer.items) || answer || []
        var changes = []
        open.forEach(function (s) {
          var item = items.filter(function (i) { return i.once === s.once || (s.outbox != null && i.id === s.outbox) })[0]
          // Never reached the board: the page was closed at that very moment.
          if (!item && s.state === "sending" && Date.now() - kit.date(s.created_at) > 90000) return changes.push(became(s.once, "failed", "It did not leave this page."))
          if (!item) return
          var end = outcome(item)
          if (end.state === "declined") changes.push({ sql: "UPDATE sent SET closed = 1 WHERE once = ?1", params: [s.once] })
          if (end.state === s.state && end.why === s.why) return
          changes.push(became(s.once, end.state, end.why, end.outbox))
          // Corrected in the app's Outbox: what left is what stands there.
          var a = end.state === "sent" && end.request && end.request.arguments
          if (a && a.body) changes.push({ sql: "UPDATE sent SET to_list = ?2, cc_list = ?3, subject = ?4, body = ?5 WHERE once = ?1", params: [s.once, JSON.stringify([].concat(a.to || [])), JSON.stringify([].concat(a.cc || [])), a.subject || "", a.body] })
        })
        if (changes.length) return M.batch(changes).then(M.load)
      })
    }).catch(function () { if (M.sends.some(function (s) { return s.state === "sending" })) askAgain() })
  }

  /* ---------- what became of it, on the mail ---------- */

  /* Waits for no load: one that goes on already is nobody's press, and what is sent after it
     would stay as a draft. */
  function close(s) { return M.batch([{ sql: "UPDATE sent SET closed = 1 WHERE once = ?1", params: [s.once] }]).then(function () { M.load() }) }

  /** The row as a mail to send again. */
  function mailOf(s) {
    return { thread_id: s.thread_id, answers: s.answers, account_id: s.account_id, account: s.account, to: list(s.to_list), cc: list(s.cc_list), subject: s.subject, body: s.body }
  }

  function whomText(s) { return list(s.to_list).concat(list(s.cc_list)).join(", ") }

  function act(s, name, label, kind) {
    return kit.button({ label: label, kind: kind, size: "sm", attrs: { "data-sent": s.once, "data-act": name } })
  }

  function quoted(s) {
    // Somebody else's words leave under your name: they are read before Send, not after.
    if (s.state === "waiting" && s.by_agent) return '<p class="read">' + kit.esc(s.body) + "</p>"
    return M.fold("sent " + s.once, "words", '<span class="quiet">' + kit.esc(T("Show the mail")) + "</span>", '<p class="read">' + kit.esc(s.body) + "</p>")
  }

  function working(text) { return '<div class="k-line" role="status">' + kit.mark("working") + "<span>" + kit.esc(text) + "</span></div>" }

  /** One mail that left, or did not, under the thread it answers. */
  function card(s) {
    var to = whomText(s)
    if (s.state === "sending") return '<div class="gone">' + working(T("Sending to {people}", { people: to })) + "</div>"
    if (s.state === "sent") {
      var words = s.account ? T("Sent {when} to {people}, from {account}", { when: M.at(s.changed_at), people: to, account: s.account }) : T("Sent {when} to {people}", { when: M.at(s.changed_at), people: to })
      return '<div class="gone"><div class="k-line" role="status">' + kit.mark("ready") + "<span>" + kit.esc(words) + "</span></div>" + quoted(s) + "</div>"
    }
    var say = {
      failed: { tone: "bad", icon: "triangle-alert", title: T("Not sent to {people}", { people: to }), text: M.errText(s.why), acts: act(s, "again", T("Send again"), "pri") + act(s, "edit", T("Change it")) + act(s, "drop", T("Discard"), "ghost") },
      unsure: { tone: "warn", icon: "triangle-alert", title: T("This may have left. Look in your sent mail before you send it again."), text: to, acts: act(s, "look", T("Open the sent mail"), "pri") + act(s, "left", T("It left")) + act(s, "new", T("It did not: send again")) },
      waiting: { tone: "accent", icon: "send", title: !s.by_agent ? T("This waits for your Send.") : s.thread_id ? T("An agent wrote this answer. It waits for your Send.") : T("An agent wrote this mail. It waits for your Send."), text: to, acts: act(s, "release", T("Send"), "pri") + act(s, "edit", T("Change it")) + act(s, "drop", T("Discard"), "ghost") },
    }[s.state]
    if (!say) return ""
    return '<section class="notice sent" role="status" style="--c:' + kit.color(say.tone) + '">' + kit.icon(say.icon) + '<div class="sp col g8"><div><strong class="b">' + kit.esc(say.title) + "</strong>" +
      (say.text ? '<div class="sec">' + kit.esc(say.text) + "</div>" : "") + "</div>" + quoted(s) + '<div class="row wraps">' + say.acts + "</div></div></section>"
  }

  /** The sends of a thread. One that left is told until the thread itself shows the mail. */
  M.sentCards = function (t, mails) {
    // Under every row of the conversation: it may have left from your other account.
    var mine = M.sends.filter(function (s) { return M.holds(t, s.thread_id) })
    var there = (mails || []).filter(function (m) { return m.mine && m.at }).pop()
    var left = mine.filter(function (s) { return s.state === "sent" })[0]
    var told = left && !(there && kit.date(there.at) >= kit.date(left.created_at) - 60000) && !(t.last_at && kit.date(t.last_at) > kit.date(left.changed_at))
    return mine.filter(function (s) { return s.state !== "sent" || (told && s === left) }).reverse().map(card).join("")
  }

  /** Over the list: the mails that did not leave and that no open thread shows. */
  M.sendNotes = function () {
    var here = function (s) { return !!s.thread_id && (s.thread_id === M.openId || (!!M.thread && M.holds(M.thread, s.thread_id))) }
    var open = M.sends.filter(function (s) { return (s.state === "failed" || s.state === "unsure" || (s.state === "waiting" && !s.thread_id)) && !here(s) })
    var leaving = M.sends.filter(function (s) { return s.state === "sending" && !s.thread_id })
    return leaving.concat(open).slice(0, 3).map(function (s) {
      var people = whomText(s)
      if (s.state === "sending") return working(T("Sending to {people}", { people: people }))
      var text = s.state === "failed" ? T("Your mail to {people} was not sent.", { people: people }) : s.state === "unsure" ? T("Your mail to {people} may have left.", { people: people }) : T("A mail to {people} waits for your Send.", { people: people })
      return kit.hint({ icon: s.state === "waiting" ? "send" : "triangle-alert", text: text, action: s.thread_id ? kit.button({ label: T("Open the mail"), attrs: { "data-id": s.thread_id } }) : act(s, "show", T("Look")) })
    })
  }

  /** A new mail that did not leave has no thread to stand on: it opens in a window. */
  function show(s) {
    var d = kit.dialog('<div class="col g12"><h2 class="head">' + kit.esc(s.subject || T("(no subject)")) + "</h2>" + card(s) + '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Close"), kind: "ghost", attrs: { "data-no": true } }) + "</div></div>")
    d.root.querySelector("[data-no]").onclick = d.close
    d.root.addEventListener("click", function (e) { if (e.target.closest("[data-act]")) d.close() })
  }

  function said(end) {
    if (end.state === "sent") kit.toast(T("Mail sent"), { ms: 4000 })
    else if (end.state === "waiting") kit.toast(T("It waits for your Send"), { icon: "send", ms: 5000 })
    else if (end.state === "failed") M.complain(T("Your mail was not sent: {why}", { why: M.errText(end.why) }))
    else if (end.state === "unsure") M.complain(T("This may have left. Look in your sent mail before you send it again."))
  }
  M.saidSent = said

  function toOutbox(s, method) {
    return rev0.call(method, { id: s.outbox }).then(function () { return M.settle() }, function (e) {
      return M.settle().then(function () { M.complain(T("That did not work: {why}", { why: M.errText(e) })) })
    })
  }

  /** The board's own record is closed with it: its Outbox no longer offers to send it. */
  function discard(s) {
    return s.outbox == null ? Promise.resolve() : rev0.call("outbox.discard", { id: s.outbox })
  }

  /** Puts a mail away here and in the Outbox: another one takes its place. One that was sent from
      the app's menu meanwhile is not away: its card stays and says what becomes of it. */
  M.drop = function (s) {
    return discard(s).catch(function () {
      return found(s.once).catch(function () { return null }).then(function (item) {
        var state = item && item.state
        if (state === "sending" || state === "sent") return M.settle().then(function () {
          throw new Error(state === "sent" ? T("This mail has left already.") : T("This mail is leaving now."))
        })
      })
    }).then(function () { return close(s) })
  }

  var ACTS = {
    // The same word: what failed leaves at your click, what left meanwhile never leaves twice.
    again: function (s) { return M.send(Object.assign(mailOf(s), { once: s.once })).then(said) },
    // You looked, and it is not in your sent mail: this is another mail, by your own choice.
    new: function (s) { return M.drop(s).then(function () { return M.send(mailOf(s)) }).then(said) },
    left: function (s) { return M.batch([became(s.once, "sent", "")]).then(function () { return discard(s).catch(function () {}) }).then(M.load) },
    look: function (s) { return rev0.call("open", { url: M.gmail(s.account, "sent") }) },
    show: function (s) { show(s) },
    release: function (s) { return toOutbox(s, "outbox.send") },
    drop: function (s) { return M.drop(s).then(M.load) },
    // A new mail stands in no thread: it is put away once the corrected one leaves.
    edit: function (s) { return s.thread_id ? M.drop(s).then(function () { M.putBack(mailOf(s)) }) : M.write(mailOf(s), s.once) },
  }

  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-act]")
    if (!b) return
    var s = M.sends.filter(function (x) { return x.once === b.getAttribute("data-sent") })[0]
    if (!s || b.disabled) return
    b.disabled = true
    Promise.resolve(ACTS[b.getAttribute("data-act")](s)).catch(function (err) { M.complain(M.errText(err)) }).then(function () { b.disabled = false })
  })
})()
