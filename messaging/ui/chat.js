/* The open chat: its messages, read from WhatsApp when its line in the list shows something newer
   and as one goes back in it, the meetings they propose with a Schedule button, Convert to on a
   message, and the reply, which goes after Send and Confirm (send.js). */
(function () {
  "use strict"

  var M = window.Messaging
  var kit = window.kit
  var STEP = 200 // the messages on the page at first, and those each step back adds
  var shown = {} // by chat: how many are on the page
  var kept = {} // by chat: how many are kept here
  var asked = {} // by chat: what its line showed when it was last read
  var fetching = {} // by chat: the read under way
  var failed = {} // by chat: why its messages could not be read, { why, older }
  var typed = {} // replies not sent yet, by chat
  var confirming = null // the chat whose reply waits for Confirm
  var growing = false // older ones are on their way to the page
  var wished = null // the chat one went up in while it was being read
  var MEETING = /\b(meet|meeting|call|sync|zoom|tomorrow|monday|tuesday|wednesday|thursday|friday|\d{1,2}:\d{2}|\d{1,2}\s?(am|pm))\b/i

  /* ---------- reading ---------- */

  /* The last messages kept, in the order they were said. */
  M.loadMessages = function (jid) {
    var want = shown[jid] || (shown[jid] = STEP)
    function part(from, many) {
      return M.query("SELECT id, chat_jid, sender_display, is_from_me, body, kind, seconds, timestamp, meeting_json, state, why, tries, answers " +
        "FROM message WHERE chat_jid = ?1 ORDER BY timestamp DESC, rowid DESC LIMIT ?2 OFFSET ?3", [jid, many, from]).catch(function (e) {
        if (e.code !== "too_large" || many < 2) throw e
        var half = Math.floor(many / 2)
        return Promise.all([part(from, half), part(from + half, many - half)]).then(function (two) { return two[0].concat(two[1]) })
      })
    }
    var parts = [M.query("SELECT COUNT(*) AS n FROM message WHERE chat_jid = ?1", [jid])]
    for (var from = 0; from < want; from += 1000) parts.push(part(from, Math.min(1000, want - from)))
    return Promise.all(parts).then(function (got) {
      kept[jid] = got.shift()[0].n
      M.messages[jid] = Array.prototype.concat.apply([], got).reverse()
    })
  }

  /* Reads the chat from WhatsApp: what is newer than what is kept, or with `older` one step
     further back. A read that ran out of time goes on where it was. */
  M.fetch = function (jid, older) {
    if (fetching[jid]) return fetching[jid]
    var c = M.chats.filter(function (one) { return one.jid === jid })[0]
    if (!older) asked[jid] = c && c.last_message_at
    delete failed[jid]
    function go(params) {
      return kit.job("fetch-chat", params).then(function (r) {
        return r && r.more ? go(Object.assign({}, params, { page: r.page, top: r.top })) : r
      })
    }
    fetching[jid] = go(older ? { chat_jid: jid, older: true } : { chat_jid: jid }).then(null, function (e) {
      failed[jid] = { why: M.errText(e), older: !!older }
    }).then(function () {
      delete fetching[jid]
      return M.seen(jid).then(M.load)
    }).then(function () {
      if (wished === jid && M.current()) goBack(M.current())
    })
    M.drawChat()
    return fetching[jid]
  }

  /* Reads it once more, after the read under way. */
  M.reread = function (jid) {
    return Promise.resolve(fetching[jid]).then(function () { return M.fetch(jid) })
  }

  /* An open chat shows what its line in the list shows: with something newer there it is read
     again. `now`: also when it was tried for this very line. */
  M.follow = function (now) {
    var c = M.current()
    if (!c || fetching[c.jid] || (c.read_to && c.read_to >= (c.last_message_at || ""))) return
    if (now || (asked[c.jid] !== c.last_message_at && !failed[c.jid])) M.fetch(c.jid)
  }

  /* One step back: the ones kept, and WhatsApp's own where those end or miss some. */
  function goBack(c) {
    var list = M.messages[c.jid] || []
    var more = kept[c.jid] > list.length
    var ask = !!(c.read_from && list.length && (!more || list[0].timestamp <= c.read_from))
    wished = fetching[c.jid] ? c.jid : null
    if (growing || wished || !(ask || more) || (failed[c.jid] && !more)) return
    growing = true
    Promise.resolve(ask && !failed[c.jid] ? M.fetch(c.jid, true) : null).then(function () {
      shown[c.jid] = list.length + STEP
      return M.loadMessages(c.jid)
    }).then(M.drawChat, function (e) { M.complain(M.errText(e)) }).then(function () { growing = false })
  }

  /* ---------- drawing ---------- */

  /* The meeting a message proposes: the agent's, else a guess the page makes on its words. */
  function meetingOf(m, c) {
    if (m.meeting_json) {
      try { return JSON.parse(m.meeting_json) } catch (e) { /* an old row: guess below */ }
    }
    if (M.settings.values.meetings !== true || m.is_from_me || !MEETING.test(m.body || "")) return null
    var day = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    return { title: T("Call with {name}", { name: M.name(c) }), start: day + "T10:00", end: day + "T10:30" }
  }

  var ICONS = { audio: "mic", image: "image", video: "video", document: "file-text", sticker: "image" }

  function message(m, c) {
    var meeting = meetingOf(m, c)
    var named = m.kind && (!m.body || m.body === "[" + m.kind + "]")
    return '<div class="msg' + (m.is_from_me ? " me" : "") + (m.state === "failed" || m.state === "unsure" ? " bad" : "") + '">' +
      (m.state && m.state !== "sent" ? "" : kit.button({ icon: "arrow-up-right", label: T("Convert to"), kind: "ghost", size: "sm", title: T("Turn this message into a ticket, an issue or a deal"), attrs: { "data-convert": m.id, class: "hover" } })) +
      (c.is_group && !m.is_from_me && m.sender_display ? '<span class="b">' + kit.esc(m.sender_display) + "</span>" : "") +
      '<p class="read' + (named ? " named" : "") + '">' + (m.kind ? kit.icon(ICONS[m.kind] || "file-text") : "") + kit.esc(M.words(m.body, m.kind, m.seconds)) + "</p>" +
      '<span class="row quiet meta"><time>' + kit.esc(kit.time(m.timestamp)) + "</time></span>" + M.stateOf(m) +
      (meeting ? '<span class="row">' + kit.button({ label: T("Schedule on the calendar"), icon: "calendar-days", size: "sm", attrs: { "data-meeting": m.id } }) + "</span>" : "") +
      "</div>"
  }

  /* A quiet line between two messages: some are missing there, or are on their way. */
  function gap(c) {
    var bad = failed[c.jid]
    return '<div class="gap quiet row" role="status">' + (fetching[c.jid] ? kit.mark("working") : "") +
      kit.esc(fetching[c.jid] ? T("Reading the messages in between") : T("Messages in between are missing here.")) +
      (fetching[c.jid] ? "" : kit.button({ label: bad ? T("Try again") : T("Read them"), size: "sm", kind: "ghost", attrs: { "data-fetch": true } })) + "</div>"
  }

  function talk(list, c) {
    var day = "", before = null, out = []
    list.forEach(function (m) {
      var own = !m.state // WhatsApp's own: what is read of it is one block, read_from to read_to
      if (own && before && c.read_to && ((before < c.read_from && m.timestamp >= c.read_from) || (before <= c.read_to && m.timestamp > c.read_to && (fetching[c.jid] || failed[c.jid])))) out.push(gap(c))
      if (own) before = m.timestamp
      var now = m.timestamp ? kit.day(m.timestamp) : ""
      if (now && now !== day) out.push('<div class="day quiet">' + kit.esc(now) + "</div>")
      day = now || day
      out.push(message(m, c))
    })
    return out.join("")
  }

  function messages(c) {
    var list = M.messages[c.jid] || []
    var bad = failed[c.jid]
    var trouble = bad ? kit.notice({ title: T("The messages could not be read."), text: T("The board says: {why}", { why: bad.why }), tone: "bad",
      action: kit.button({ label: T("Try again"), attrs: { "data-fetch": true } }) }) : ""
    var reading = '<p class="row quiet">' + kit.mark("working") + '<span class="k-live">' + T("Reading the messages") + "</span></p>"
    if (list.length) {
      var newer = fetching[c.jid] && !growing && (c.last_message_at || "") > (list[list.length - 1].timestamp || "")
      return (growing && fetching[c.jid] ? reading : bad && bad.older ? trouble : "") + talk(list, c) + (newer ? reading : bad && !bad.older ? trouble : "")
    }
    if (fetching[c.jid]) return reading
    if (bad) return trouble
    return kit.empty({ icon: "message-square", title: asked[c.jid] !== undefined ? T("No messages in this chat") : T("Not read yet"),
      action: kit.button({ label: T("Read the messages"), icon: "refresh-cw", attrs: { "data-fetch": true } }) })
  }

  function confirmBar(c) {
    if (confirming !== c.jid) return ""
    var name = [M.name(c), M.apart(c)].filter(Boolean).join(", ")
    return '<div class="confirm row wraps"><span class="sp">' + kit.esc(T("Send this reply to {name} on WhatsApp?", { name: name })) + "</span>" +
      kit.button({ label: T("Cancel"), kind: "ghost", size: "sm", attrs: { "data-cancel": true } }) +
      kit.button({ label: T("Confirm"), kind: "you", size: "sm", attrs: { "data-confirm": true } }) + "</div>"
  }

  function head(c) {
    return '<div class="bar ctop">' + kit.button({ icon: "arrow-left", kind: "ghost", title: T("Back to the list"), attrs: { "data-back": true } }) +
      kit.avatar(M.name(c), { size: "m", company: !!c.is_group }) +
      '<span class="col sp"><span class="b">' + kit.esc(M.name(c)) + '</span><span class="quiet">' + kit.esc(c.is_group ? T("Group chat") : c.phone) + "</span></span>" +
      (c.waits ? kit.button({ icon: "check", kind: "ghost", label: T("Mark as replied"), title: T("Mark as replied"), attrs: { "data-done": true } }) : "") +
      kit.button({ icon: "ellipsis", kind: "ghost", title: T("More"), attrs: { "data-more": true } }) + "</div>"
  }

  /* What is done less often with a chat. */
  function more(c, button) {
    kit.menu(button, [
      { label: T("Summarize this chat"), icon: "sparkles", run: function () { summarize(c) } },
      { label: T("Schedule on the calendar"), icon: "calendar-days", run: function () { M.schedule(c, null) } },
      { label: T("Convert to"), icon: "arrow-up-right", run: function () { M.convert(c, null) } },
    ].concat(M.crmLines(c)))
  }

  var built = null // the chat on the page, so a redraw keeps what is typed

  function build(c) {
    var box = M.$("chat")
    built = c.jid
    box.innerHTML = '<div id="chathead"></div><div id="msgs" class="msgs"></div>' +
      '<form id="reply" class="compose"><div id="confirm"></div><div class="row"><textarea rows="1" aria-label="' + T("Reply") + '" data-keep="reply:' + kit.esc(c.jid) + '"></textarea>' +
      kit.button({ label: T("Send"), icon: "send", kind: "pri", attrs: { type: "submit" } }) + "</div></form>"
    var area = box.querySelector("textarea")
    area.placeholder = T("Reply to {name}", { name: M.name(c) })
    area.value = typed[c.jid] || ""
    kit.grow(area, 160)
    area.addEventListener("input", function () {
      typed[c.jid] = area.value
      if (confirming) unconfirm()
    })
    area.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return
      // Enter pressed twice says yes once, and leaves no empty line here.
      if (!area.value.trim()) e.preventDefault()
    })
    M.$("reply").onsubmit = function (e) {
      e.preventDefault()
      if (!area.value.trim()) return area.focus()
      confirming = c.jid
      drawConfirm(M.current() || c)
      // Enter says yes.
      box.querySelector("[data-confirm]").focus()
    }
    M.$("msgs").addEventListener("scroll", function () {
      var now = M.current()
      if (now && M.$("msgs").scrollTop < 400) goBack(now)
    }, { passive: true })
  }

  function drawConfirm(c) {
    var html = confirmBar(c)
    if (M.$("confirm").was === html) return
    M.$("confirm").was = html
    M.$("confirm").innerHTML = html
  }

  /* Escape, Cancel, or more words: nothing is asked any more. */
  function unconfirm() {
    if (!confirming) return false
    confirming = null
    if (M.$("confirm")) M.$("confirm").was = M.$("confirm").innerHTML = ""
    return true
  }
  M.unconfirm = function () {
    var was = unconfirm()
    if (was) M.focusReply()
    return was
  }

  M.drawChat = function () {
    var box = M.$("chat")
    var c = M.current()
    if (confirming && (!c || confirming !== c.jid)) confirming = null
    if (!c) {
      built = null
      box.innerHTML = M.openJid && M.chats.length
        ? kit.empty({ icon: "message-square", title: T("This chat is not kept here"), action: kit.button({ label: T("Back to the list"), attrs: { "data-back": true } }) })
        : kit.empty({ icon: "message-square", title: T("Pick a chat"), text: T("Its messages show here, with a reply you send from the app.") })
      return
    }
    var fresh = built !== c.jid
    if (fresh) build(c)
    M.$("chathead").innerHTML = head(c) +
      (c.summary ? '<div class="k-say short">' + kit.esc(c.summary) + "</div>" : "")
    drawConfirm(c)
    var html = messages(c)
    var list = M.$("msgs")
    if (list.was === html) return
    // At the end one stays at the end; further up, what one reads stays where it is.
    var under = list.scrollHeight - list.scrollTop
    var end = fresh || !list.was || under - list.clientHeight < 80
    var first = ((M.messages[c.jid] || [])[0] || {}).id
    var older = list.first && list.first !== first
    var top = list.scrollTop
    list.was = html
    list.first = first
    list.innerHTML = html
    list.scrollTop = end ? list.scrollHeight : older ? list.scrollHeight - under : top
  }

  M.focusReply = function () {
    var area = M.$("chat").querySelector("textarea")
    if (area) area.focus()
  }

  /* The box of this chat is emptied as its words are kept with the message, and no other. */
  function confirmed(c) {
    var text = (typed[c.jid] || "").trim()
    unconfirm()
    if (!text) return
    function put(words) {
      typed[c.jid] = words
      var area = built === c.jid && M.$("chat").querySelector("textarea")
      if (!area) return
      area.value = words
      area.dispatchEvent(new Event("input"))
    }
    put("")
    // The keyboard goes on where it was; on a phone it stays down.
    if (document.documentElement.hasAttribute("data-keyed")) M.focusReply()
    M.send(c, text).then(function () {
      if (!typed[c.jid]) rev0.forget("reply:" + c.jid)
    }, function (e) {
      if (!typed[c.jid]) put(text)
      M.complain(T("Your reply was not sent: {why}", { why: M.errText(e) }))
    })
  }

  function summarize(c) {
    kit.toast(T("Summarizing the chat"), { state: "working" })
    kit.job("assist-now", { chat_jid: c.jid }).then(function (r) {
      if (r && r.processed) kit.toast(T("Chat summarized"))
      else M.complain(T("There is nothing to summarize yet"))
      return M.load()
    }, function (e) { M.complain(M.errText(e)) })
  }

  /* Convert to: the whole chat, or one message quoted, becomes a ticket, an issue or a deal
     that links back to the chat. */
  M.convert = function (c, m) {
    var contact = M.contactOf(c)
    var said = m ? M.words(m.body, m.kind, m.seconds) : c.summary || M.words(c.last_message_preview, c.last_kind, c.last_seconds)
    kit.convertMenu({
      record: M.recordOf(c),
      title: m ? T("Follow up with {name}", { name: M.name(c) }) : M.name(c),
      body: T("From the WhatsApp chat with {name}:", { name: M.name(c) }) + "\n\n> " + String(said || "").replace(/\n/g, "\n> "),
      email: (contact && contact.fields && contact.fields.email) || "",
      source: "Messaging",
      done: function () { M.drawSide() },
    })
  }

  /* Schedule: an event in your calendar, its guest the chat's CRM contact. */
  M.schedule = function (c, preset) {
    var contact = M.contactOf(c)
    var day = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
    var p = preset || {}
    var d = kit.dialog('<form class="col g12"><h2 class="name">' + T("Schedule on the calendar") + "</h2>" +
      '<label class="ask">' + T("Title") + '<input class="in" name="title" required value="' + kit.esc(p.title || T("Call with {name}", { name: M.name(c) })) + '"></label>' +
      '<div class="two"><label class="ask">' + T("Starts") + '<input class="in" type="datetime-local" name="start" required value="' + kit.esc(p.start || day + "T10:00") + '"></label>' +
      '<label class="ask">' + T("Ends") + '<input class="in" type="datetime-local" name="end" required value="' + kit.esc(p.end || day + "T10:30") + '"></label></div>' +
      '<label class="ask">' + T("Guest email") + '<input class="in" type="email" name="guest" value="' + kit.esc((contact && contact.fields && contact.fields.email) || "") + '"></label>' +
      '<p class="bad-text" role="alert" hidden></p>' +
      '<label class="row"><input type="checkbox" name="meet" checked><span>' + T("Add a Google Meet link") + "</span></label>" +
      '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) +
      kit.button({ label: T("Schedule"), kind: "pri", attrs: { type: "submit" } }) + "</div></form>")
    var form = d.root.querySelector("form")
    var field = form.elements
    var once = newWord(), doubt = null
    d.root.querySelector("[data-no]").onclick = d.close
    form.onsubmit = function (e) {
      e.preventDefault()
      var button = form.querySelector("[type=submit]")
      var said = form.querySelector("[role=alert]")
      function complain(text) {
        button.disabled = false
        said.textContent = text
        said.hidden = !text
      }
      if (button.disabled) return
      if (!(Date.parse(field.end.value) > Date.parse(field.start.value))) return complain(T("The end must come after the start."))
      complain("")
      button.disabled = true
      var guest = field.guest.value.trim()
      var event = {
        summary: field.title.value.trim(), startTime: field.start.value + ":00", endTime: field.end.value + ":00",
        // The hours are the ones of who picked them: the board's own clock may be another.
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        attendees: guest ? [{ email: guest }] : [], description: T("From the WhatsApp chat with {name}", { name: M.name(c) }),
      }
      if (field.meet.checked) event.addGoogleMeetUrl = true
      if (doubt != null) M.noDoubt(doubt)
      doubt = null
      rev0.call("tools.call", { role: "calendar", tool: "create_event", arguments: event, once: once }).then(function (answer) {
        var state = answer && answer.outbox != null ? answer.state : "sent"
        if (state === "unsure") {
          once = newWord()
          doubt = answer.outbox
          return complain(T("It may be in your calendar already. Look there before you press Schedule again."))
        }
        d.close()
        kit.toast(state === "sent" ? T("On your calendar") : state === "sending" ? T("Your calendar has not answered yet") : T("Kept as a draft: send it from this app's menu"))
        M.loadShares()
      }, function (err) { complain(M.errText(err, T("Your calendar"))) })
    }
  }

  function newWord() { return "event:" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10) }

  function onClick(e) {
    var c = M.current()
    if (!M.$("chat").contains(e.target)) return
    var at = function (name) { return e.target.closest("[" + name + "]") }
    if (at("data-back")) return M.back()
    if (!c) return
    var byId = function (id) { return (M.messages[c.jid] || []).filter(function (m) { return m.id === id })[0] }
    var mine = at("data-send") && byId(at("data-send").getAttribute("data-send"))
    if (mine) (at("data-send").getAttribute("data-do") === "again" ? M.sendAgain(mine) : M.remove(mine)).catch(function (err) { M.complain(M.errText(err)) })
    else if (at("data-fetch")) M.fetch(c.jid, failed[c.jid] ? failed[c.jid].older : !!at("data-fetch").closest(".gap"))
    else if (at("data-more")) more(c, at("data-more"))
    else if (at("data-done")) M.markReplied(c)
    else if (at("data-cancel")) M.unconfirm()
    else if (at("data-confirm")) confirmed(c)
    else if (at("data-convert")) M.convert(c, byId(at("data-convert").getAttribute("data-convert")) || null)
    else if (at("data-meeting")) {
      var m = byId(at("data-meeting").getAttribute("data-meeting"))
      M.schedule(c, m ? meetingOf(m, c) : null)
    }
  }

  document.addEventListener("click", onClick)
})()
