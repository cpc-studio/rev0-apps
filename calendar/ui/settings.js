/* Calendar app: the app's settings. app.toml declares them ([[settings]]) and the human
   changes them in this app's Settings, in its menu; the page reads them with settings.get
   and watches them, so a change there shows here at once. Other page files ask Cal.prefs. */
;(function () {
  "use strict"
  var Cal = window.Cal
  /* Until settings.get first answers: app.toml's default, a Monday first week. */
  var sundayFirst = false
  var problem = ""
  /* The accounts the app is signed in with: { id, account, signed_out }. */
  var accounts = []

  /** Reads the settings; never rejects, a failure is kept for error(). */
  function load() {
    return rev0.call("settings.get", {}).then(
      function (s) {
        var v = s && s.values && s.values.sunday_first
        sundayFirst = typeof v === "boolean" ? v : !!(s && s.defaults && s.defaults.sunday_first)
        accounts = (s && s.sign_ins && Array.isArray(s.sign_ins.google) && s.sign_ins.google) || []
        problem = ""
      },
      function (err) {
        problem = T(sundayFirst
          ? "Your settings could not be read, so the week starts on Sunday: {why}"
          : "Your settings could not be read, so the week starts on Monday: {why}", { why: Cal.say(err) })
      }
    )
  }

  Cal.prefs = {
    sundayFirst: function () { return sundayFirst },
    accounts: function () { return accounts },
    load: load,
    error: function () { return problem },
  }
})()
