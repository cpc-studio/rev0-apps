/* Who a thread is from: their CRM record, their deal and their other mail. On a board with no
   CRM the panel keeps what the mail says. */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit
  var CRM = "crm.leads"
  var STAGES = { lead: [T("Lead"), "k2"], qualified: [T("Qualified"), "k1"], proposal: [T("Proposal"), "warn"], won: [T("Won"), "ok"] }

  var about = null // of the person shown: { id, reads, contact, filed_at, others, known }
  var asking = ""
  var shown = null // what the panel is about, for its buttons

  function mailOf(t) { return kit.people.email((t && t.from_email) || "") }

  function record(text) { try { return JSON.parse(text || "null") } catch (e) { return null } }

  /* What the panel shows beyond the line: their record, their other mail, and who else of the
     thread the CRM knows (jobs/contacts.js keeps its people here). */
  function look(t) {
    var key = t.id + " " + M.loads
    if (asking === key) return
    asking = key
    var mails = JSON.stringify(M.peopleOf(t).map(function (p) { return kit.people.email(p.email || "") }).filter(Boolean))
    Promise.all([
      M.rows("SELECT contact, filed_at FROM line WHERE id = ?1", [t.id]),
      mailOf(t) ? M.rows("SELECT id, subject, last_at FROM line WHERE from_email = ?1 AND id != ?2 ORDER BY last_at DESC LIMIT 5", [mailOf(t), t.id]) : [],
      M.openId ? M.rows("SELECT email FROM contact WHERE email IN (SELECT value FROM json_each(?1))", [mails]) : [],
    ]).then(function (out) {
      if (asking !== key) return
      var known = {}
      out[2].forEach(function (r) { known[r.email] = true })
      about = { id: t.id, contact: record(out[0][0] && out[0][0].contact), filed_at: out[0][0] && out[0][0].filed_at, others: out[1], known: known }
      if (M.openId && M.thread) M.drawThread()
      draw(t)
    }, function () { asking = "" })
  }

  function of(t) { return about && about.id === t.id ? about : {} }

  M.inCrm = function (email) { return !!(about && about.known && about.known[kit.people.email(email || "")]) }

  /* Their open deal: its name, else its stage where the CRM shares no more than that yet. */
  M.dealOf = function (contact) {
    var f = (contact && contact.fields) || {}
    if (!f.stage) return null
    var stage = STAGES[f.stage] || [String(f.stage), "quiet"]
    return { name: f.deal || stage[0], named: !!f.deal, stage: stage[0], tone: stage[1], value: f.value }
  }

  function dealCard(deal) {
    if (!deal || !deal.named) return ""
    return '<button type="button" class="card press" data-crm><span class="b">' + kit.esc(deal.name) + "</span>" +
      kit.line([deal.value == null ? "" : kit.number(deal.value), deal.stage]) + "</button>"
  }

  function facts(contact) {
    var f = contact.fields || {}
    var deal = M.dealOf(contact)
    return kit.facts([
      ["building-2", T("Company"), kit.esc(f.company || "")],
      ["briefcase", T("Title"), kit.esc(f.title || "")],
      ["circle-dot", T("Stage"), deal && !deal.named ? kit.esc(deal.stage) : ""],
      ["clock", T("Last reply"), f.last_reply ? kit.esc(kit.day(f.last_reply)) : ""],
    ]) + dealCard(deal)
  }

  /* In the list the mail is answered from here; an open thread has its own buttons for it. */
  function buttons(t, contact) {
    var open = !!M.openId
    var at = of(t).filed_at
    var filed = at ? '<p class="row quiet">' + kit.icon("check") + kit.esc(T("Filed on this contact {when}", { when: M.at(at) })) + "</p>" : ""
    return '<div class="row wraps">' + (open ? "" : kit.button({ label: T("Reply"), kind: "pri", title: "R", attrs: { "data-reply": true } }) +
      kit.button({ label: t.done ? T("Back in the views") : T("Done"), title: "E", attrs: { "data-end": true } })) +
      (open && contact ? kit.button({ label: T("Open in the CRM"), attrs: { "data-crm": true } }) : "") +
      (open && !contact ? "" : kit.button({ icon: "ellipsis", kind: "ghost", title: T("More"), attrs: { "data-more": true } })) + "</div>" + filed
  }

  function more(t, contact, button) {
    kit.menu(button, [
      contact && { label: of(t).filed_at ? T("File again in the CRM") : T("File in the CRM"), icon: "file-plus", run: function () { fileMail(t, contact) } },
      contact && !M.openId && { label: T("Open in the CRM"), icon: "arrow-up-right", run: function () { openCrm(contact) } },
      !M.openId && { label: T("Remind me"), icon: "alarm-clock", run: function () { M.askRemind(t) } },
      !M.openId && { label: T("Convert to"), icon: "circle-check", run: function () { M.convert(t) } },
    ])
  }

  function recent(t) {
    var others = of(t).others || []
    if (!others.length) return ""
    return '<section class="col g4"><h3 class="lab">' + T("Other mail from them") + "</h3>" + others.map(function (x) {
      return '<button type="button" class="other row" data-id="' + kit.esc(x.id) + '"><span class="sp">' + kit.esc(M.subject(x)) + '</span><span class="quiet">' + kit.esc(M.short(x.last_at)) + "</span></button>"
    }).join("") + "</section>"
  }

  function draw(t) {
    var box = M.$("person")
    box.hidden = !t
    if (!t) return
    var contact = of(t).contact
    var crm = contact ? facts(contact) : t.crm ? "" : M.state.crm ? '<p class="quiet">' + T("Not in the CRM.") + "</p>" : ""
    shown = { t: t, contact: contact }
    M.put(box, '<div class="col g16"><div class="col g8 top">' + M.avatar(t, "xl") + '<div class="col"><h2 class="head">' + kit.esc(M.name(t)) + "</h2>" +
      (t.from_name && t.from_email ? '<span class="quiet mail">' + kit.esc(t.from_email) + "</span>" : "") + "</div></div>" +
      (M.openId ? "" : '<div class="k-say">' + kit.esc(M.first(t.text) || M.subject(t)) + "</div>") + crm + buttons(t, contact) + recent(t) + "</div>")
  }

  document.addEventListener("click", function (e) {
    var hit = function (name) { return e.target.closest("[" + name + "]") }
    if (!shown || !M.$("person").contains(e.target)) return
    if (hit("data-crm")) openCrm(shown.contact)
    else if (hit("data-more")) more(shown.t, shown.contact, hit("data-more"))
    else if (hit("data-end")) M.done(shown.t)
    else if (hit("data-reply")) M.reply(shown.t)
  })

  M.drawPerson = function (t) {
    draw(t)
    if (t) look(t)
  }

  function openCrm(contact) {
    rev0.call("open", { url: "/?app=crm&path=/contacts/" + encodeURIComponent(contact.key) }).catch(function (e) {
      kit.toast(T("Could not open the CRM: {why}", { why: M.errText(e) }), { icon: "triangle-alert", ms: 6000 })
    })
  }

  function fileMail(t, contact) {
    rev0.call("shares.call", {
      share: CRM,
      key: String(contact.key),
      action: "add_note",
      params: { text: "Mail: " + (t.subject || "") + ": " + (t.snippet || t.text || ""), source: "mail", at: t.last_at, record: "record:inbox/threads/" + encodeURIComponent(t.id) },
    }).then(function () {
      return rev0.call("db.exec", { sql: "UPDATE thread SET filed_at = ?1 WHERE id = ?2", params: [new Date().toISOString(), t.id] })
    }).then(function () {
      kit.toast(T("Added to {name}'s notes in the CRM", { name: contact.title }))
    }, function (e) {
      kit.toast(T("Could not file it in the CRM: {why}", { why: M.errText(e) }), { icon: "triangle-alert", ms: 6000 })
    })
  }
})()
