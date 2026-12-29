/* The answer to the open thread: who gets it, written above Send where it can be changed, the
   words, and Draft with AI, which goes on under what you typed. What you type is kept by the
   board under `reply:ID`; what the page itself put in the box (a draft, a mail to correct, Reply
   to all) is kept on the thread's row, so both are there after a look at another app. */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit
  // By the row the answer is kept on (rowOf), what the page put in its box: { all, answers, to, cc, body }, and `begun`, the
  // mail your words are for. With each, how its row says it.
  var put = {}
  var words = {} // by row too, what stands in its box as far as you typed
  var drafting = {}
  var leaving = {}
  var box = null // the one on the page: { id, thread, to, cc }, as the page filled them, and `mail`

  function form() { return M.$("reply") }
  function field(name) { return form().elements[name] }

  /** The row its answer is kept on: of a conversation in two of your accounts, the one it was
      begun on, whichever is in front now. The box on the page keeps the one it was made with. */
  function rowOf(t) { return box && box.thread === t.id ? box.id : t.words || t.id }

  /** What the page knows is ahead of its row until a load that began after the write; from then
      on the row is right: another window may have sent the answer. */
  function kept(t) {
    var id = rowOf(t)
    var k = put[id]
    if (k && (k.busy || M.loads < k.until || k.row === (t.answer || ""))) return k.says
    k = put[id] = { row: t.answer || "", says: {}, until: 0 }
    try { k.says = JSON.parse(t.answer || "{}") } catch (e) { /* nothing of ours */ }
    return k.says
  }

  function keep(id, change) {
    var says = change ? Object.assign({}, (put[id] || {}).says, change) : {}
    var k = (put[id] = { row: change ? JSON.stringify(says) : "", says: says, busy: true, until: 0 })
    return rev0.call("db.exec", { sql: "UPDATE thread SET answer = ?2 WHERE id = ?1", params: [id, k.row] }).then(function () {
      k.busy = false
      k.until = M.loads + 2
    }, function () {})
  }

  function forget(id) { ["", ":to", ":cc"].forEach(function (part) { rev0.forget("reply:" + id + part) }) }

  /** Words of the page's own in a field: what somebody types after them is kept over them. */
  function fill(area, text) {
    area.value = text
    rev0.forget(area.getAttribute("data-keep"))
    area.dispatchEvent(new Event("input"))
  }

  /* ---------- the box ---------- */

  function who(name, label) {
    return '<div class="to" data-row="' + name + '"><span class="quiet">' + label + '</span><textarea rows="1" name="' + name + '" aria-label="' + label + '" data-keep="reply:' + kit.esc(box.id) + ":" + name + '" inputmode="email" autocapitalize="off" autocomplete="off" spellcheck="false"></textarea>' +
      (name === "to" ? kit.button({ label: T("Copies"), kind: "ghost", size: "sm", attrs: { "data-copies": true } }) : "") + "</div>"
  }

  M.buildReply = function (t) {
    box = { id: t.words || t.id, thread: t.id, to: null, cc: null, copies: false, mail: null }
    form().innerHTML = '<div id="mode"></div>' + who("to", T("To")) + who("cc", T("Copies")) + '<div id="told"></div>' +
      '<textarea rows="3" name="body" aria-label="' + T("Reply") + '" data-keep="reply:' + kit.esc(box.id) + '"></textarea>' +
      '<p class="bad-text" role="alert" hidden></p>' +
      '<footer class="wraps">' + kit.button({ icon: "sparkles", kind: "ghost", size: "sm", label: T("Draft reply"), attrs: { "data-draft": true } }) +
      '<span id="goes" class="quiet sp"></span><button type="submit" class="btn pri">' + kit.icon("send") + T("Send") + "</button></footer>"
    field("body").value = words[box.id] = kept(t).body || ""
    kit.grow(field("body"), 420)
    kit.grow(field("to"), 120)
    kit.grow(field("cc"), 120)
    form().addEventListener("input", function (e) {
      complain("")
      if (e.target.name !== "body") return warn(M.thread)
      words[box.id] = e.target.value
      // Emptied by you: the draft that was there does not come back.
      if (!e.target.value.trim()) {
        box.mail = null
        if (kept(M.thread).body) keep(box.id, { body: "" })
      } else if (e.isTrusted && !box.mail) begin(M.thread, M.lastMail(M.thread))
    })
    form().onsubmit = function (e) {
      e.preventDefault()
      send(M.thread)
    }
  }

  /** The other account's row came in front of the open conversation: the box stays as it is. */
  M.moveReply = function (t) {
    box.thread = t.id
    box.mail = null
  }

  function complain(text) {
    var said = form().querySelector("[role=alert]")
    said.textContent = text
    said.hidden = !text
  }

  /** The people as the page proposes them, unless somebody changed the row. */
  function propose(name, list) {
    var area = field(name)
    var text = list.join(", ")
    if (box[name] === text) return
    // Not `fill`: words kept for this row still wait for it (rev0.forget would let them go).
    if (box[name] === null || area.value === box[name]) {
      area.value = text
      area.dispatchEvent(new Event("input"))
    }
    box[name] = text
  }

  /* ---------- which mail it answers ---------- */

  /** Your words are for this mail, also after a look at another app. */
  function begin(t, mail) {
    box.mail = mail
    if (mail.id && kept(t).begun !== mail.id) keep(rowOf(t), { begun: mail.id })
  }

  function group(mail, t) { return JSON.stringify(M.whom(mail, !!kept(t).all, M.own())) }

  /** The last mail of the thread; the one before, when you began to answer it and the last one
      would send your words to somebody else. */
  function answered(t) {
    var last = M.lastMail(t)
    box.newer = null
    if (!field("body").value.trim()) return last
    var got = M.mails(t)
    var id = box.mail ? box.mail.id : kept(t).begun
    if (!id || id === last.id) return last
    var first = box.mail || (got.fresh ? got.mails : []).filter(function (m) { return m.id === id })[0]
    // People written by hand for that mail are not the last one's.
    var mine = kept(t).to && kept(t).answers === id
    if (!first || (!mine && group(first, t) === group(last, t))) return last
    box.newer = last
    return (box.mail = first)
  }

  function copies(shown) {
    form().querySelector('[data-row="cc"]').hidden = !shown
    form().querySelector("[data-copies]").hidden = shown
  }

  function signedOut(t) { return M.signedOut().filter(function (a) { return String(a.id) === t.account_id })[0] }

  /* What to know before it leaves: an address nobody reads, an account that cannot send. */
  function warn(t) {
    var to = M.addresses(field("to").value).list
    var deaf = to.filter(M.deaf)[0]
    var out = signedOut(t)
    M.put(M.$("told"), (deaf ? '<p class="row warn-text">' + kit.icon("triangle-alert") + '<span class="sp">' + kit.esc(T("Nobody reads {address}. Write to a person instead.", { address: deaf })) + "</span></p>" : "") +
      (box.newer ? kit.hint({ icon: "mail", text: box.newer.mine ? T("You wrote in this thread meanwhile. Your words still answer the mail before.") : T("{name} wrote meanwhile. Your words still answer the mail before.", { name: box.newer.from.name || box.newer.from.email }), action: kit.button({ label: T("Answer the new mail"), attrs: { "data-newer": true } }) }) : "") +
      (out ? kit.hint({ icon: "triangle-alert", text: T("{account} needs a new sign in before it can send.", { account: out.account }), action: kit.button({ label: T("Sign in again"), attrs: { "data-settings": true } }) }) : ""))
    form().querySelector("[type=submit]").disabled = !!out || !!leaving[rowOf(t)]
  }

  M.drawReply = function (t) {
    if (!box || box.thread !== t.id) return
    var mail = answered(t)
    var was = kept(t)
    var own = M.own()
    var one = M.whom(mail, false, own)
    var all = M.whom(mail, true, own)
    // A mail taken back to correct it keeps its own people, as long as it answers the same mail.
    var mine = was.to && was.answers === mail.id
    var to = mine ? was : was.all ? all : one
    M.put(M.$("mode"), all.cc.length ? '<div class="seg" role="group" aria-label="' + T("Who gets it") + '">' +
      [[false, T("Reply")], [true, T("Reply to all ({count})", { count: all.to.length + all.cc.length })]].map(function (m) {
        return '<button type="button" data-all="' + (m[0] ? 1 : 0) + '" aria-pressed="' + (!!was.all === m[0]) + '">' + kit.esc(m[1]) + "</button>"
      }).join("") + "</div>" : "")
    // Shown before it is filled: a row that is hidden has no height to grow to.
    copies(true)
    propose("to", to.to)
    propose("cc", to.cc)
    copies(box.copies || !!field("cc").value)
    var first = (mail.mine ? mail.to[0] : mail.from) || {}
    field("body").placeholder = T("Reply to {name}", { name: (first.name || "").split(/\s+/)[0] || to.to[0] || M.name(t) })
    M.put(M.$("goes"), kit.esc(t.account ? T("It goes from {account} when you press Send.", { account: t.account }) : T("It goes from your mail account when you press Send.")))
    var b = form().querySelector("[data-draft]")
    b.disabled = !!drafting[rowOf(t)]
    M.put(b.querySelector("span") || b, kit.esc(drafting[rowOf(t)] ? T("Drafting a reply...") : T("Draft reply")))
    warn(t)
  }

  M.focusReply = function () { if (form()) field("body").focus() }

  /** A mail that did not leave, back in the box to be corrected, over what is typed there. */
  M.putBack = function (mail) {
    var here = !!form() && !!box && !!M.thread && box.thread === M.thread.id && M.holds(M.thread, mail.thread_id)
    var id = here ? box.id : mail.thread_id
    var typed = here ? field("body").value.trim() : ((put[id] || {}).says || {}).body || ""
    var body = mail.body + (typed && typed !== mail.body ? "\n\n" + typed : "")
    keep(id, { to: mail.to, cc: mail.cc, answers: mail.answers, begun: mail.answers, body: body })
    if (!here) return
    fill(field("body"), body)
    box.to = box.cc = box.mail = null
    M.drawReply(M.thread)
    M.focusReply()
  }

  /* ---------- Draft with AI ---------- */

  /** Four fifths of a text, by whole signs: half an emoji is a broken one. */
  function shorter(text) {
    var signs = Array.from(text)
    return signs.slice(0, Math.floor(signs.length * 0.8)).join("")
  }

  /** The mails as the model reads them, within what one question of a page may weigh. */
  function said(t) {
    var room = 200000
    return (M.mails(t).mails || []).slice(-20).reverse().map(function (m) {
      var text = M.bare(m.text)
      while (text && new TextEncoder().encode(text).length > room) text = shorter(text)
      room -= new TextEncoder().encode(text).length
      return { from: m.from.name || m.from.email, at: m.at, text: text }
    }).filter(function (m) { return m.text }).reverse()
  }

  function under(typed, body) { return typed.trim() ? typed.replace(/\s+$/, "") + "\n\n" + body : body }

  function draft(t) {
    var typed = field("body").value
    var mail = answered(t)
    var id = rowOf(t)
    words[id] = typed
    drafting[id] = true
    M.drawReply(t)
    kit.job("draft", { thread_id: t.id, messages: said(t), typed: typed }).then(function (answer) {
      var body = (answer && answer.body) || ""
      if (!body) return
      // You may have typed on, or be on another mail by now: the draft goes to its own.
      var here = open()
      var text = under(here ? field("body").value : words[id], body)
      keep(id, { body: text, begun: mail.id })
      if (here) {
        fill(field("body"), text)
        return M.focusReply()
      }
      rev0.forget("reply:" + id)
      kit.toast(T("Your reply to {name} is drafted", { name: M.name(t) }), { icon: "sparkles", ms: 8000, action: { label: T("Open the mail"), run: function () { M.open(t.id) } } })
    }).catch(function (e) {
      M.complain(T("No reply drafted: {why}", { why: M.errText(e) }))
    }).then(function () {
      delete drafting[id]
      if (open()) M.drawReply(M.thread)
    })
    function open() { return !!M.openId && !!M.thread && !!box && box.id === id && !!form() }
  }

  /* ---------- Send ---------- */

  function subject(t) { return /^\s*(re|r\u00e9f?|aw)\s*:/i.test(t.subject || "") ? t.subject : ("Re: " + (t.subject || "")).trim() }

  function send(t) {
    var button = form().querySelector("[type=submit]")
    var id = box.id
    if (!t || button.disabled || leaving[id]) return
    var body = field("body").value.trim()
    var to = M.addresses(field("to").value)
    var cc = M.addresses(field("cc").value)
    var wrong = to.wrong.concat(cc.wrong)[0]
    var mail = answered(t)
    if (!body) return M.focusReply()
    if (wrong || !to.list.length) {
      complain(wrong ? T("{address} is not an address.", { address: wrong }) : T("Write the address it goes to."))
      return field(wrong && !to.wrong.length ? "cc" : "to").focus()
    }
    if (!mail.id) return complain(T("This thread has no message to reply to yet. Read your mail again first."))
    // Until it is written down the box still holds it: another press is the same mail.
    button.disabled = leaving[id] = true
    M.send({
      thread_id: t.id, answers: mail.id, account_id: t.account_id, account: t.account,
      to: to.list, cc: cc.list.filter(function (a) { return to.list.indexOf(a) < 0 }), subject: subject(t), body: body,
    }, function () {
      delete leaving[id]
      forget(id)
      keep(id, null)
      if (box.id !== id || !form()) return
      fill(field("body"), "")
      box.to = box.cc = box.mail = null
      if (M.thread) M.drawReply(M.thread)
    }).then(M.saidSent, function (e) {
      delete leaving[id]
      M.complain(T("Your reply was not sent: {why}", { why: M.errText(e) }))
    }).then(function () {
      if (form() && M.thread) warn(M.thread)
    })
  }

  document.addEventListener("click", function (e) {
    var t = M.thread
    if (!t || !form() || !form().contains(e.target)) return
    var all = e.target.closest("[data-all]")
    if (all) {
      box.to = box.cc = null
      rev0.forget("reply:" + box.id + ":to")
      rev0.forget("reply:" + box.id + ":cc")
      keep(box.id, { all: all.getAttribute("data-all") === "1", to: null, cc: null })
      M.drawReply(t)
    } else if (e.target.closest("[data-copies]")) {
      box.copies = true
      M.drawReply(t)
      field("cc").focus()
    } else if (e.target.closest("[data-newer]")) {
      begin(t, M.lastMail(t))
      box.to = box.cc = null
      M.drawReply(t)
    } else if (e.target.closest("[data-draft]")) draft(t)
  })
})()
