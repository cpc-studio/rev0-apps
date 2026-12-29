/* Settings: the one page file that knows the app's settings. app.toml declares them
   ([[settings]]) and the human changes them in this app's Settings, in its menu; the page
   reads them with settings.get and watches them, so a change there shows here at once.
   Other files ask C.pref(key). */
(function () {
  "use strict";
  var C = window.CRM;

  /* Each setting's least whole number; a value below it or not whole takes its default. */
  var MIN = { stale_days: 1, follow_ups_per_day: 0 };
  /* The values until settings.get first answers: app.toml's defaults. */
  var values = { stale_days: 14, follow_ups_per_day: 5 };
  var warned = false;

  /* The daily follow ups are the app's agent, off until turned on in Settings. */
  var drafting = false;

  C.pref = function (key) {
    return key === "draft_follow_ups" ? drafting : values[key];
  };

  function whole(s, key) {
    var n = Number(s.values && s.values[key]);
    if (isFinite(n) && Math.floor(n) === n && n >= MIN[key]) return n;
    var d = Number(s.defaults && s.defaults[key]);
    return isFinite(d) ? d : values[key];
  }

  /* Reads the settings; on failure it says so once and keeps the last values. Never rejects. */
  C.loadPrefs = function () {
    return rev0.call("settings.get", {}).then(function (s) {
      Object.keys(MIN).forEach(function (key) { values[key] = whole(s || {}, key); });
      drafting = Boolean(s && s.values && s.values.draft_follow_ups === true);
    }, function (err) {
      if (!warned) C.fail(T("Could not read the settings, using {days} days and {limit} a day", { days: values.stale_days, limit: values.follow_ups_per_day }), err);
      warned = true;
    });
  };

  C.TABLES.push("settings");
})();
