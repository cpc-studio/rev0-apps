// The app's settings. app.toml declares them ([[settings]]) and the human changes them in
// this app's Settings, in its menu; the page reads them with settings.get and watches them,
// so a change there shows here at once. Other files ask C.callUrl(room).
;(function () {
  "use strict"
  var C = window.Calls
  // Until settings.get first answers: app.toml's defaults.
  var DEFAULTS = { room_prefix: "rev0", call_service: "https://meet.jit.si" }
  var prefs = Object.assign({}, DEFAULTS)

  C.loadPrefs = async function () {
    var s = (await rev0.call("settings.get", {})) || {}
    var p = Object.assign({}, DEFAULTS)
    Object.keys(DEFAULTS).forEach(function (key) {
      var v = s.values && s.values[key]
      if (v !== null && v !== undefined && String(v).trim()) p[key] = String(v).trim()
    })
    prefs = p
    return p
  }

  /** A room name start the call service accepts: lowercase letters, digits and hyphens. */
  function cleanPrefix(text) {
    return String(text || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "").slice(0, 30)
  }

  /** The call service as an https origin, or null when it is not one. */
  function cleanService(text) {
    var t = String(text || "").trim()
    if (!t) return null
    if (!/^[a-z]+:\/\//i.test(t)) t = "https://" + t
    try {
      var u = new URL(t)
      if (u.protocol !== "https:" || !u.hostname || u.username || u.password) return null
      return u.origin
    } catch (e) {
      return null
    }
  }

  function service() {
    return cleanService(prefs.call_service) || DEFAULTS.call_service
  }

  /** Where a room's call is: the call service, then prefix-room-secret. */
  C.callUrl = function (room) {
    var prefix = cleanPrefix(prefs.room_prefix) || DEFAULTS.room_prefix
    return service() + "/" + encodeURIComponent(prefix + "-" + room.id + "-" + room.secret)
  }

  /** The first person to open a call on Jitsi's own service signs in there. */
  C.signsIn = function () { return service() === "https://meet.jit.si" }
})()
