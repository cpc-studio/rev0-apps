/* CRM core: data helpers, errors, the router and the first open intro. Each section
   (deals.js, contacts.js, companies.js, followups.js) registers a view: its list, its tools
   in the bar and the panel of one of its records, which opens over the list. */
(function () {
  "use strict";

  var C = (window.CRM = window.CRM || {});
  var kit = window.kit;
  /* By section: { list(view), tools() -> HTML, bind(tools), panel(id) -> HTML or null,
     wire(panel), name() of the record it shows, add(preset), edit(id), page (the record fills
     the app, relationship.js) }. */
  C.views = {};
  /* Each stage's name, its word and its colour. */
  C.STAGES = [
    ["lead", T("Lead"), "k2"],
    ["qualified", T("Qualified"), "k1"],
    ["proposal", T("Proposal"), "k6"],
    ["won", T("Won"), "k4"],
  ];
  C.OPEN = ["lead", "qualified", "proposal"];
  C.TABLES = ["company", "contact", "deal", "note", "draft", "contact_address", "person_dismissed", "crm_setting"];
  var DAY = 86400000;

  /* ---------- small helpers ---------- */

  C.esc = kit.esc;

  C.now = function () {
    return new Date().toISOString().slice(0, 19) + "Z";
  };

  C.parseTime = function (value) {
    if (!value) return NaN;
    var text = String(value).trim().replace(" ", "T");
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) text += "T00:00:00Z";
    else if (!/[zZ]|[+-]\d{2}:?\d{2}$/.test(text)) text += "Z";
    return Date.parse(text);
  };

  C.daysSince = function (value) {
    var t = C.parseTime(value);
    if (isNaN(t)) return null;
    return Math.max(0, Math.floor((Date.now() - t) / DAY));
  };

  C.ago = function (value) {
    var d = C.daysSince(value);
    if (d == null) return "";
    if (d === 0) return T("today");
    if (d === 1) return T("1 day ago");
    return T("{n} days ago", { n: d });
  };

  C.when = function (value) {
    var t = C.parseTime(value);
    if (isNaN(t)) return "";
    /* The one way the app writes a date with a time: "Dec 16, 2026, 17:23". */
    return new Date(t).toLocaleString(T.locale, { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  };

  C.stageLabel = function (stage) {
    for (var i = 0; i < C.STAGES.length; i++) if (C.STAGES[i][0] === stage) return C.STAGES[i][1];
    return stage || "";
  };

  C.stageTone = function (stage) {
    for (var i = 0; i < C.STAGES.length; i++) if (C.STAGES[i][0] === stage) return C.STAGES[i][2];
    return "quiet";
  };

  C.stagePill = function (stage) {
    return kit.pill(C.stageLabel(stage), { tone: C.stageTone(stage), dot: true, line: true });
  };

  /* How long a deal or a contact waits: whole days since the last reply, else since it was
     added; late is for an open deal past the days in Settings. */
  C.age = function (row, late) {
    var days = C.daysSince(row.last_reply_at || row.created_at);
    if (days == null) return "";
    var said = row.last_reply_at ? T("Last reply {when}", { when: C.ago(row.last_reply_at) }) : T("No reply yet, added {when}", { when: C.ago(row.created_at) });
    return '<span class="age' + (late ? " late" : "") + '" title="' + C.esc(said) + '">' + (days > 1 ? T("{n} days", { n: days }) : days ? T("1 day") : T("today")) + "</span>";
  };

  /* An open deal that waits for you, by the one clock of the view deal_wait (migration 005),
     which the badge, the share and the morning job read too. */
  C.isLate = function (deal) {
    return !!Number(deal.waits);
  };

  C.message = function (err) {
    if (!err) return T("Something went wrong.");
    /* A batch says which of its lines was refused: not a person's words. */
    var text = T.said(kit.why(String(err.message || err).replace(/^statement \d+ of \d+, nothing was changed: /, "")));
    if (err.code === "not_allowed") text += T(" (the app is not allowed to do this yet)");
    if (err.code === "unavailable") text += T(" (the board could not be reached, try again)");
    return text;
  };

  /* ---------- data ---------- */

  function table(answer) {
    var cols = (answer && answer.columns) || [];
    return ((answer && answer.rows) || []).map(function (row) {
      if (!Array.isArray(row)) return row;
      var out = {};
      cols.forEach(function (c, i) {
        out[c] = row[i];
      });
      return out;
    });
  }

  C.query = function (sql, params) {
    return rev0.call("db.query", { sql: sql, params: params || [] }).then(table);
  };

  C.exec = function (sql, params) {
    return rev0.call("db.exec", { sql: sql, params: params || [] });
  };

  C.blank = function (value) {
    var text = value == null ? "" : String(value).trim();
    return text === "" ? null : text;
  };

  C.id = function (value) {
    var n = Number(value);
    return value === "" || value == null || !isFinite(n) ? null : n;
  };

  /* ---------- errors in plain words ---------- */

  C.fail = function (what, err) {
    var box = document.getElementById("errors");
    var item = kit.node(kit.notice({
      title: what + ".", text: C.message(err), tone: "bad",
      action: kit.button({ icon: "x", kind: "ghost", size: "sm", title: T("Dismiss") }),
    }));
    item.querySelector("button").onclick = function () { item.remove(); };
    box.appendChild(item);
    while (box.children.length > 3) box.firstChild.remove();
  };

  /* ---------- router ---------- */

  var SECTIONS = [["deals", T("Deals"), "handshake"], ["contacts", T("Contacts"), "users"], ["companies", T("Companies"), "building-2"], ["follow-ups", T("Follow ups"), "send"], ["people", T("People you talk to"), "user-plus"]];
  /* What the one main button adds, in the section it stands over. */
  var ADDS = { deals: T("Add deal"), contacts: T("Add contact"), companies: T("Add company"), people: T("Add contact") };
  var route = { section: "deals", id: null };
  var drawn = { section: null, record: null };
  var turn = 0;

  /* A form has its own path (/contacts/12/edit, /deals/new?contact=12), so it opens again
     where a refresh or a new version left it. */
  C.go = function (path) {
    path = String(path || "/deals").split("#")[0];
    var preset = {};
    (path.split("?")[1] || "").split("&").forEach(function (pair) {
      var m = /^(contact|company)=(\d+)$/.exec(pair);
      if (m) preset[m[1] + "_id"] = Number(m[2]);
    });
    path = path.split("?")[0];
    if (path.charAt(0) !== "/") path = "/" + path;
    var parts = path.replace(/^\/followups(?=\/|$)/, "/follow-ups").split("/").filter(Boolean);
    var known = SECTIONS.some(function (s) { return s[0] === parts[0]; });
    var id = known && parts[1] != null ? Number(parts[1]) : null;
    var mine = route = { section: known ? parts[0] : "deals", id: id != null && isFinite(id) ? id : null };
    var view = C.views[route.section];
    var form = known && parts[1] === "new" ? view.add : mine.id != null && parts[2] === "edit" ? view.edit : null;
    return C.render().then(function () {
      if (form && route === mine) return form(parts[1] === "new" ? preset : mine.id);
    });
  };

  /* Tells the board where the page is: its address, a refresh and Back keep to it. A form
     passes its own path while it is open. */
  var told = null;
  var formAt = null;
  C.tellPlace = function (path, title) {
    formAt = path || null;
    var view = C.views[route.section];
    var section = SECTIONS.filter(function (s) { return s[0] === route.section; })[0];
    path = path || C.here();
    title = title || (route.id != null && view.name && view.name()) || section[1];
    if (told === path + "\n" + title) return;
    told = path + "\n" + title;
    if (rev0.at) rev0.at(path, title);
  };

  /* The record open over the list, to mark it there. */
  C.openId = function () { return route.id; };

  C.closeRecord = function () {
    if (route.id != null) C.go("/" + route.section);
  };

  /* The sections are the views of the shell's column, with their counts. */
  function drawTabs(n) {
    var add = ADDS[route.section] || ADDS.deals;
    C.shell.set(SECTIONS.map(function (s) {
      return { id: s[0], label: s[1], icon: s[2], count: Number(n[s[0]]) ? kit.number(n[s[0]]) : null, path: "/" + s[0] };
    }), route.section, add);
  }

  /* The path shown now, which Create view keeps. */
  C.here = function () {
    return "/" + route.section + (route.id != null ? "/" + route.id : "");
  };

  /* The deal a key or Cmd+K acts on: the row the keys are on, else the one open. */
  function dealOf(item) {
    var path = (item && item.getAttribute("data-path")) || (route.section === "deals" ? C.here() : "");
    var m = /^\/deals\/(\d+)$/.exec(path);
    return m ? Number(m[1]) : null;
  }

  function actions() {
    kit.action({ id: "won", label: T("Mark as won"), icon: "check", key: "e", item: true, when: dealOf,
      run: function (item) {
        return C.moveDeal(dealOf(item), "won").then(function () {
          kit.toast(T("Marked as won"));
          return C.render();
        });
      } });
    kit.action({ id: "follow-up", label: T("Draft a follow up"), icon: "reply", key: "r", item: true, when: dealOf,
      run: function (item) {
        return kit.job("follow-up", { deal: dealOf(item) }).then(function (r) {
          if (r && r.handed) kit.toast(T("A chat is drafting it. It shows in Follow ups, ready to send."), { icon: "sparkles", ms: 5000 });
          return C.render();
        });
      } });
    C.peopleActions();
    SECTIONS.forEach(function (s) {
      if (s[0] === "follow-ups" || s[0] === "people") return;
      kit.action({ id: "add-" + s[0], label: ADDS[s[0]], icon: "plus", run: function () { C.go("/" + s[0]); C.views[s[0]].add(); } });
    });
  }

  /* The bar's tools stay as they are while the section does, so a search keeps its focus. */
  function drawTools(view) {
    var box = document.getElementById("tools");
    box.innerHTML = view.tools ? view.tools() : "";
    if (view.bind) view.bind(box);
  }
  C.redrawTools = function () { drawTools(C.views[route.section]); };

  /* What the section comes to, first in the bar: HTML. */
  C.sum = function (html) {
    var box = document.getElementById("sum");
    if (box.was === html) return;
    box.was = box.innerHTML = html;
  };

  function drawPanel(html, view) {
    var box = document.getElementById("panel");
    var key = route.section + "/" + route.id;
    if (html == null) {
      box.innerHTML = "";
      drawn.record = null;
      return;
    }
    var kept = drawn.record === key ? keepTyped(box) : null;
    var fresh = drawn.record == null;
    box.innerHTML = '<aside class="peek' + (fresh ? " enter" : "") + (view.page ? " full page" : C.wide ? " full" : "") + '" aria-label="' + T("Record") + '">' + html + "</aside>";
    drawn.record = key;
    if (view.wire) view.wire(box);
    if (kept) kept(box);
  }

  /* What is being typed in the panel, and where it is scrolled, outlive a fresh read. */
  function keepTyped(box) {
    var values = {};
    Array.prototype.forEach.call(box.querySelectorAll("textarea, select"), function (el) { if (el.name) values[el.name] = el.value; });
    var focus = box.contains(document.activeElement) ? document.activeElement.name : null;
    var body = box.querySelector(".body");
    var top = body ? body.scrollTop : 0;
    return function (again) {
      Object.keys(values).forEach(function (name) {
        var el = again.querySelector('[name="' + name + '"]');
        if (el) el.value = values[name];
        if (el && name === focus) el.focus();
      });
      var next = again.querySelector(".body");
      if (next) next.scrollTop = top;
    };
  }

  var COUNTS =
    "SELECT (SELECT COUNT(*) FROM deal) AS deals, (SELECT COUNT(*) FROM contact) AS contacts, " +
    "(SELECT COUNT(*) FROM company) AS companies, (SELECT COUNT(*) FROM draft WHERE status IN ('draft', 'waiting', 'failed')) AS follow, " +
    "(SELECT value FROM crm_setting WHERE key = 'currency') AS currency, (SELECT value FROM crm_setting WHERE key = 'stale_days') AS stale, " +
    ["contact", "company", "deal", "contact_address"].map(function (t) { return "EXISTS (SELECT 1 FROM " + t + " WHERE folded IS NULL)"; }).join(" OR ") + " AS unfolded";

  /* What the lists read, made ready first: the days of the settings where SQL reads them, and
     the search text of a row an agent wrote straight into the data. */
  function ready(n) {
    var days = String(C.pref("stale_days"));
    var writes = n.stale === days ? [] : [["INSERT OR REPLACE INTO crm_setting (key, value) VALUES ('stale_days', ?)", [days]]];
    return writes.length || Number(n.unfolded) ? C.write(writes) : null;
  }

  C.render = function () {
    var mine = ++turn;
    var at = route;
    var view = C.views[at.section];
    var box = document.getElementById("view");
    var old = function () { return mine !== turn; };
    /* Preferences are read on every render: they can change from outside the page. */
    return C.loadPrefs().then(function () {
      return C.query(COUNTS);
    }).then(function (rows) {
      if (old()) return;
      var n = rows[0] || {};
      C.useCurrency(n.currency);
      return Promise.resolve(ready(n)).then(function () { return n; });
    }).then(function (n) {
      if (old()) return;
      drawTabs({ deals: n.deals, contacts: n.contacts, companies: n.companies, "follow-ups": n.follow, people: C.peopleCount });
      var changed = drawn.section !== at.section;
      if (changed) {
        drawn.section = at.section;
        box.scrollTop = 0;
        drawTools(view);
        C.sum("");
      }
      var none = !Number(n.deals) && !Number(n.contacts) && !Number(n.companies);
      return Promise.all([
        none && at.section === "deals" ? intro(box) : view.list(box, old),
        at.id != null && view.panel ? view.panel(at.id) : null,
      ]).then(function (r) {
        if (old()) return;
        drawPanel(at.id != null && view.panel ? r[1] : null, view);
        if (!formAt) C.tellPlace();
      });
    }).catch(function (err) {
      if (old()) return;
      box.innerHTML = kit.empty({ icon: "triangle-alert", title: T("This section could not load"), text: C.message(err),
        action: kit.button({ label: T("Try again"), attrs: { "data-again": true } }) });
      box.querySelector("[data-again]").onclick = C.render;
    });
  };

  /* A press on anything with data-path moves inside the app; one beside the records closes
     the open one, as Escape does. */
  document.addEventListener("click", function (e) {
    if (C.toLetGo) C.letGo().catch(function () {});
    var target = e.target.closest ? e.target.closest("[data-path]") : null;
    if (target && !e.target.closest("select, input, textarea")) {
      e.preventDefault();
      C.go(target.getAttribute("data-path"));
    } else if (!target && e.target.closest && e.target.closest("#view") && !e.target.closest("button, a, input, select, details")) {
      C.closeRecord();
    }
  });
  document.addEventListener("keydown", function (e) {
    var on = document.activeElement;
    if (e.key === "Escape" && !e.defaultPrevented) C.closeRecord();
    if ((e.key === "Enter" || e.key === " ") && on && on.hasAttribute("tabindex") && on.hasAttribute("data-path")) {
      e.preventDefault();
      C.go(on.getAttribute("data-path"));
    }
  });

  /* ---------- the first open intro ---------- */

  var STEPS = [
    ["building-2", T("Add who you work with"), T("Companies first, then their people as contacts.")],
    ["handshake", T("Add a deal for each opportunity"), T("Drag it from Lead to Won as it moves.")],
    ["notebook-pen", T("Keep notes on a contact"), T("Mail filed by the Inbox and calls filed by Calls land there too.")],
  ];

  function intro(view) {
    view.innerHTML =
      '<div class="wrap intro"><div class="col g4"><h1 class="title">' + T("Start your CRM") + "</h1>" +
      '<p class="sec">' + (C.pref("draft_follow_ups")
        ? T("Open deals with no reply for {days} days get a follow up drafted each morning. It is sent when you press Send.", { days: C.pref("stale_days") })
        : T("Turn on follow ups in Settings, and open deals with no reply for {days} days get one drafted each morning. It is sent when you press Send.", { days: C.pref("stale_days") })) + "</p></div>" +
      '<ol class="rows">' + STEPS.map(function (s) {
        return '<li><span class="g">' + kit.icon(s[0]) + '</span><span class="col"><span class="b">' + s[1] + '</span><span class="sec">' + s[2] + "</span></span></li>";
      }).join("") + "</ol>" +
      '<div class="row wraps">' + kit.button({ label: T("Add your first company"), icon: "plus", size: "lg", attrs: { "data-start": "companies" } }) +
      kit.button({ label: T("Add a contact"), size: "lg", kind: "ghost", attrs: { "data-start": "contacts" } }) + "</div></div>";
    Array.prototype.forEach.call(view.querySelectorAll("[data-start]"), function (b) {
      b.onclick = function () {
        var section = b.getAttribute("data-start");
        C.go("/" + section);
        C.views[section].add();
      };
    });
  }

  /* ---------- data and route events ---------- */

  var pending = null;
  function refreshSoon() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      if (C.busy()) refreshSoon();
      else C.render();
    }, 250);
  }

  /* No fresh read under an open form or a card being dragged. */
  C.dragging = false;
  C.busy = function () {
    return C.dragging || !!document.querySelector(".veil");
  };

  C.start = function () {
    if (typeof rev0 === "undefined") {
      document.getElementById("view").textContent = T("This page runs inside the board: open the CRM app from the navigation.");
      return;
    }
    C.shell = kit.shell({
      name: T("CRM"), icon: "contact", views: [], current: route.section, go: C.go, here: C.here,
      add: { label: ADDS.deals, run: function () { (C.views[route.section === "people" ? "contacts" : route.section].add || C.views.deals.add)(); } },
    });
    actions();
    document.getElementById("view").innerHTML = kit.waiting(8);
    rev0.on("data", refreshSoon);
    rev0.on("route", function (data) {
      var path = typeof data === "string" ? data : data && (data.path || data.route || data.to);
      if (path && path !== formAt) {
        C.closeForm();
        C.go(path);
      }
    });
    /* A follow up takes the state the board kept for it at start and on each change; the
       list is drawn again when one changed, without waiting for the data event. */
    function syncOutbox() {
      C.letGo().then(C.syncOutbox).then(function (changed) {
        if (changed) refreshSoon();
      }).catch(function (err) {
        C.fail(T("Could not read what became of your follow ups"), err);
      });
    }
    rev0.on("outbox", syncOutbox);
    rev0.call("db.watch", { tables: C.TABLES }).catch(function (err) {
      C.fail(T("The app will not refresh on its own"), err);
    });
    syncOutbox();
    /* The board opens the frame at the path it was asked for (a deep link): start there. */
    C.go(rev0.path);
  };
})();
