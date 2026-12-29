/* Issues app: one issue beside the list, its facts and a comment posted when you press it.
   What is typed is kept per issue, over a refresh and a change of issue. */
(function () {
  "use strict"

  var M = window.Issues
  var kit = window.kit
  var Prefs = window.Prefs
  var drafts = {}
  var drawn = null // the issue whose comment box is on the page

  function facts(issue) {
    var s = M.status(issue)
    return kit.facts([
      ["circle-dot", T("Status"), M.ring(s) + kit.esc(s.word)],
      ["folder", T("Project"), kit.esc(issue.project || "")],
      ["tag", T("Labels"), M.labels(issue)],
      ["clock", T("Updated"), issue.updated_at ? kit.esc(M.moment(issue.updated_at)) : ""],
    ])
  }

  function head(issue) {
    return '<div class="row"><span class="quiet sp">' + kit.esc(issue ? issue.id : M.selected) + "</span>" +
      (issue && issue.url ? kit.button({ icon: "external-link", kind: "ghost", title: T("Open on {service}", { service: Prefs.serviceName() }), attrs: { "data-open": true } }) : "") +
      kit.button({ icon: "x", kind: "ghost", title: T("Close"), attrs: { "data-close": true } }) + "</div>"
  }

  function composer() {
    return '<form class="compose"><textarea rows="3" placeholder="' + T("Write a comment") + '" aria-label="' + T("Comment") + '"></textarea><footer>' +
      '<span class="quiet sp said">' + T("It is posted as you when you press Comment.") + '</span>' +
      '<button type="submit" class="btn">' + kit.icon("send") + "<span>" + T("Comment") + "</span></button></footer></form>"
  }

  /* A comment nobody knows of: said in its box, and the button looks there first. */
  function unsure(issue, form, answer) {
    form.sure = M.decides(answer)
    form.querySelector(".said").innerHTML = M.unsureHtml("comment", answer, issue.url)
    form.querySelector("[type=submit] span").textContent = M.againLabel(answer)
  }

  function send(issue, form) {
    var area = form.querySelector("textarea")
    var button = form.querySelector("[type=submit]")
    var body = area.value.trim()
    if (!body) return area.focus()
    button.disabled = true
    M.deliver("comment", "comment:" + issue.id, { issue_id: issue.id, body: body, sure: !!form.sure }).then(function (r) {
      if (r.unsure) return unsure(issue, form, r)
      drafts[issue.id] = ""
      rev0.forget("comment:" + issue.id)
      kit.toast(r.waiting ? T("Kept as a draft: send it from this app's menu") : r.found ? T("It was there already: nothing was sent twice")
        : T("Posted on {service}", { service: Prefs.serviceName() }), { ms: 5000 })
      // Drawn anew, as before the first comment.
      if (drawn !== issue.id) return
      drawn = null
      M.drawIssue(issue.id)
    }).catch(function (e) {
      kit.toast(T("The comment was not sent: {why}", { why: M.plain(e) }), { icon: "triangle-alert", ms: 7000 })
    }).then(function () { button.disabled = false })
  }

  /** Draws the issue `id` in the panel; null closes it. */
  M.drawIssue = function (id) {
    var panel = M.$("panel")
    panel.hidden = !id
    if (!id) return void (drawn = null)
    var issue = M.issues.filter(function (i) { return i.id === id })[0]
    if (!issue) {
      drawn = null
      panel.innerHTML = head(null) + kit.empty({ icon: "circle-dot", title: T("Not in your list any more"), text: T("It may be closed, or assigned to someone else, since the last read.") })
    } else if (drawn === id && panel.querySelector(".facts")) {
      // The comment box stays as it is, with its words and its cursor.
      panel.querySelector(".head").textContent = issue.title || T("(no title)")
      panel.querySelector(".facts").innerHTML = facts(issue)
      return
    } else {
      drawn = id
      panel.innerHTML = '<div class="col g16">' + head(issue) + '<h2 class="head">' + kit.esc(issue.title || T("(no title)")) +
        '</h2><div class="facts">' + facts(issue) + "</div>" + composer() + "</div>"
      panel.scrollTop = 0
      var form = panel.querySelector("form")
      var area = form.querySelector("textarea")
      area.value = drafts[id] || ""
      area.setAttribute("data-keep", "comment:" + id)
      // One of before, that nobody knows of yet, also when its words come back into the box.
      var doubt = function () {
        if (area.value && M.unsure["comment:" + id] === area.value.trim()) unsure(issue, form)
      }
      area.oninput = function () { drafts[id] = area.value; doubt() }
      kit.grow(area, 260)
      doubt()
      form.onsubmit = function (e) {
        e.preventDefault()
        send(issue, form)
      }
      var open = panel.querySelector("[data-open]")
      if (open) open.onclick = function () { M.open(issue.url) }
    }
    panel.querySelector("[data-close]").onclick = function () { M.select(null) }
  }
})()
