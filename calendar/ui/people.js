/* Calendar app: which guests the CRM knows, through the crm.leads share. On a board with no
   CRM, or where this app may not read it, Cal.people.on stays false and nothing is marked. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var PAGE = 100
  var known = {}
  var asked = {}
  var people = (Cal.people = { on: false, note: "" })

  function key(email) { return String(email || "").trim().toLowerCase() }

  function find(query, page) {
    return rev0.call("shares.find", { share: "crm.leads", query: query, limit: PAGE, page: page }).then(function (res) {
      var records = (res && res.records) || []
      people.on = true
      people.note = ""
      records.forEach(function (r) {
        if (r.fields && r.fields.email) known[key(r.fields.email)] = r
      })
      return records.length
    })
  }

  /** The contacts, five pages at most; never rejects. */
  people.load = function () {
    function next(page) {
      return find("", page).then(function (n) { return n === PAGE && page < 4 ? next(page + 1) : null })
    }
    return next(0).catch(function (err) {
      var absent = ["not_found", "unavailable", "not_allowed"].indexOf(err && err.code) !== -1
      people.note = absent ? "" : T("The CRM could not be read: {why}", { why: Cal.say(err) })
    })
  }

  /** The CRM record of this email, or null. */
  people.of = function (email) { return known[key(email)] || null }

  /** Looks up the guests that the pages read at the start did not hold; answers if any was new. */
  people.lookUp = function (event) {
    var missing = event.attendees.map(function (a) { return key(a.email) }).filter(function (k) {
      return k && k !== key(event.organizer) && !known[k] && !asked[k]
    })
    if (!people.on || !missing.length) return Promise.resolve(false)
    return Promise.all(missing.map(function (k) {
      asked[k] = true
      return find(k, 0).catch(function () { asked[k] = false })
    })).then(function () { return missing.some(function (k) { return known[k] }) })
  }

  /** Who the event is with: a CRM contact first, else the first other guest. */
  people.withWho = function (event) {
    var guests = event.attendees.filter(function (a) { return a.email && key(a.email) !== key(event.organizer) })
    return guests.filter(function (a) { return known[key(a.email)] })[0] || guests[0] || event.attendees[0] || null
  }

  /** The event's CRM contact, or null. */
  people.contact = function (event) {
    var who = people.withWho(event)
    return who ? people.of(who.email) : null
  }
})()
