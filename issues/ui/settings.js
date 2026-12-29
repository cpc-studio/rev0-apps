// Everything the page knows about the app's settings. app.toml declares them ([[settings]])
// and the human changes them in this app's Settings, in its menu; the page reads them with
// settings.get and watches them, so a change there shows here at once. Other page files ask
// window.Prefs for a value.
window.Prefs = (function () {
  "use strict";

  var NAMES = { github: "GitHub", linear: "Linear", jira: "Jira" };
  // Until settings.get first answers.
  var values = { service: "github", repo: "", team: "", project: "", jira_site: "" };

  // Where the issues live: the service the Settings name, else the tracker the connection is
  // named after, else GitHub. When the two differ the jobs say so and call neither.
  function serviceOf(word, connection) {
    if (word) return word.toLowerCase();
    if (/github/i.test(connection)) return "github";
    if (/linear/i.test(connection)) return "linear";
    if (/jira|atlassian/i.test(connection)) return "jira";
    return "github";
  }

  function load() {
    return rev0.call("settings.get", {}).then(function (s) {
      var next = {};
      Object.keys(values).forEach(function (k) {
        var v = s && s.values ? s.values[k] : null;
        next[k] = v == null ? "" : String(v).trim();
      });
      next.service = serviceOf(next.service, (s && s.connections && s.connections.issues) || "");
      values = next;
      return values;
    });
  }

  function get(key) { return values[key]; }
  function serviceName(svc) { svc = svc || values.service; return NAMES[svc] || svc; }
  // The services the app could read instead: "GitHub or Linear".
  function otherServices() {
    return Object.keys(NAMES).filter(function (k) { return k !== values.service; }).map(serviceName).join(T(" or "));
  }

  // Where a new issue goes, as a person says it: "shop/site on GitHub".
  function place() {
    var at = { github: values.repo, linear: values.team, jira: values.project }[values.service];
    return at ? T("{place} on {service}", { place: at, service: serviceName() }) : "";
  }

  // The page of the service with its newest issues, to look at. `known`: the address of one of
  // its issues, which names the site of a Linear or a Jira.
  function newest(known) {
    if (values.service === "github") return values.repo ? "https://github.com/" + values.repo + "/issues?q=is%3Aissue+sort%3Acreated-desc" : "https://github.com/issues";
    if (values.service === "linear") return (/^https:\/\/linear\.app\/[^/]+/.exec(known || "") || ["https://linear.app"])[0];
    var site = /\./.test(values.jira_site) ? values.jira_site.replace(/^https?:\/\//, "").replace(/\/.*$/, "") : (/^https?:\/\/([^/]+)/.exec(known || "") || [])[1];
    return site ? "https://" + site + "/issues/?jql=" + encodeURIComponent('project = "' + values.project + '" ORDER BY created DESC') : "";
  }

  return { load: load, get: get, serviceName: serviceName, otherServices: otherServices, place: place, newest: newest };
})();
