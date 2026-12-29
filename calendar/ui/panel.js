/* Calendar app: an event's details beside the days, with its guests, its CRM contact and a
   Calls room. Uses window.Cal and the bridge, rev0. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var kit = window.kit
  var esc = kit.esc
  var panel = document.getElementById("panel")
  var shown = null

  var ANSWERS = { accepted: [T("Accepted"), "quiet"], declined: [T("Declined"), "bad-text"], tentative: [T("Maybe"), "quiet"], needsAction: [T("No answer yet"), "quiet"] }
  var STAGES = { lead: T("Lead"), qualified: T("Qualified"), proposal: T("Proposal"), won: T("Won") }

  Cal.panelEvent = function () { return shown }

  Cal.closePanel = function () {
    shown = null
    panel.hidden = true
    Cal.put(panel, [])
  }

  function trouble(text) { kit.toast(text, { icon: "triangle-alert", ms: 6000 }) }

  function guests(e) {
    if (!e.attendees.length) return ""
    return '<section class="col g8"><h3 class="lab">' + T("Guests") + '</h3><ul class="col g8">' + e.attendees.map(function (a) {
      var contact = Cal.people.of(a.email)
      var name = a.name || (contact && contact.title) || a.email
      var answer = ANSWERS[a.status]
      return '<li class="row top">' + kit.avatar(name) + '<span class="sp">' + esc(name) +
        (a.email && a.email !== name ? '<span class="quiet mail">' + esc(a.email) + "</span>" : "") + "</span>" +
        (answer ? '<span class="' + answer[1] + '">' + answer[0] + "</span>" : "") + "</li>"
    }).join("") + "</ul></section>"
  }

  function contactCard(contact) {
    var f = contact.fields || {}
    var stage = STAGES[f.stage] || (f.stage && String(f.stage))
    var words = [f.title, f.company].filter(Boolean).join(", ")
    return '<section class="col g8"><h3 class="lab">' + T("In the CRM") + '</h3><button type="button" class="card press" data-crm="' + esc(contact.key) + '">' +
      '<span class="row">' + kit.avatar(contact.title, { size: "l" }) + '<span class="col"><span class="b">' + esc(contact.title) + "</span>" +
      (words ? '<span class="quiet">' + esc(words) + "</span>" : "") + "</span></span>" +
      (f.deal ? '<span class="m">' + esc(f.deal) + "</span>" : "") +
      (stage ? kit.line([f.value == null ? "" : kit.number(f.value), stage]) : "") + "</button></section>"
  }

  function html(e) {
    var who = Cal.people.withWho(e)
    var contact = who && Cal.people.of(who.email)
    var name = who && (who.name || (contact && contact.title) || who.email)
    return '<div class="col g16"><div class="row top"><span class="dot sq lead" style="--c:' + kit.color(Cal.tone(e)) + '"></span>' +
      '<h2 class="name sp">' + esc(e.title) + "</h2>" + kit.button({ icon: "x", kind: "ghost", title: T("Close"), attrs: { "data-close": true } }) + "</div>" +
      '<dl class="kv"><dt title="' + T("When") + '">' + kit.icon("clock") + "</dt><dd>" + esc(Cal.whenText(e)) + "</dd>" +
      (e.location ? '<dt title="' + T("Where") + '">' + kit.icon("map-pin") + "</dt><dd>" + esc(e.location) + "</dd>" : "") +
      (e.organizer ? '<dt title="' + T("Organizer") + '">' + kit.icon("user") + "</dt><dd>" + esc(e.organizer) + "</dd>" : "") +
      (e.account ? '<dt title="' + T("Account") + '">' + kit.icon("calendar-days") + "</dt><dd>" + esc(e.account) + "</dd>" : "") + "</dl>" +
      (Cal.quietText(e) ? '<p class="quiet">' + esc(Cal.quietText(e)) + "</p>" : "") +
      (e.clash ? '<div class="notice clash">' + kit.icon("triangle-alert") + "<span>" + esc(T("Clashes with {events}", { events: e.clashWith.join(", ") })) + "</span></div>" : "") +
      (who ? kit.button({ label: T("Open a Calls room"), icon: "video", kind: "pri", title: T("With {name}", { name: name }), attrs: { "data-room": true } }) : "") +
      (contact ? contactCard(contact) : "") + guests(e) +
      (Cal.people.note ? '<p class="quiet">' + esc(Cal.people.note) + "</p>" : "") +
      (e.description ? '<section class="col g8"><h3 class="lab">' + T("Notes") + '</h3><p class="words">' + esc(e.description) + "</p></section>" : "") +
      (e.url ? kit.button({ label: T("Open in your calendar"), icon: "arrow-up-right", kind: "ghost", attrs: { "data-link": true } }) : "") + "</div>"
  }

  Cal.showDetails = function (e) {
    var at = shown && shown.id === e.id ? panel.scrollTop : 0
    shown = e
    Cal.put(panel, [["event", html(e)]])
    panel.hidden = false
    panel.scrollTop = at
    Cal.people.lookUp(e).then(function (found) { if (found && shown === e) Cal.draw() })
  }

  /** Opens (or reopens) the event's Calls room, then the Calls app on it. */
  function openRoom(e, button) {
    var who = Cal.people.withWho(e) || {}
    var room = "cal-" + Cal.hash(e.id)
    button.disabled = true
    rev0.call("shares.call", {
      share: "calls.rooms",
      action: "open",
      params: { room: room, title: e.title, with_name: who.name || who.email || "", with_email: who.email || "", starts_at: e.start.toISOString() },
    }).then(function () {
      kit.toast(T("The room is ready"))
      return rev0.call("open", { url: "/?app=calls&path=/rooms/" + encodeURIComponent(room) })
    }).catch(function (err) {
      var code = err && err.code
      var absent = code === "not_found" || code === "unavailable" || (code === "not_allowed" && /calls/i.test(err.message || ""))
      trouble(absent ? T("Calls is not installed on this board, so a room cannot be opened.") : T("Opening the Calls room failed: {why}", { why: Cal.say(err) }))
    }).then(function () { button.disabled = false })
  }

  panel.addEventListener("click", function (ev) {
    var button = ev.target.closest("button")
    if (!button || !shown) return
    var go = null
    if (button.hasAttribute("data-close")) Cal.select(null)
    else if (button.hasAttribute("data-room")) openRoom(shown, button)
    else if (button.hasAttribute("data-link")) go = shown.url
    else if (button.hasAttribute("data-crm")) go = "/?app=crm&path=/contacts/" + encodeURIComponent(button.getAttribute("data-crm"))
    if (go) rev0.call("open", { url: go }).catch(function (err) { trouble(T("It could not be opened: {why}", { why: Cal.say(err) })) })
  })
})()
