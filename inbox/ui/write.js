/* Write a new mail: from which account, to whom, about what, and the words. It goes when you
   press Send, as an answer does (send.js); what is typed is kept until it went. */
(function () {
  "use strict"

  var M = window.Inbox
  var kit = window.kit
  var NAMES = ["to", "cc", "subject", "body"]

  /* The people you write with, offered as an address is typed: the CRM's, then who wrote. */
  function known(list) {
    return M.rows("SELECT email, json_extract(record, '$.title') AS name FROM contact LIMIT 300").then(function (contacts) {
      return M.rows("SELECT from_email AS email, from_name AS name, MAX(last_at) AS at FROM thread WHERE noise = 0 AND from_email != '' GROUP BY from_email ORDER BY at DESC LIMIT 300").then(function (people) {
        var seen = {}
        list.innerHTML = contacts.concat(people).filter(function (p) { return !seen[p.email] && (seen[p.email] = true) }).map(function (p) {
          return '<option value="' + kit.esc(p.email) + '">' + kit.esc(p.name || p.email) + "</option>"
        }).join("")
      })
    }).catch(function () { /* nobody offered: the address is typed */ })
  }

  function box(label, input) {
    return '<label class="ask">' + kit.esc(label) + input + "</label>"
  }

  /* A mail filled from elsewhere keeps its words under a name of its own: what was typed for
     somebody else never lands in it. */
  function keyOf(fill) {
    if (!fill) return "new"
    var n = 5381
    JSON.stringify(fill).split("").forEach(function (c) { n = (Math.imul(n, 33) ^ c.charCodeAt(0)) >>> 0 })
    return "new:" + n.toString(36)
  }

  function from(mail) {
    if (M.accounts.length < 2) return ""
    return box(T("From"), '<select class="in" name="from">' + M.accounts.map(function (a) {
      return '<option value="' + kit.esc(a.id) + '"' + (String(a.id) === String(mail.account_id || "") ? " selected" : "") + ">" + kit.esc(a.account) + "</option>"
    }).join("") + "</select>")
  }

  /* The mail that is being written, for Write after a look at another app: what filled its window
     ({ mail }), the account picked in it and the one it takes the place of (`once`). The words
     typed are the board's to keep. */
  function begun() { try { return JSON.parse(M.state.writing || "{}") } catch (e) { return {} } }
  function keep(what) {
    var row = JSON.stringify(what)
    if (row === (M.state.writing || "{}")) return
    M.state.writing = row
    rev0.call("db.exec", { sql: "INSERT INTO state (key, value) VALUES ('writing', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value", params: [row] }).catch(function () {})
  }

  /** The window for a new mail; `mail` ({ to, cc, subject, body, account_id }) fills it, and takes
      the place of the one sent as `once`. */
  M.write = function (mail, once) {
    // Which accounts there are is known once the page has loaded.
    if (M.loaded) return open(mail, once)
    return M.load().then(function () { return M.loaded ? open(mail, once) : M.complain(M.trouble) })
  }

  var shown = null // the window on the page: { key, close, focus }

  function open(mail, once) {
    var was = begun()
    var last = keyOf(was.mail)
    var filled = mail && (String(mail.to || "") || mail.subject || mail.body) ? mail : null
    if (!filled && was.mail) {
      filled = was.mail
      once = was.once
    }
    var key = keyOf(filled)
    var values = Object.assign({}, filled, was.account_id && key === last ? { account_id: was.account_id } : {})
    // Two windows with the same words would keep neither.
    if (shown && shown.key === key) return shown.focus()
    if (shown) shown.close()
    var writing = { mail: filled || undefined, once: once || undefined, account_id: values.account_id || undefined }
    if (filled) keep(writing)
    var keys = { to: key + ":to", cc: key + ":cc", subject: key + ":subject", body: key }
    var d = kit.dialog('<form class="col g12" novalidate><h2 class="head">' + kit.esc(T("New mail")) + "</h2>" + from(values) +
      box(T("To"), '<input class="in" name="to" type="email" multiple list="known" autocomplete="off">') + '<datalist id="known"></datalist>' +
      box(T("Copies"), '<input class="in" name="cc" type="email" multiple list="known" autocomplete="off">') +
      box(T("Subject"), '<input class="in" name="subject" type="text">') +
      box(T("Message"), '<textarea class="in" name="body" rows="7"></textarea>') +
      '<div class="told"></div><p class="bad-text" role="alert" hidden></p>' +
      '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) +
      '<button type="submit" class="btn pri">' + kit.icon("send") + "<span>" + kit.esc(T("Send")) + "</span></button></div></form>", function () {
      // Closed by you or sent: nothing is being written any more.
      shown = null
      keep({})
    })
    var leaving = false
    var form = d.root.querySelector("form")
    var fields = form.elements
    var button = form.querySelector("[type=submit]")
    var said = form.querySelector("[role=alert]")
    NAMES.forEach(function (name) {
      fields[name].value = [].concat(values[name] || "").join(name === "body" || name === "subject" ? "" : ", ")
      fields[name].setAttribute("data-keep", keys[name])
    })
    kit.grow(fields.body, 320)
    known(form.querySelector("datalist"))
    var first = values.to && values.to.length ? fields.body : fields.to
    shown = { key: key, close: d.close, focus: function () { first.focus() } }
    first.focus()

    function complain(text, field) {
      said.textContent = text
      said.hidden = !text
      if (field) field.focus()
    }

    /* The account it goes from, and what stands in its way. */
    function sender() { return fields.from ? M.accounts.filter(function (a) { return String(a.id) === fields.from.value })[0] : M.accounts[0] }

    function warn() {
      var account = sender()
      var out = account && M.signedOut().indexOf(account) >= 0
      var deaf = M.addresses(fields.to.value).list.filter(M.deaf)[0]
      M.put(form.querySelector(".told"), (out ? kit.hint({ icon: "triangle-alert", text: T("{account} needs a new sign in before it can send.", { account: account.account }), action: kit.button({ label: T("Sign in again"), attrs: { "data-settings": true } }) }) : "") +
        (deaf ? '<p class="row warn-text">' + kit.icon("triangle-alert") + '<span class="sp">' + kit.esc(T("Nobody reads {address}. Write to a person instead.", { address: deaf })) + "</span></p>" : ""))
      button.disabled = !!out || leaving
    }

    form.addEventListener("input", function (e) {
      if (e.target === fields.from) {
        writing.account_id = fields.from.value
        keep(writing)
      }
      warn()
    })
    warn()
    form.querySelector("[data-no]").onclick = d.close
    form.onsubmit = function (e) {
      e.preventDefault()
      if (button.disabled) return
      var to = M.addresses(fields.to.value)
      var cc = M.addresses(fields.cc.value)
      if (to.wrong.length || !to.list.length) return complain(to.wrong.length ? T("{address} is not an address.", { address: to.wrong[0] }) : T("Write the address it goes to."), fields.to)
      if (cc.wrong.length) return complain(T("{address} is not an address.", { address: cc.wrong[0] }), fields.cc)
      if (!fields.body.value.trim()) return complain(T("Write a message first."), fields.body)
      complain("")
      button.disabled = leaving = true
      var account = sender()
      var old = writing.once && M.sends.filter(function (s) { return s.once === writing.once })[0]
      ;(old ? M.drop(old) : Promise.resolve()).then(function () { return M.send({
        account_id: account ? String(account.id) : "", account: account ? account.account : "",
        to: to.list, cc: cc.list.filter(function (a) { return to.list.indexOf(a) < 0 }), subject: fields.subject.value.trim(), body: fields.body.value.trim(),
      }, function () {
        NAMES.forEach(function (name) { rev0.forget(keys[name]) })
        d.close()
      }) }).then(M.saidSent, function (err) {
        button.disabled = leaving = false
        ;(form.isConnected ? complain : M.complain)(T("Your mail was not sent: {why}", { why: M.errText(err) }))
      })
    }
  }
})()
