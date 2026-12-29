/* The whole relationship on one page: a contact's or a company's head with its
   chips, one timeline across every app (mail, chats, meetings, calls, deals, notes, and the
   tickets and issues that mention it) with filter chips, and beside it what comes next, the
   open work and where the board mentions it. contacts.js and companies.js give the facts;
   this file reads the references and draws the page. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  /* Each kind of the timeline: its chip, its icon and its colour. */
  var TYPES = [
    ["mail", T("Mail"), "mail", "k2"],
    ["chat", T("Chat"), "message-square", "ok"],
    ["meeting", T("Meetings"), "calendar-days", "k5"],
    ["call", T("Calls"), "video", "k4"],
    ["deal", T("Deals"), "handshake", "accent"],
    ["note", T("Notes"), "notebook-pen", "k3"],
    ["work", T("Work"), "circle-check", "k1"],
  ];
  var TYPE = {};
  TYPES.forEach(function (t) { TYPE[t[0]] = { label: t[1], icon: t[2], tone: t[3] }; });

  /* Where a record of a starter opens, by app and share: the board's deep link to it. */
  var PATHS = {
    "inbox/threads": "/threads/", "calendar/events": "/events/", "calls/rooms": "/rooms/",
    "issues/issues": "/issues/", "issues/offers": "/offered/", "crm/deals": "/deals/", "crm/leads": "/contacts/",
    "messaging/chats": "/chats/",
  };
  /* A record's app tells what it is on the timeline. */
  var BY_APP = { inbox: "mail", calendar: "meeting", calls: "call", issues: "work", crm: "deal", messaging: "chat" };

  /* The filter kept while the same record's page is drawn again. */
  var filter = "all";
  var page = null;

  C.recordOf = function (share, id) { return "record:crm/" + share + "/" + id; };

  function parts(token) {
    var m = /^record:([^/]+)\/([^/]+)\/(.+)$/.exec(String(token || ""));
    return m ? { app: m[1], share: m[2], key: m[3] } : null;
  }

  /* The board's link to a record, or "" when the app's paths are not known here. */
  C.linkOf = function (token) {
    var p = parts(token);
    var path = p && PATHS[p.app + "/" + p.share];
    if (!path) return "";
    return "/?app=" + encodeURIComponent(p.app) + "&path=" + encodeURIComponent(path + decodeURIComponent(p.key));
  };

  /* "2 min ago", "in 3 days", else the day. */
  C.relative = function (at) {
    var t = C.parseTime(at);
    if (isNaN(t)) return "";
    var s = (t - Date.now()) / 1000;
    var abs = Math.abs(s);
    if (abs > 7 * 86400) return kit.day(new Date(t));
    var words = new Intl.RelativeTimeFormat(T.locale, { numeric: "auto" });
    if (abs < 60) return words.format(0, "second");
    if (abs < 3600) return words.format(Math.round(s / 60), "minute");
    if (abs < 86400) return words.format(Math.round(s / 3600), "hour");
    return words.format(Math.round(s / 86400), "day");
  };

  /* When somebody changed it: "a moment ago", "5 minutes ago". */
  C.changedWhen = function (at) {
    return Date.now() - C.parseTime(at) < 60000 ? T("a moment ago") : C.relative(at);
  };

  /* ---------- reading ---------- */

  /* The references of each record, at most twenty of them, as one list without twins. A
     record that cannot be read gives none. */
  C.referencesOf = function (tokens) {
    return Promise.all(tokens.slice(0, 20).map(function (t) {
      return kit.references(t).catch(function () { return []; });
    })).then(function (lists) {
      var seen = {};
      var out = [];
      lists.forEach(function (list) {
        list.forEach(function (r) {
          var id = [r.kind, r.ticket_id, r.activity_id, r.page_id, r.record].join("|");
          if (seen[id]) return;
          seen[id] = true;
          out.push(r);
        });
      });
      return out;
    });
  };

  /* ---------- entries ---------- */

  var NOTE_TITLES = { note: T("Note"), mail: T("Mail"), call: T("Call summary"), chat: T("Chat"), meeting: T("Meeting") };

  /* A note as an entry; `who` names the contact on a company's page. */
  C.noteItem = function (n, who) {
    var type = TYPE[n.source] ? n.source : "note";
    var title = NOTE_TITLES[type] + (who ? ", " + who : "");
    var text = String(n.text || "").replace(/^(Mail|Meeting): /, "");
    return { type: type, title: title, at: n.created_at, text: text, open: n.record ? C.linkOf(n.record) : "" };
  };

  /* A deal as one or two entries: added, and where it is now when it moved since. */
  C.dealItems = function (d) {
    var out = [{ type: "deal", icon: "plus", title: T("Deal added: {title}", { title: d.title }), at: d.created_at, path: "/deals/" + d.id,
      html: '<span class="row wraps">' + C.stagePill(d.stage) + '<span class="b num">' + C.money(d.value) + "</span></span>" }];
    if (d.updated_at && d.updated_at !== d.created_at) {
      out.push({ type: "deal", icon: "arrow-right", title: T("Deal in {stage}: {title}", { stage: C.stageLabel(d.stage), title: d.title }), at: d.updated_at, path: "/deals/" + d.id });
    }
    return out;
  };

  C.draftItem = function (f) {
    return { type: "mail", icon: "send", title: T("Follow up"), at: f.created_at, text: f.subject, path: "/follow-ups", html: "<div>" + C.draftPill(f) + "</div>" };
  };

  var REF_TITLES = { ticket: T("Ticket"), comment: T("Comment"), chat: T("Chat message"), page: T("Page") };

  /* A reference as an entry, or null for a record a note already shows. */
  function refItem(r, shown) {
    if (r.kind === "record") {
      if (shown[r.record]) return null;
      var p = parts(r.record) || {};
      var type = BY_APP[p.app] || "work";
      if (p.app === "crm") return null;
      return { type: type, title: (r.app_name ? r.app_name + ": " : "") + (r.title && r.title !== r.record ? r.title : T("A record of {app}", { app: p.app || "" })),
        at: r.at, open: r.link || C.linkOf(r.record) };
    }
    var kind = r.kind === "chat" ? "chat" : r.kind === "page" ? "note" : "work";
    var title = REF_TITLES[r.kind] + ": " + (r.key ? r.key + " " : "") + (r.title || "");
    return { type: kind, title: title, at: r.at, text: r.excerpt || "", open: r.link || "",
      html: r.status ? "<div>" + kit.pill(r.status, { line: true }) + "</div>" : "" };
  }

  /* The contact's mail, chats and meetings the apps hold (people.js) as entries, those a
     note already files left out; `notes` stands for them so a reference is not drawn twice. */
  C.appItems = function (records, notes) {
    var filed = {};
    notes.forEach(function (n) { if (n.record) filed[n.record] = true; });
    var fresh = records.filter(function (r) { return !filed[r.record]; });
    return {
      items: fresh.map(function (r) { return { type: r.type, title: r.title, at: r.at, text: r.text, open: C.linkOf(r.record) }; }),
      notes: fresh.map(function (r) { return { record: r.record }; }),
    };
  };

  C.refItems = function (refs, notes) {
    var shown = {};
    notes.forEach(function (n) { if (n.record) shown[n.record] = true; });
    return refs.map(function (r) { return refItem(r, shown); }).filter(Boolean);
  };

  /* ---------- drawing ---------- */

  function entry(e) {
    var t = TYPE[e.type] || TYPE.note;
    var go = e.path ? ' data-path="' + C.esc(e.path) + '" tabindex="0" role="link"' : e.open ? ' data-open="' + C.esc(e.open) + '" tabindex="0" role="link"' : "";
    return '<div data-t="' + e.type + '"' + (filter !== "all" && filter !== e.type ? ' class="hidden"' : "") + ">" +
      '<span class="ic" style="--c:' + kit.color(t.tone) + '">' + kit.icon(e.icon || t.icon) + "</span>" +
      '<div class="ev"' + go + '><span class="row"><b class="sp">' + C.esc(e.title) + "</b>" +
      '<span class="quiet" title="' + C.esc(C.when(e.at)) + '">' + C.esc(C.relative(e.at)) + "</span></span>" +
      (e.text ? '<span class="read keep">' + C.esc(e.text) + "</span>" : "") + (e.html || "") + "</div></div>";
  }

  function chips(entries) {
    var n = { all: entries.length };
    entries.forEach(function (e) { n[e.type] = (n[e.type] || 0) + 1; });
    if (filter !== "all" && !n[filter]) filter = "all";
    var list = [["all", T("All")]].concat(TYPES.filter(function (t) { return n[t[0]]; }));
    return '<div class="filters" role="tablist" aria-label="' + T("Show") + '">' + list.map(function (t) {
      return kit.tab({ label: t[1], count: n[t[0]], on: filter === t[0], attrs: { "data-filter": t[0] } });
    }).join("") + "</div>";
  }

  /* Entries, newest first; those in the future stay on top. */
  function sorted(entries) {
    return entries.slice().sort(function (a, b) { return (C.parseTime(b.at) || 0) - (C.parseTime(a.at) || 0); });
  }

  /* What comes next: the entries still ahead, the soonest first. */
  C.upcoming = function (entries) {
    var now = Date.now();
    return entries.filter(function (e) { return C.parseTime(e.at) > now; })
      .sort(function (a, b) { return C.parseTime(a.at) - C.parseTime(b.at); }).slice(0, 3);
  };

  function card(e) {
    var go = e.path ? ' data-path="' + C.esc(e.path) + '"' : e.open ? ' data-open="' + C.esc(e.open) + '"' : "";
    return '<div class="card"' + go + (go ? ' tabindex="0" role="link"' : "") + '><b>' + C.esc(e.title) + '</b><span class="quiet">' + C.esc(C.when(e.at)) + "</span></div>";
  }

  /* The side's NEXT, OPEN WORK and MENTIONED IN: { entries, refs, notes, none, more }, `more`
     first (people, deals). A record a note already opens is not listed twice. */
  C.side = function (o) {
    var open = o.refs.filter(function (r) {
      return (r.kind === "ticket" && ["done", "archived"].indexOf(r.status) < 0) || (r.kind === "record" && /^record:issues\//.test(r.record));
    });
    var next = C.upcoming(o.entries);
    var filed = {};
    o.notes.forEach(function (n) { if (n.record) filed[n.record] = true; });
    return '<aside class="side stay"><div class="col g16">' + (o.more || "") +
      '<section class="col g8"><h3 class="lab">' + T("Next") + "</h3>" +
      (next.length ? next.map(card).join("") : '<p class="quiet">' + C.esc(o.none) + "</p>") + "</section>" +
      (open.length
        ? '<section class="col g8"><h3 class="lab">' + T("Open work") + "</h3>" + open.map(function (r) {
            var issue = r.kind === "record";
            return '<div class="card" data-open="' + C.esc(r.link || C.linkOf(r.record)) + '" tabindex="0" role="link"><span class="row">' +
              kit.pill(issue ? T("Issue") : T("Ticket"), { tone: issue ? "k2" : "k1", dot: true }) + "<span>" + C.esc((r.key ? r.key + " " : "") + (r.title || "")) + "</span></span></div>";
          }).join("") + "</section>"
        : "") +
      kit.referencesHtml(o.refs.filter(function (r) { return !(r.kind === "record" && filed[r.record]); })) +
      "</div></aside>";
  };

  /* The page: { key, kind, avatar, title, sub, pills, actions, compose, entries, more (under
     them), empty, side }; another key starts on All. */
  C.page = function (o) {
    if (o.key !== page) {
      page = o.key;
      filter = "all";
    }
    return (
      '<div class="bar"><span class="quiet sp">' + C.esc(o.kind) + "</span>" +
      kit.button({ icon: "pencil", kind: "ghost", title: T("Edit"), attrs: { "data-act": "edit" } }) +
      kit.button({ icon: "x", kind: "ghost", title: T("Close"), attrs: { "data-act": "close" } }) + "</div>" +
      '<div class="body person"><div class="top">' + o.avatar +
      '<div class="col g4 sp"><h2 class="title">' + C.esc(o.title) + "</h2>" +
      '<span class="row wraps">' + (o.sub ? '<span class="sec">' + o.sub + "</span>" : "") + (o.pills || "") + "</span></div>" +
      '<div class="acts row wraps">' + (o.actions || "") + "</div></div>" + chips(o.entries) +
      '<div class="split"><div class="main">' + (o.compose || "") +
      (o.entries.length ? '<div class="tl">' + sorted(o.entries).map(entry).join("") + "</div>" : '<p class="quiet">' + C.esc(o.empty) + "</p>") +
      (o.more || "") + "</div>" + o.side + "</div></div>"
    );
  };

  /* The chips filter in place; a row of another app opens there. */
  C.wirePage = function (box, edit) {
    C.wirePanel(box, edit);
    Array.prototype.forEach.call(box.querySelectorAll("[data-filter]"), function (b) {
      b.onclick = function () {
        filter = b.getAttribute("data-filter");
        Array.prototype.forEach.call(box.querySelectorAll("[data-filter]"), function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
        Array.prototype.forEach.call(box.querySelectorAll(".tl > [data-t]"), function (e) {
          e.classList.toggle("hidden", filter !== "all" && e.getAttribute("data-t") !== filter);
        });
      };
    });
    box.onclick = function (e) {
      var target = e.target.closest && e.target.closest("[data-open], .ref[data-link]");
      if (!target) return;
      var url = target.getAttribute("data-open") || target.getAttribute("data-link");
      if (url) rev0.call("open", { url: url, beside: e.shiftKey }).catch(function (err) { C.fail(T("Could not open it"), err); });
    };
    box.onkeydown = function (e) {
      var on = e.target;
      if (e.key === "Enter" && on.hasAttribute && on.hasAttribute("data-open")) on.click();
    };
  };
})();
