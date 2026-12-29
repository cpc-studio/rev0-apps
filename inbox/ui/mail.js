/* One thread as Gmail tells it: every mail with all its words, read through the account it came
   to, who an answer goes to, and which words of a mail are only the mails before it. */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit
  var read = {} // by thread and its last message: { waiting, mails, fresh, error }
  var kept = {} // by thread: the last of them that was read

  /** Asks the mail role for `tool`, through the account of `t`. */
  M.mail = function (t, tool, args) {
    return rev0.call("tools.call", Object.assign({ role: "mail", tool: tool, arguments: args }, t.account_id ? { account: t.account_id } : {})).then(answerOf)
  }

  /* A tool's answer read loosely: JSON, a JSON string, or MCP content holding JSON. */
  function loose(v) {
    if (v == null) return v
    if (typeof v === "string") {
      var s = v.trim()
      if (s[0] === "{" || s[0] === "[") { try { return loose(JSON.parse(s)) } catch (e) { return v } }
      return v
    }
    if (Array.isArray(v) && v.length && v.every(function (p) { return p && p.type === "text" && typeof p.text === "string" })) {
      return loose(v.map(function (p) { return p.text }).join(""))
    }
    if (typeof v === "object" && !Array.isArray(v) && Array.isArray(v.content) && v.messages === undefined) return loose(v.content)
    return v
  }

  function answerOf(a) {
    var r = loose(a && a.result)
    return r != null && r !== "" ? r : loose(a && a.text)
  }

  /* ---------- people ---------- */

  function person(who, names) {
    if (who && typeof who === "object") return { name: who.name || "", email: kit.people.email(who.email || who.address || "") }
    var m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(String(who || ""))
    var email = kit.people.email(m ? m[2] : who)
    return { name: (m && m[1].trim()) || names[email] || (email ? "" : String(who || "")), email: email }
  }

  function people(list, names) {
    return kit.people.list(list).map(function (one) { return person(one, names) }).filter(function (p) { return p.email || p.name })
  }

  /** Your own addresses: the accounts, and who sent the mail you sent. */
  M.own = function () {
    var own = {}
    var kept = []
    try { kept = JSON.parse(M.state.own || "[]") } catch (e) { /* none kept yet */ }
    M.accounts.map(function (a) { return a.account }).concat(kept).forEach(function (a) { if (kit.people.email(a)) own[kit.people.email(a)] = true })
    return own
  }

  /** Whom an answer to `mail` goes to: where the mail asks for answers, else who wrote it; the
      others of it as copies when everybody is answered. Your own addresses are left out, and a
      thread whose last mail is yours goes to the people you wrote to. */
  M.whom = function (mail, all, own) {
    var of = function (list) { return (list || []).map(function (p) { return p.email }).filter(Boolean) }
    var others = function (list) { return list.filter(function (a, i) { return !own[a] && list.indexOf(a) === i }) }
    var first = mail.mine ? of(mail.to) : of(mail.reply_to).length ? of(mail.reply_to) : of([mail.from])
    var to = others(first).length ? others(first) : first
    var rest = mail.mine ? of(mail.cc) : of(mail.to).concat(of(mail.cc))
    return { to: to, cc: all ? others(rest).filter(function (a) { return to.indexOf(a) < 0 }) : [] }
  }

  /** The mail an answer is written to: the last one of the thread. */
  M.lastMail = function (t) {
    var got = read[keyOf(t)] || {}
    if (got.fresh && got.mails.length && got.mails[got.mails.length - 1].id) return got.mails[got.mails.length - 1]
    try { if (t.last_mail) return JSON.parse(t.last_mail) } catch (e) { /* a row of before: its sender */ }
    return { id: t.message_id, from: { name: t.from_name, email: t.from_email }, to: [], cc: [], reply_to: [], mine: false }
  }

  /** The addresses somebody typed: { list, wrong }, a name before one or not. */
  M.addresses = function (text) {
    var parts = String(text || "").split(/[,;\n]+/).map(function (p) { return p.trim() }).filter(Boolean)
    var list = parts.map(kit.people.email)
    return { list: list.filter(function (a, i) { return a && list.indexOf(a) === i }), wrong: parts.filter(function (p, i) { return !list[i] }) }
  }

  /** Whether nobody reads what is written to this address, by its own name. */
  M.deaf = function (address) { return /(^|[._+-])(no[._-]?reply|do[._-]?not[._-]?reply|ne[._-]?pas[._-]?repondre|mailer(-daemon)?|bounces?)([._+-]|@)/i.test(address) }

  /* ---------- the words ---------- */

  /** A web version as a person reads it. The document it is parsed in runs and loads nothing. */
  function plain(html) {
    var doc = new DOMParser().parseFromString(String(html), "text/html")
    doc.querySelectorAll("script, style, title, template, noscript, [hidden], [style*='display:none' i], [style*='display: none' i]").forEach(function (el) { el.remove() })
    var out = ""
    /* Where a link leads, beside its words, as the board's own sign in tells it. */
    function leads(node, from) {
      var words = out.slice(from).trim()
      var to = node.getAttribute("href") || ""
      if (!words || !/^https?:\/\/[^\s<>]{1,2000}$/i.test(to) || words.indexOf(to.replace(/^https?:\/\/|\/$/gi, "")) >= 0) return
      var end = /\s*$/.exec(out)[0]
      out = out.slice(0, out.length - end.length) + " <" + to + ">" + end
    }
    ;(function walk(node) {
      if (node.nodeType === 3) return (out += node.data.replace(/\s+/g, " "))
      var block = /^(P|DIV|TR|H[1-6]|TABLE|UL|OL|BLOCKQUOTE|SECTION|ARTICLE|HEADER|FOOTER)$/.test(node.nodeName)
      if (node.nodeName === "BR") return (out += "\n")
      if (node.nodeName === "IMG") return (out += node.getAttribute("alt") || "")
      if (node.nodeName === "LI") out += "\n- "
      var from = out.length
      node.childNodes.forEach(walk)
      if (node.nodeName === "A") leads(node, from)
      if (block) out += /^(P|H[1-6]|TABLE|UL|OL|BLOCKQUOTE)$/.test(node.nodeName) ? "\n\n" : "\n"
      else if (node.nodeName === "TD") out += " "
    })(doc.body)
    return out.replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim()
  }

  /** A mail's words as they are read, its addresses links. One that stands beside its words
      (`the menu <https://...>`) says only the site it leads to; the board shows it whole before it opens. */
  M.linked = function (text) {
    return String(text).split(/(<https?:\/\/[^\s<>]+>|https?:\/\/[^\s<>"]+)/i).map(function (part, i) {
      if (i % 2 === 0) return kit.esc(part)
      var beside = part.charAt(0) === "<"
      var url = beside ? part.slice(1, -1) : part.replace(/[.,;:!?'\u2019\u00bb]+$/, "")
      if (!beside && url.indexOf("(") < 0) url = url.replace(/[)\]]+[.,;:]*$/, "")
      var site = url.replace(/^https?:\/\//i, "").replace(/[/?#].*$/, "").replace(/^.*@/, "")
      return '<a href="' + kit.esc(url) + '" title="' + kit.esc(url) + '">' + kit.esc(beside || url.length > 60 ? site : url) + "</a>" + (beside ? "" : kit.esc(part.slice(url.length)))
    }).join("")
  }

  /** The words alone, for a line or a model: no address of a program between them. */
  M.bare = function (text) { return String(text || "").replace(/\s*<https?:\/\/[^\s<>]+>/gi, "") }

  var WROTE = /^\s*(on|le|am|el|il|op)\b[\s\S]{4,400}(wrote|a \u00e9crit|schrieb|escribi\u00f3|ha scritto|schreef)[^\n]{0,80}:\s*$/i
  var ORIGINAL = /^\s*(-{2,}|_{5,})\s*(original message|message d['\u2019]origine|urspr\u00fcngliche nachricht)?\s*(-{2,})?\s*$/i
  var FROM = /^\s*\*?(from|de|von)\s?:\*?\s+\S/i
  var SENT = /^\s*\*?(sent|envoy\u00e9|date|gesendet)\s?(le)?\s?:/i

  /** Where the mails before this one start in its text, or -1: "On Monday, Nora wrote:", the
      header Outlook copies, or lines that all start with ">". An answer written between the
      quoted lines is one text, and so is a mail that was forwarded. */
  function quoteAt(lines) {
    for (var i = 0; i < lines.length; i++) {
      var rest = lines.slice(i)
      var head = WROTE.test(rest[0]) ? 1 : WROTE.test(rest.slice(0, 2).join(" ")) ? 2 : WROTE.test(rest.slice(0, 3).join(" ")) ? 3 : 0
      var copied = FROM.test(rest[0]) && rest.slice(1, 5).some(function (l) { return SENT.test(l) })
      var ruled = ORIGINAL.test(rest[0]) && rest.slice(1, 6).some(function (l) { return FROM.test(l) })
      if (!head && !copied && !ruled && !/^\s*>/.test(rest[0])) continue
      var marks = rest.slice(head).filter(function (l) { return l.trim() })
      var quoted = marks.filter(function (l) { return /^\s*>/.test(l) }).length
      if (quoted && quoted < marks.length) return -1
      return i
    }
    return -1
  }

  /** { own, quoted }: a long history is folded, never cut. */
  M.unquoted = function (text, subject) {
    var lines = String(text || "").split("\n")
    var at = /^\s*(fwd?|tr|wg)\s*:/i.test(subject || "") ? -1 : quoteAt(lines)
    var own = at < 0 ? "" : lines.slice(0, at).join("\n").trim()
    return own ? { own: own, quoted: lines.slice(at).join("\n").trim() } : { own: String(text || "").trim(), quoted: "" }
  }

  /* ---------- a thread ---------- */

  function letter(m, own) {
    var names = {}
    ;(m.addressDisplayNames || []).forEach(function (n) { names[String(n.emailAddress || "").toLowerCase()] = String(n.displayName || "") })
    var labels = m.labelIds || []
    var from = person(m.sender || m.from, names)
    var text = m.plaintextBody || m.plainTextBody || m.body || m.text || (m.htmlBody ? plain(m.htmlBody) : "")
    return {
      id: String(m.id || ""),
      at: m.date || (m.internalDate ? new Date(Number(m.internalDate)).toISOString() : null),
      from: from,
      to: people(m.toRecipients || m.to, names),
      cc: people(m.ccRecipients || m.cc, names),
      reply_to: people(m.replyTo, names),
      mine: labels.indexOf("INBOX") < 0 && labels.indexOf("UNREAD") < 0 && (labels.indexOf("SENT") >= 0 || !!own[from.email]),
      subject: m.subject || "",
      text: String(text || m.snippet || "").trim(),
      files: (m.attachments || []).map(function (f) { return String((f && (f.filename || f.name)) || "") }),
      whole: !!text,
    }
  }

  function keyOf(t) { return t.id + " " + (t.message_id || t.last_at) }

  function threadOf(t, format) {
    return M.mail(t, "get_thread", { threadId: t.gmail_id || t.id, messageFormat: format }).then(function (r) {
      var list = (r && (r.messages || (r.thread && r.thread.messages))) || (Array.isArray(r) ? r : [])
      return list.map(function (m) { return letter(m, M.own()) })
    })
  }

  /** The whole of one mail: a thread too long for one answer, or a mail with a web version only. */
  function wholeOf(t, mail) {
    return M.mail(t, "get_message", { messageId: mail.id, messageFormat: "FULL_CONTENT" }).then(function (m) {
      return m && m.id ? Object.assign(mail, letter(m, M.own())) : mail
    })
  }

  /** What is known of a thread's mails; what is not known yet is asked for, once. */
  M.mails = function (t) {
    var key = keyOf(t)
    if (read[key]) return read[key]
    // A newer mail on a thread that is read already: its other mails stay on the page meanwhile.
    var got = (read[key] = { waiting: true, mails: (kept[t.id] || {}).mails })
    threadOf(t, "PLAIN_TEXT").catch(function (e) {
      if (!e || e.code !== "too_large") throw e
      return threadOf(t, "MINIMAL")
    }).then(function (mails) {
      var last = mails[mails.length - 1]
      // The last mail is the one that is read: it is asked for on its own when its words are cut.
      if (!last || last.whole || !last.id) return mails
      return wholeOf(t, last).then(function () { return mails }, function () { return mails })
    }).then(function (mails) {
      got.mails = mails
      got.fresh = true
      kept[t.id] = got
    }, function (e) { got.error = M.errText(e) }).then(function () {
      got.waiting = false
      if (M.openId === t.id) M.drawThread()
    })
    return got
  }

  /** The words of an older mail, once it is unfolded. */
  M.readMail = function (t, id) {
    var got = read[keyOf(t)] || {}
    var mail = (got.mails || []).filter(function (m) { return m.id === id })[0]
    if (!mail || mail.whole || mail.asked) return
    mail.asked = true
    wholeOf(t, mail).catch(function () {}).then(function () {
      mail.asked = false
      if (M.openId === t.id) M.drawThread()
    })
  }

  M.forgetMails = function (t) { delete read[keyOf(t)] }

  /** Where Gmail shows it, in the account it came to. */
  M.gmail = function (account, place) {
    return "https://mail.google.com/mail/" + (account ? "?authuser=" + encodeURIComponent(account) : "") + "#" + place
  }
})()
