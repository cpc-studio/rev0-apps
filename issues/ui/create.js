/* A new issue: its title and what it is about. It goes where the Settings say, which the form
   names, when you press Create; what is typed is kept until it went. */
(function () {
  "use strict"

  var M = window.Issues
  var kit = window.kit
  var Prefs = window.Prefs
  var typed = { title: "", body: "" }

  M.create = function () {
    var place = Prefs.place()
    var d = kit.dialog('<form class="col g12" novalidate><h2 class="head">' + kit.esc(T("New issue")) + "</h2>" +
      '<label class="ask">' + kit.esc(T("Title")) + '<input class="in" name="title" data-keep="issue:title" maxlength="300" autocomplete="off"></label>' +
      '<label class="ask">' + kit.esc(T("What it is about")) + '<textarea class="in" name="body" data-keep="issue:body" rows="6"></textarea></label>' +
      '<p class="bad-text" role="alert" hidden></p>' +
      '<div class="row wraps"><span class="quiet sp">' + kit.esc(place ? T("It is created in {place}.", { place: place }) : T("It is created on {service}.", { service: Prefs.serviceName() })) + "</span>" +
      kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) + '<button type="submit" class="btn pri">' + kit.esc(T("Create the issue")) + "</button></div></form>")
    var form = d.root.querySelector("form")
    var button = form.querySelector("[type=submit]")
    var said = form.querySelector("[role=alert]")
    var sure = false
    Object.keys(typed).forEach(function (name) {
      form.elements[name].value = typed[name]
      form.elements[name].addEventListener("input", function () { typed[name] = this.value; doubt() })
    })
    kit.grow(form.elements.body, 320)

    function complain(html) {
      said.innerHTML = html
      said.hidden = !html
    }

    function unsure(answer) {
      sure = M.decides(answer)
      complain(M.unsureHtml("issue", answer, M.newestLink()))
      button.textContent = M.againLabel(answer)
    }

    /* One of before, that nobody knows of yet: its words are in the form, or come back into it
       once the page opened anew. */
    function doubt() {
      if (M.unsure.issue && said.hidden && JSON.parse(M.unsure.issue)[0] === typed.title.trim()) unsure()
    }
    doubt()

    form.querySelector("[data-no]").onclick = d.close
    form.onsubmit = function (e) {
      e.preventDefault()
      if (button.disabled) return
      if (!typed.title.trim()) {
        complain(kit.esc(T("Give the issue a title first.")))
        return form.elements.title.focus()
      }
      complain("")
      var label = button.textContent
      button.disabled = true
      button.textContent = T("Creating...")
      function free() {
        button.disabled = false
        button.textContent = label
      }
      M.deliver("create", "issue", { title: typed.title.trim(), body: typed.body.trim(), form: true, sure: sure }).then(function (answer) {
        free()
        if (answer.unsure) return unsure(answer)
        typed = { title: "", body: "" }
        rev0.forget("issue:title")
        rev0.forget("issue:body")
        d.close()
        kit.toast(answer.waiting ? T("Kept as a draft: send it from this app's menu")
          : answer.found ? T("It was there already: nothing was sent twice") : T("Created in {place}", { place: place }), { ms: 5000 })
        if (!answer.waiting) return M.showMade(answer.id)
      }).catch(function (err) {
        free()
        complain(kit.esc(T("The issue was not created: {why}", { why: M.plain(err) })))
      })
    }
  }
})()
