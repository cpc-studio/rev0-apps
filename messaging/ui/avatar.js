/* A contact with no saved name (only a phone number) gets a plain silhouette, not digits. */
(function () {
  "use strict"

  var kit = window.kit
  var base = kit.avatar
  var PHONE_RE = /^[+\d\s().-]+$/
  var PERSON = '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5"/>'
  var PEOPLE = '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.5 19.5c0-3.5 2.9-5.7 6.5-5.7s6.5 2.2 6.5 5.7"/><circle cx="16.5" cy="7.5" r="2.8"/><path d="M16.8 12.6c2.7.2 4.7 2.1 4.7 5"/>'
  var TINT = "background:color-mix(in oklab, var(--fg-primary) 9%, var(--surface-2));" +
    "color:color-mix(in oklab, var(--fg-primary) 50%, var(--surface-2))"

  kit.avatar = function (name, opts) {
    var label = String(name || "").trim()
    if (label && !PHONE_RE.test(label)) return base(name, opts)
    var o = opts || {}
    var cls = "av anon" + (o.company ? " co" : "") + (o.size ? " " + o.size : "")
    return '<span class="' + cls + '" title="' + kit.esc(label || T("Unknown contact")) + '" style="' + TINT + '">' +
      '<svg viewBox="0 0 24 24" width="62%" height="62%" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (o.company ? PEOPLE : PERSON) + "</svg></span>"
  }
})()
