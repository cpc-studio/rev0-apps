/* Beside the open chat: its CRM contact and their deal (file the chat on them, add a deal,
   link another contact), their mail from the Inbox, their events in the Calendar, and what
   mentions the chat on the board. With no CRM, Inbox or Calendar a part simply stays out. */
(function () {
  "use strict"

  var M = window.Messaging
  var kit = window.kit
  var STAGES = { lead: T("Lead"), qualified: T("Qualified"), proposal: T("Proposal"), won: T("Won") }
  var mail = {} // by address: { items } once the Inbox answered, { waiting } before

  function loadMail(address) {
    var key = String(address || "").trim().toLowerCase()
    if (!key || mail[key]) return
    mail[key] = { waiting: true, items: [] }
    rev0.call("shares.find", { share: "inbox.threads", query: key, limit: 8, page: 0 }).then(function (r) {
      var items = ((r && r.records) || []).filter(function (t) { return kit.people.sameEmail((t.fields && t.fields.from_email) || "", key) })
      mail[key] = { items: items }
    }, function () {
      mail[key] = { off: true, items: [] }
    }).then(M.drawSide)
  }

  function who(c, contact) {
    var f = (contact && contact.fields) || {}
    var name = f.name || (contact && contact.title) || M.name(c)
    return '<div class="col g8 top">' + kit.avatar(name, { size: "xl", company: !!c.is_group }) + '<div class="col"><h2 class="head">' + kit.esc(name) + "</h2>" +
      '<span class="quiet">' + kit.esc(f.title || (c.is_group ? T("Group chat") : c.phone) || "") + "</span></div></div>"
  }

  function contactCard(c, contact) {
    if (!contact) {
      if (!M.leads.length || c.is_group) return ""
      return '<p class="quiet">' + T("Not in the CRM.") + '</p><div class="row wraps">' + kit.button({ label: T("Add to the CRM"), attrs: { "data-add": true } }) +
        kit.button({ label: T("Link a contact"), kind: "ghost", attrs: { "data-relink": true } }) + "</div>"
    }
    var f = contact.fields || {}
    var stage = f.stage ? STAGES[f.stage] || String(f.stage) : ""
    return kit.facts([
      ["building-2", T("Company"), kit.esc(f.company || "")],
      ["mail", T("Email"), kit.esc(f.email || "")],
      ["clock", T("Last reply"), f.last_reply ? kit.esc(kit.day(f.last_reply)) : ""],
    ]) +
      (f.deal || stage ? '<button type="button" class="card press" data-crm><span class="b">' + kit.esc(f.deal || stage) + "</span>" +
        kit.line([f.value == null ? "" : kit.number(f.value), f.deal ? stage : ""]) + "</button>" : "") +
      '<div class="row wraps">' + kit.button({ label: filing(c), attrs: { "data-file": true } }) +
      kit.button({ icon: "ellipsis", kind: "ghost", title: T("More"), attrs: { "data-menu": true } }) + "</div>" +
      (c.filed_at ? '<p class="row quiet">' + kit.icon("check") + kit.esc(T("Filed {when}", { when: kit.when(c.filed_at) })) + "</p>" : "")
  }

  function filing(c) { return c.filed_at ? T("File again in the CRM") : T("File in the CRM") }

  function beyond(c, contact) {
    return [
      { label: T("Open in the CRM"), icon: "arrow-up-right", run: function () { openCrm(contact) } },
      { label: T("Link another"), icon: "link", run: function () { linkContact(c) } },
    ]
  }

  function more(c, contact, button) { kit.menu(button, beyond(c, contact)) }

  /** What the contact's card offers, for the chat's own menu where the card has no room. */
  M.crmLines = function (c) {
    if (getComputedStyle(M.$("side")).display !== "none") return []
    var contact = M.contactOf(c)
    if (contact) return ["-", { label: filing(c), icon: "contact", run: function () { file(c, contact, {}) } }].concat(beyond(c, contact))
    if (!M.leads.length || c.is_group) return []
    return ["-", { label: T("Add to the CRM"), icon: "contact", run: function () { addContact(c) } }, { label: T("Link a contact"), icon: "link", run: function () { linkContact(c) } }]
  }

  function openCrm(contact) { open("/?app=crm&path=/contacts/" + encodeURIComponent(contact.key), T("the CRM")) }

  /* Their mail from any of their emails, newest first. */
  function mailOf(contact) {
    var all = { waiting: false, off: true, items: [] }
    var seen = {}
    M.addressesOf(contact).emails.forEach(function (address) {
      loadMail(address)
      var got = mail[String(address).trim().toLowerCase()] || { waiting: true, items: [] }
      all.waiting = all.waiting || !!got.waiting
      all.off = all.off && !!got.off
      got.items.forEach(function (t) { if (!seen[t.key]) { seen[t.key] = true; all.items.push(t) } })
    })
    all.items.sort(function (a, b) { return String((b.fields || {}).last_at || "").localeCompare(String((a.fields || {}).last_at || "")) })
    return all
  }

  function mailCard(contact) {
    var address = contact && contact.fields && contact.fields.email
    if (!M.addressesOf(contact).emails.length) return ""
    var got = mailOf(contact)
    if (got.off) return ""
    var rows = got.waiting ? kit.loading(2) : got.items.length ? got.items.map(function (t) {
      var f = t.fields || {}
      return '<button type="button" class="other col" data-mail="' + kit.esc(t.key) + '"><span class="row"><span class="b sp cut">' + kit.esc(f.subject || t.title || T("(no subject)")) +
        '</span><time class="quiet">' + kit.esc(f.last_at ? kit.when(f.last_at) : "") + '</time></span><span class="quiet cut">' + kit.esc(f.snippet || "") + "</span></button>"
    }).join("") : '<p class="quiet">' + kit.esc(T("No mail from {address}.", { address: address || M.addressesOf(contact).emails[0] })) + "</p>"
    return '<section class="col g8"><span class="lab">' + T("Their mail") + "</span>" + rows + "</section>"
  }

  /* Their events: a guest or the organizer is one of their emails (kit.people). */
  function eventsOf(c, contact) {
    if (!contact) return []
    var me = M.addressesOf(contact)
    return M.events.filter(function (ev) {
      var e = ev.fields || {}
      var guests = []
      try { guests = JSON.parse(e.attendees || "[]") } catch (err) { guests = [] }
      var emails = (Array.isArray(guests) ? guests : []).map(function (g) { return g && g.email }).concat([e.organizer])
      return kit.people.match({ emails: emails }, me) === "same"
    }).slice(0, 4)
  }

  function calendarCard(c, contact) {
    var list = eventsOf(c, contact)
    return '<section class="col g8"><span class="lab">' + T("Calendar") + "</span>" +
      (list.length ? list.map(function (ev) {
        var e = ev.fields || {}
        return '<div class="ev col"><span class="b">' + kit.esc(e.title || ev.title) + '</span><span class="quiet">' + kit.esc(e.start_at ? kit.when(e.start_at) : "") + "</span></div>"
      }).join("") : '<p class="quiet">' + T("No event with them.") + "</p>") +
      kit.button({ label: T("Schedule on the calendar"), icon: "calendar-days", size: "sm", attrs: { "data-schedule": true } }) + "</section>"
  }

  var shownFor = null

  M.drawSide = function () {
    var box = M.$("side")
    var c = M.current()
    box.hidden = !c
    if (!c) {
      shownFor = null
      return
    }
    var contact = M.contactOf(c)
    box.innerHTML = '<div class="col g16">' + who(c, contact) + contactCard(c, contact) + mailCard(contact) + calendarCard(c, contact) +
      '<section id="refs" class="col g8"></section></div>'
    kit.referencesPanel(M.$("refs"), M.recordOf(c))
    shownFor = c.jid
  }

  function linkContact(c) {
    var options = M.leads.map(function (r) {
      var f = r.fields || {}
      return '<option value="' + kit.esc(r.key) + '">' + kit.esc((f.name || r.title) + (f.company ? ", " + f.company : "")) + "</option>"
    }).join("")
    var d = kit.dialog('<div class="col g12"><h2 class="name">' + T("Link a contact") + "</h2>" +
      '<label class="ask">' + T("Contact") + '<select class="pick" name="lead">' + options + "</select></label>" +
      '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) +
      kit.button({ label: T("Link"), kind: "pri", attrs: { "data-yes": true } }) + "</div></div>")
    d.root.querySelector("[data-no]").onclick = d.close
    d.root.querySelector("[data-yes]").onclick = function () {
      var key = d.root.querySelector("select").value
      var lead = M.leads.filter(function (r) { return String(r.key) === String(key) })[0]
      if (!lead) return
      var f = lead.fields || {}
      rev0.call("db.exec", {
        sql: "INSERT INTO chat_crm_link (chat_jid, crm_key, crm_name, crm_email, linked_at) VALUES (?1, ?2, ?3, ?4, ?5) " +
          "ON CONFLICT(chat_jid) DO UPDATE SET crm_key = excluded.crm_key, crm_name = excluded.crm_name, crm_email = excluded.crm_email, linked_at = excluded.linked_at",
        params: [c.jid, String(lead.key), String(f.name || lead.title || ""), String(f.email || ""), new Date().toISOString()],
      }).then(function () {
        d.close()
        kit.toast(T("Linked to {name}", { name: f.name || lead.title }))
        return M.load()
      }, function (e) { M.complain(M.errText(e)) })
    }
  }

  function file(c, contact, button) {
    button.disabled = true
    rev0.call("shares.call", {
      share: "crm.leads", key: String(contact.key), action: "add_note",
      params: { text: "WhatsApp (" + M.name(c) + "): " + (c.summary || M.words(c.last_message_preview, c.last_kind, c.last_seconds)), source: "note", at: c.last_message_at || new Date().toISOString() },
    }).then(function () {
      return rev0.call("db.exec", { sql: "UPDATE chat SET filed_at = ?1 WHERE jid = ?2", params: [new Date().toISOString(), c.jid] })
    }).then(function () {
      kit.toast(T("Added to {name}'s notes in the CRM", { name: contact.title }))
    }, function (e) {
      button.disabled = false
      M.complain(T("Could not file it in the CRM: {why}", { why: M.errText(e) }))
    })
  }

  /* The CRM adds contacts through its agent tool: an agent takes the chat and adds them. */
  function addContact(c) {
    rev0.call("agent.handoff", {
      goal: "Add the WhatsApp contact in the data to the CRM with crm__add_contact",
      data: { chat: { name: c.name, phone: c.phone, summary: c.summary }, recent_messages: (M.messages[c.jid] || []).slice(-6).map(function (m) { return { from_me: !!m.is_from_me, text: M.words(m.body, m.kind, m.seconds), at: m.timestamp } }) },
    }).then(function () { kit.toast(T("An agent is adding them to the CRM")) }, function (e) { M.complain(M.errText(e)) })
  }

  function open(url, what) {
    rev0.call("open", { url: url }).catch(function (e) { M.complain(T("Could not open {what}: {why}", { what: what, why: M.errText(e) })) })
  }

  M.$("side").addEventListener("click", function (e) {
    var c = M.current()
    if (!c || c.jid !== shownFor) return
    var contact = M.contactOf(c)
    var at = function (name) { return e.target.closest("[" + name + "]") }
    if (at("data-file") && contact) file(c, contact, at("data-file"))
    else if (at("data-crm") && contact) openCrm(contact)
    else if (at("data-menu") && contact) more(c, contact, at("data-menu"))
    else if (at("data-relink")) linkContact(c)
    else if (at("data-add")) addContact(c)
    else if (at("data-schedule")) M.schedule(c, null)
    else if (at("data-mail")) open("/?app=inbox&path=/threads/" + encodeURIComponent(at("data-mail").getAttribute("data-mail")), T("the Inbox"))
  })
})()
