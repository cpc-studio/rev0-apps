/* Issues app: next steps other apps offer, each to create as an issue or to dismiss.
   Create is your Send: the issue is created at once and the offer leaves the list. An offer
   whose issue was drafted without your click shows as a draft, with Send and Discard. */
(function () {
  "use strict"

  var M = window.Issues
  var kit = window.kit
  var Prefs = window.Prefs
  var busy = {} // offers something happens to: { id: { word: what the button says meanwhile } }
  var decides = {} // offers whose next press is the person's own decision: { id: the job's answer }

  function actions(p, waits) {
    var off = { disabled: !!busy[p.id] }
    var doing = busy[p.id] && busy[p.id].word
    if (waits) {
      return '<span class="quiet">' + kit.esc(T("Not created yet: it goes to {service} when you press Send.", { service: Prefs.serviceName() })) + '</span><span class="sp"></span>' +
        kit.button({ label: T("Discard"), kind: "ghost", attrs: Object.assign({ "data-discard": p.id }, off) }) +
        kit.button({ label: doing || T("Send"), icon: "send", kind: "you", attrs: Object.assign({ "data-send": p.id }, off) })
    }
    var unsure = M.unsure["offer:" + p.id]
    var place = Prefs.place()
    return kit.button({ label: doing || (unsure ? M.againLabel(decides[p.id]) : T("Create the issue")), icon: "plus", attrs: Object.assign({ "data-create": p.id }, off) }) +
      kit.button({ label: T("Dismiss"), kind: "ghost", attrs: { "data-dismiss": p.id } }) +
      (unsure ? '<span class="bad-text">' + M.unsureHtml("issue", decides[p.id], M.newestLink()) + "</span>"
        : place ? '<span class="quiet">' + kit.esc(T("It is created in {place}.", { place: place })) + "</span>" : "")
  }

  function card(p) {
    var waits = p.status === "waiting"
    return '<article class="sheet offer"><div class="row top">' + kit.avatar(p.source || "App", { size: "l", company: true }) +
      '<div class="sp"><h2 class="name">' + kit.esc(p.title) + '</h2><p class="said">' +
      kit.esc([p.source ? T("From {source}", { source: T.said(p.source) }) : "", M.moment(p.created_at)].filter(Boolean).join(", ")) + "</p></div>" +
      (waits ? kit.pill(T("Draft"), { tone: "warn" }) : "") + "</div>" +
      (p.body ? '<p class="words">' + kit.esc(p.body) + "</p>" : "") + '<div class="row wraps">' + actions(p, waits) + "</div></article>"
  }

  function offer(id) { return M.offers.filter(function (p) { return p.id === id })[0] }

  function fail(text) { kit.toast(text, { icon: "triangle-alert", ms: 7000 }) }

  /** Runs `work` for the offer `id` with its buttons off, the one pressed saying `word`, then
      reads the app again. */
  function busyWith(id, word, work) {
    busy[id] = { word: word }
    M.draw()
    return work().then(null, function () {}).then(function () {
      delete busy[id]
      return M.load()
    })
  }

  function created(answer) {
    kit.toast(answer.waiting ? T("Kept as a draft: send it from this app's menu") : answer.found ? T("It was there already: nothing was sent twice")
      : T("Created in {place}", { place: Prefs.place() }), { ms: 5000 })
  }

  function create(id) {
    busyWith(id, T("Creating..."), function () {
      return M.deliver("create", "offer:" + id, { proposal_id: id, sure: !!decides[id] }).then(function (answer) {
        decides[id] = M.decides(answer) ? answer : undefined
        if (!answer.unsure) created(answer)
      }).catch(function (e) { fail(T("The issue was not created: {why}", { why: M.plain(e) })) })
    })
  }

  /* The draft's issue was created: it is in the list from now on, and the offer leaves it. */
  function made(id, result) {
    return kit.job("create", { proposal_id: id, made: result || {} }).then(function (answer) {
      if (answer && answer.ok === false) throw answer
    }).catch(function () { return rev0.call("db.exec", { sql: "DELETE FROM proposal WHERE id = ?1", params: [id] }) })
  }

  /* It is an offer again; `doubt`: its draft, when nobody knows whether its issue was
     created, so the next press looks first. */
  function again(id, doubt) {
    var offer = M.offers.filter(function (p) { return p.id === id })[0] || {}
    var statements = [{ sql: "UPDATE proposal SET status = 'new', outbox_id = NULL WHERE id = ?1", params: [id] }]
    if (doubt) {
      statements.push({
        sql: "INSERT OR REPLACE INTO leaving (key, once, words, left_at) VALUES (?1, ?2, ?3, ?4)",
        params: ["offer:" + id, doubt.once || "", JSON.stringify([offer.title || "", offer.body || ""]), new Date().toISOString()],
      })
    }
    return rev0.call("db.batch", { statements: statements })
  }

  /* The draft's Send: the issue goes now, and the offer leaves the list. */
  function send(id) {
    var p = offer(id)
    if (!p || !p.outbox_id) return
    busyWith(id, T("Creating..."), function () {
      return rev0.call("outbox.send", { id: Number(p.outbox_id) }).then(function (answer) {
        if (!answer || answer.sent === false) return M.syncDrafts()
        created({})
        return made(id, answer.result)
      }).catch(function (e) {
        fail(T("The issue was not created: {why}", { why: M.plain(e) }))
        return M.syncDrafts()
      })
    })
  }

  /* The draft's Discard: nothing is created, and the offer can be created again. */
  function discard(id) {
    var p = offer(id)
    if (!p || !p.outbox_id) return
    busyWith(id, "", function () {
      return rev0.call("outbox.discard", { id: Number(p.outbox_id) }).then(null, function () {}).then(function () {
        return again(id)
      }).catch(function (e) { fail(T("The draft was not discarded: {why}", { why: M.plain(e) })) })
    })
  }

  /** A draft decided elsewhere takes what became of it: sent leaves the list, declined or
      failed is an offer again, and one nobody knows of says so. Resolves once the app's rows
      say it. */
  M.syncDrafts = function () {
    return rev0.call("db.query", { sql: "SELECT id, outbox_id FROM proposal WHERE status = 'waiting' AND outbox_id IS NOT NULL" }).then(function (found) {
      var rows = found.rows || []
      if (!rows.length) return
      return rev0.call("outbox.list", { limit: 200 }).then(function (items) {
        var byId = {}
        ;(items || []).forEach(function (it) { byId[String(it.id)] = it })
        return Promise.all(rows.map(function (r) {
          var it = byId[String(r[1])]
          if (!it || it.state === "waiting") return null
          return it.state === "sent" ? made(r[0], it.result) : again(r[0], it.state === "unsure" ? it : null)
        }))
      })
    }).catch(function () {})
  }

  function dismiss(id) {
    rev0.call("db.exec", { sql: "UPDATE proposal SET status = 'dismissed' WHERE id = ?1", params: [id] }).then(M.load, function (e) {
      kit.toast(T("It could not be dismissed: {why}", { why: M.plain(e) }), { icon: "triangle-alert", ms: 6000 })
    })
  }

  function wire(box, attr, run) {
    Array.prototype.forEach.call(box.querySelectorAll("[" + attr + "]"), function (b) {
      b.onclick = function () { run(Number(b.getAttribute(attr))) }
    })
  }

  M.drawOffers = function (box) {
    box.innerHTML = M.offers.length ? '<div class="wrap offers">' + M.offers.map(card).join("") + "</div>"
      : kit.empty({ icon: "sparkles", title: T("Nothing offered to you"), text: T("Other apps offer next steps here, such as the follow ups of a call. Each waits until you create it or dismiss it.") })
    wire(box, "data-create", create)
    wire(box, "data-send", send)
    wire(box, "data-discard", discard)
    wire(box, "data-dismiss", dismiss)
  }
})()
