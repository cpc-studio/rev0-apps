/* The open thread: its toolbar (Done, Remind, previous and next, then Convert to, a link and
   Gmail under More), its people as chips, every mail with all its words (mail.js), what became
   of what you sent (send.js), and the answer's box (reply.js). */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit
  var built = null // the thread on the page
  var unfolded = {} // what is folded open, by its key

  /** Puts `html` in `box` when it is not there already: what has the focus keeps it. */
  M.put = function (box, html) {
    if (box.was === html) return false
    box.was = html
    box.innerHTML = html
    return true
  }

  /** Something folded, which stays as you left it when the page is drawn again. */
  M.fold = function (key, cls, head, body) {
    return '<details class="' + cls + '" data-fold="' + kit.esc(key) + '"' + (unfolded[key] ? " open" : "") + '><summary class="row">' + head + "</summary>" + body + "</details>"
  }

  document.addEventListener("toggle", function (e) {
    var key = e.target.getAttribute && e.target.getAttribute("data-fold")
    if (!key || !!unfolded[key] === e.target.open) return
    unfolded[key] = e.target.open
    var mail = /^mail (.+)$/.exec(key)
    if (mail && e.target.open && M.thread) M.readMail(M.thread, mail[1])
  }, true)

  /* ---------- the mails ---------- */

  function who(p) { return p.name || p.email }

  function orYou(p) { return M.own()[p.email] ? T("you") : who(p) }

  /* Who a mail went to, short: three names, then how many more. */
  function toWhom(m) {
    var all = (m.to || []).concat(m.cc || [])
    if (!all.length) return ""
    var names = all.slice(0, 3).map(orYou).join(", ")
    var text = all.length > 3 ? T("To {people} and {count} more", { people: names, count: all.length - 3 }) : T("To {people}", { people: names })
    return '<span class="quiet" title="' + kit.esc(all.map(function (p) { return p.email }).join(", ")) + '">' + kit.esc(text) + "</span>"
  }

  function gmailButton() { return kit.button({ label: T("Open in Gmail"), icon: "external-link", size: "sm", attrs: { "data-gmail": true } }) }

  /* The app shows no file: it says that there are some, and where they open. */
  function files(m) {
    var list = m.files || []
    if (!list.length) return ""
    return "<div>" + kit.button({ label: list.length === 1 ? T("1 file: open it in Gmail") : T("{count} files: open it in Gmail", { count: list.length }), title: list.filter(Boolean).join(", "),
      icon: "paperclip", kind: "ghost", size: "sm", attrs: { "data-gmail": true } }) + "</div>"
  }

  function words(m) {
    var said = M.unquoted(m.text, m.subject)
    return (m.text ? '<p class="read">' + M.linked(said.own) + "</p>" : '<p class="quiet">' + T("This mail has no words.") + "</p>") +
      (said.quoted ? M.fold("quote " + m.id, "words", '<span class="quiet">' + T("Show the mails quoted below") + "</span>", '<p class="read sec">' + M.linked(said.quoted) + "</p>") : "") + files(m)
  }

  function mail(m, last) {
    var from = who(m.from) || T("Unknown sender")
    var head = kit.avatar(from, { size: "l" }) + '<span class="col sp"><span class="b">' + kit.esc(from) + "</span>" +
      (last ? toWhom(m) : '<span class="quiet cut">' + kit.esc(M.bare(M.unquoted(m.text, m.subject).own)) + "</span>") + '</span><time class="quiet">' + kit.esc(m.at ? M.moment(m.at) : "") + "</time>"
    if (last) return '<article class="sheet"><div class="row">' + head + "</div>" + words(m) + (m.whole || !m.id ? "" : cut()) + "</article>"
    return M.fold("mail " + m.id, "sheet", head, '<div class="col g8 older">' + toWhom(m) + words(m) + (m.whole ? "" : m.asked ? reading() : cut()) + "</div>")
  }

  function cut() {
    return '<div class="k-line cutoff" role="note">' + kit.icon("triangle-alert") + '<span class="sp">' + T("Only the first words are known here.") + "</span>" + gmailButton() + "</div>"
  }

  function reading() {
    return '<p class="row quiet" role="status">' + kit.mark("working") + '<span class="k-live">' + T("Reading the whole mail") + "</span></p>"
  }

  /* Until the whole thread is here: what the list knows of it. */
  function mails(t) {
    var got = M.mails(t)
    var read = got.mails && got.mails.length ? got.mails.map(function (m, i) { return mail(m, i === got.mails.length - 1) }).join("") : ""
    if (read && got.fresh) return read
    var known = mail({ from: { name: M.name(t) }, at: t.last_at, text: t.snippet }, true)
    if (got.waiting) return (read || known) + reading()
    return (read || known) + kit.notice({ title: T("Only the first words are known here."), text: got.error ? T("The whole mail could not be read: {why}", { why: got.error }) : T("Your mail service gave no more of it."),
      action: '<span class="row wraps">' + kit.button({ label: T("Try again"), attrs: { "data-reread": true } }) + gmailButton() + "</span>" })
  }

  /* ---------- around them ---------- */

  function tool(icon, title, attr, label) {
    var attrs = {}
    attrs[attr] = true
    return kit.button({ icon: icon, kind: "ghost", title: title, label: label, attrs: attrs })
  }

  function toolbar(t) {
    return '<div class="row tools">' + tool("arrow-left", T("Back to the list"), "data-back") + '<span class="sp"></span>' +
      tool(t.done ? "inbox" : "check", t.done ? T("Back in the views") : T("Done (E)"), "data-done", t.done ? T("Back in the views") : T("Done")) +
      tool("alarm-clock", T("Remind me (H)"), "data-remind") +
      tool("chevron-up", T("Previous (K)"), "data-prev") + tool("chevron-down", T("Next (J)"), "data-next") +
      tool("ellipsis", T("More"), "data-menu") + "</div>"
  }

  /* What is done less often with a thread. */
  function more(t, button) {
    kit.menu(button, [
      { label: T("Convert to"), icon: "circle-check", run: function () { M.convert(t) } },
      { label: T("Copy a link"), icon: "share", run: function () { share(t) } },
      { label: T("Open in Gmail"), icon: "external-link", run: function () { openGmail(t) } },
    ])
  }

  function openGmail(t) {
    rev0.call("open", { url: M.gmail(t.account, "all/" + (t.gmail_id || t.id)) }).catch(function (e) { M.complain(T("Could not open Gmail: {why}", { why: M.errText(e) })) })
  }

  /** The people on the thread. */
  M.peopleOf = function (t) {
    var list = []
    try { list = JSON.parse(t.people || "[]") } catch (e) { /* an old row: the sender alone */ }
    return list.length ? list : t.from_name || t.from_email ? [{ name: t.from_name, email: t.from_email }] : []
  }

  /* Each a chip: a press shows their mail. */
  function people(t) {
    var list = M.peopleOf(t)
    if (!list.length) return ""
    return list.map(function (p) {
      var name = p.name || p.email
      return '<button type="button" class="chip' + (M.inCrm(p.email) ? " crm" : "") + '" data-person="' + kit.esc(p.email || p.name) + '" title="' + kit.esc(p.email || "") + '">' +
        kit.avatar(name) + "<span>" + kit.esc(name) + "</span></button>"
    }).join("") + (t.account ? '<span class="quiet">' + kit.esc(M.accountOf(t)) + "</span>" : "")
  }

  function build(t) {
    M.$("view").was = null
    M.$("view").innerHTML =
      '<div class="thread"><div id="tools"></div>' +
      '<div class="col g8"><h1 class="title">' + kit.esc(M.subject(t)) + '</h1><div id="chips" class="row wraps chips"></div></div>' +
      '<div id="due"></div>' +
      (t.summary ? kit.notice({ title: T("In short"), text: t.summary, icon: t.important ? "bell" : "sparkles", tone: t.important ? "warn" : "quiet" }) : "") +
      '<div id="messages" class="col g12"></div>' +
      '<div id="sends" class="col g8"></div>' +
      '<div id="refs" class="col g8"></div>' +
      '<form class="compose" id="reply"></form></div>'
    M.buildReply(t)
    kit.referencesPanel(M.$("refs"), recordOf(t))
  }

  /* To task: the Convert to menu, a ticket first; what it makes links back to the thread. */
  M.convert = function (t) {
    kit.convertMenu({
      record: recordOf(t),
      title: M.subject(t),
      body: (t.summary || t.snippet || t.text || "") + "\n\n" + T("From {name}", { name: M.name(t) }),
      email: t.from_email || "",
      source: "Inbox",
      done: function () { if (M.$("refs")) kit.referencesPanel(M.$("refs"), recordOf(t)) },
    })
  }

  /* Share: a mention of the thread, which a ticket, a comment or a chat turns into a link
     back to it (and lists under Mentioned in). */
  function share(t) {
    var text = "[" + M.subject(t).replace(/[[\]]/g, " ") + "](" + recordOf(t) + ")"
    rev0.call("clipboard.write", { text: text }).then(function () {
      kit.toast(T("Link copied: paste it in a ticket, a comment or a chat"))
    }, function (e) { M.complain(M.errText(e)) })
  }

  /* Remind me: later today, tomorrow morning, next Monday, or a time you pick. */
  function at(days, hour) {
    var d = new Date()
    d.setDate(d.getDate() + days)
    d.setHours(hour, 0, 0, 0)
    return d
  }

  M.askRemind = function (t) {
    var soon = new Date(Date.now() + 3 * 3600000)
    var monday = at((8 - new Date().getDay()) % 7 || 7, 9)
    var picks = [[T("Later today"), soon], [T("Tomorrow morning"), at(1, 9)], [T("Next week"), monday]]
    var d = kit.dialog('<div class="col g8 menu"><span class="lab">' + T("Remind me") + '</span><strong class="b">' + kit.esc(M.subject(t)) + "</strong>" +
      picks.map(function (p, i) {
        return kit.button({ label: p[0] + " \u00b7 " + M.moment(p[1].toISOString()), icon: "alarm-clock", kind: "ghost", attrs: { "data-at": i } })
      }).join("") +
      '<label class="ask">' + T("Or when") + '<input class="in" type="datetime-local" name="when"></label>' +
      '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Set"), kind: "pri", attrs: { "data-set": true } }) + "</div></div>")
    d.root.addEventListener("click", function (e) {
      var pick = e.target.closest("[data-at]")
      var set = e.target.closest("[data-set]")
      var when = pick ? picks[Number(pick.getAttribute("data-at"))][1] : set ? kit.date(d.root.querySelector("input").value) : null
      if (!when) return
      d.close()
      M.remind(t, when.toISOString())
    })
  }

  document.addEventListener("click", function (e) {
    var t = M.thread
    var hit = function (name) { return e.target.closest("[" + name + "]") }
    if (hit("data-back")) return M.back()
    if (!t || !M.openId || !M.$("view").contains(e.target)) return
    if (hit("data-done")) M.done(t)
    else if (hit("data-remind")) M.askRemind(t)
    else if (hit("data-prev")) M.step(-1)
    else if (hit("data-next")) M.step(1)
    else if (hit("data-menu")) more(t, hit("data-menu"))
    else if (hit("data-gmail")) openGmail(t)
    else if (hit("data-person")) M.searchFor(hit("data-person").getAttribute("data-person"))
    else if (hit("data-reread")) {
      M.forgetMails(t)
      M.drawThread()
    }
  })

  /* A newer mail on the thread you have open waits on you until you do something here: the page
     may be open with nobody before it. */
  function here(e) {
    if (e.isTrusted && M.openId && M.thread && M.thread.fresh) M.seen(M.thread)
  }
  document.addEventListener("pointerdown", here, true)
  document.addEventListener("keydown", here, true)

  /* The thread as a record of the Inbox's Mail share: what mentions it shows under it, and
     a ticket, an issue or a deal made from it links back. */
  function recordOf(t) { return "record:inbox/threads/" + encodeURIComponent(t.id) }
  M.recordOf = recordOf

  M.newThread = function () { built = null }

  /* No row for it: the load failed, or no read has brought it yet. */
  function missing() {
    built = null
    M.put(M.$("view"), kit.empty({ icon: M.trouble ? "triangle-alert" : "mail", title: M.trouble ? T("This mail could not load") : T("This mail is not here yet"),
      text: M.trouble || T("It shows once a read brings it in."),
      action: '<span class="row wraps centre">' + kit.button({ label: T("Back to the list"), kind: "ghost", attrs: { "data-back": true } }) +
        (M.trouble ? kit.button({ label: T("Try again"), icon: "refresh-cw", attrs: { "data-again": true } }) : kit.button({ label: T("Read now"), icon: "refresh-cw", attrs: { "data-refresh": true } })) + "</span>" }))
  }

  M.drawThread = function () {
    var t = M.thread
    if (!t) return missing()
    if (built !== t.id) {
      // The same conversation, with your other account's row in front since a read: what is being
      // written stays where it is, and the mail that came waits as any other does.
      var same = !!built && M.holds(t, built)
      if (same) M.moveReply(t)
      else build(t)
      built = t.id
      rev0.at(M.threadPath(t.id), M.subject(t))
      if (!same) M.seen(t).catch(function (e) { M.complain(M.errText(e)) })
    }
    /* Done and Remind change what the toolbar and the reminder say: both follow each draw. */
    M.put(M.$("tools"), toolbar(t))
    M.put(M.$("chips"), people(t))
    M.put(M.$("due"), t.remind_at ? kit.notice({ title: t.due ? T("Reminder") : T("Reminder set for {when}", { when: M.at(t.remind_at) }), icon: "alarm-clock", tone: t.due ? "warn" : "quiet" }) : "")
    M.put(M.$("messages"), mails(t))
    M.put(M.$("sends"), M.sentCards(t, M.mails(t).mails))
    M.drawReply(t)
  }
})()
