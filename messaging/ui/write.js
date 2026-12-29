/* A message to one of your chats, from anywhere in the app: who, then the words. The chat picked
   is the one written to, by its id: a name that several chats have is never sent to by itself.
   What is typed is kept until it went. */
(function () {
  "use strict"

  var M = window.Messaging
  var kit = window.kit
  var typed = { to: "", body: "", jid: null }

  function digits(text) { return String(text || "").replace(/\D/g, "").replace(/^0+/, "") }

  function isNumber(text) { return /^\+?[\d\s().-]{6,}$/.test(text.trim()) }

  /* The chats of a whole name or number. */
  function named(text) {
    var said = M.fold(text)
    if (!said) return []
    return M.chats.filter(function (c) { return M.fold(M.name(c)) === said || (isNumber(text) && c.phone && digits(c.phone) === digits(text)) })
  }

  /* Those the text may mean, the latest first. */
  function offered(text) {
    var said = M.fold(text)
    if (!said) return []
    var number = /\d{3}/.test(text) && /^[+\d\s().-]+$/.test(text.trim()) ? digits(text) : ""
    return M.chats.filter(function (c) {
      return M.fold(M.name(c)).indexOf(said) >= 0 || (number && digits(c.phone).indexOf(number) >= 0)
    }).slice(0, 8)
  }

  /* A chat to tell from the others: its name, its number and its last words. */
  function line(c) {
    var said = M.words(c.last_message_preview, c.last_kind, c.last_seconds)
    return kit.avatar(M.name(c), { size: "m", company: !!c.is_group }) +
      '<span class="col"><span class="b">' + kit.esc(M.name(c)) + '</span><span class="quiet">' + kit.esc(c.is_group ? T("Group chat") : c.phone !== M.name(c) ? c.phone : "") + "</span></span>" +
      '<span class="quiet last">' + kit.esc(said) + "</span>"
  }

  M.write = function () {
    var d = kit.dialog('<form class="col g12" novalidate><h2 class="head">' + kit.esc(T("New message")) + "</h2>" +
      '<label class="ask">' + kit.esc(T("To")) + '<input class="in" name="to" data-keep="write:to" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="offers" placeholder="' + kit.esc(T("A name or a number")) + '"></label>' +
      '<div id="offers" class="offers" role="listbox" aria-label="' + kit.esc(T("Chats")) + '"></div>' +
      '<label class="ask">' + kit.esc(T("Message")) + '<textarea class="in" name="body" data-keep="write:body" rows="5"></textarea></label>' +
      '<p class="bad-text" role="alert" hidden></p>' +
      '<div class="row"><span class="quiet sp">' + kit.esc(T("It goes on WhatsApp.")) + "</span>" + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) +
      '<button type="submit" class="btn pri">' + kit.icon("send") + "<span>" + kit.esc(T("Send")) + "</span></button></div></form>")
    var form = d.root.querySelector("form")
    var to = form.elements.to
    var body = form.elements.body
    var box = form.querySelector("#offers")
    var said = form.querySelector("[role=alert]")
    var at = 0

    function picked() { return M.chats.filter(function (c) { return c.jid === typed.jid })[0] || null }

    function draw() {
      var c = picked()
      var list = c ? [] : offered(typed.to)
      at = Math.max(0, Math.min(at, list.length - 1))
      to.setAttribute("aria-expanded", list.length ? "true" : "false")
      box.innerHTML = c ? '<div class="offer chosen">' + line(c) + "</div>" : list.map(function (one, i) {
        return '<button type="button" class="offer" role="option" tabindex="-1" aria-selected="' + (i === at) + '" data-to="' + kit.esc(one.jid) + '">' + line(one) + "</button>"
      }).join("")
    }

    function pick(jid) {
      typed.jid = jid
      typed.to = M.name(picked())
      to.value = typed.to
      complain("")
      draw()
      body.focus()
    }

    function complain(text, field) {
      said.textContent = text
      said.hidden = !text
      if (field) field.focus()
    }

    to.value = typed.to
    body.value = typed.body
    draw()
    kit.grow(body, 320)
    to.addEventListener("input", function () {
      if (to.value === typed.to) return
      typed.to = to.value
      typed.jid = null
      at = 0
      draw()
    })
    body.addEventListener("input", function () { typed.body = body.value })
    to.addEventListener("keydown", function (e) {
      var rows = box.querySelectorAll("[data-to]")
      if (!rows.length) return
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        at = (at + (e.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length
        draw()
      } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) pick(rows[at].getAttribute("data-to"))
      else return
      e.preventDefault()
    })
    box.addEventListener("click", function (e) {
      var row = e.target.closest("[data-to]")
      if (row) pick(row.getAttribute("data-to"))
    })
    form.querySelector("[data-no]").onclick = d.close

    var gone = false
    form.onsubmit = function (e) {
      e.preventDefault()
      if (gone) return
      var fits = picked() ? [picked()] : named(typed.to)
      if (!fits.length) return complain(T("Pick one of your chats."), to)
      if (fits.length > 1) return complain(T("{n} chats have this name. Pick one by its number.", { n: fits.length }), to)
      var text = body.value.trim()
      if (!text) return complain(T("Write a message first."), body)
      complain("")
      gone = true
      M.send(fits[0], text).then(function () {
        typed = { to: "", body: "", jid: null }
        rev0.forget("write:to")
        rev0.forget("write:body")
        d.close()
        // What becomes of it is written on it.
        M.open(fits[0].jid)
      }, function (err) {
        gone = false
        complain(T("Your message was not sent: {why}", { why: M.errText(err) }))
      })
    }
  }
})()
