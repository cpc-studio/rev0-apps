/* Deals: the four stages side by side, cards dragged between them, or one table; what is
   open in a strip above; and a deal's panel with its stage, facts, notes and follow ups. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  var JOINS = " JOIN deal_wait w ON w.id = d.id LEFT JOIN contact c ON c.id = d.contact_id LEFT JOIN company co ON co.id = d.company_id";
  var COLUMNS =
    "d.id, d.title, d.stage, d.value, d.contact_id, d.company_id, d.last_reply_at, d.flagged_at, d.created_at, d.updated_at, w.waits, w.left_at, " +
    "c.name AS contact_name, c.email AS contact_email, c.title AS contact_title, co.name AS company_name";

  /* How the list is shown, kept for the next visit, what is looked for, and whether only the
     deals that wait for you are shown. */
  var shape = localStorage.getItem("crm.deals") === "table" ? "table" : "board";
  var search = "";
  var onlyLate = false;
  /* The cards of a stage come this many at a time. */
  var CARDS = 100;
  var cards = {};
  /* The stage a phone shows, and whether this is one: its table would hide most of a deal. */
  var lane = "lead";
  var phone = window.matchMedia("(max-width: 640px)");
  phone.addEventListener("change", function () { if (C.here().indexOf("/deals") === 0) C.render(); });

  /* Moves a deal to a stage, from the one it was seen in. When somebody moved it meanwhile it
     stays where they put it, and says so. */
  C.moveDeal = function (id, stage, from) {
    return (from ? Promise.resolve([{ stage: from }]) : C.query("SELECT stage FROM deal WHERE id = ?", [id])).then(function (r) {
      return r[0] ? C.update("deal", id, { stage: r[0].stage }, { stage: stage }) : { gone: true };
    }).then(function (r) {
      if (r.gone) throw new Error(T("This deal was deleted meanwhile."));
      if (r.clash) throw new Error(T("Somebody moved it to {stage} {when}. Look at it, then move it again.", { stage: C.stageLabel(r.now.stage), when: C.changedWhen(r.clash[0].at) }));
    });
  };

  function nameOf(what, id) {
    return C.query("SELECT name FROM " + what + " WHERE id = ?", [id]).then(function (r) { return r[0] ? r[0].name : ""; });
  }

  function question(d) {
    return C.query("SELECT (SELECT COUNT(*) FROM note WHERE deal_id = ?1) AS notes, (SELECT COUNT(*) FROM draft WHERE deal_id = ?1 AND status IN ('draft', 'waiting', 'failed')) AS waiting", [d.id]).then(function (r) {
      return {
        title: T("Delete the deal {title}?", { title: d.title }),
        lines: [
          C.goes(r[0].notes, T("1 note stays with its contact"), T("{n} notes stay with their contact")),
          C.goes(r[0].waiting, T("1 follow up not sent yet stays in Follow ups"), T("{n} follow ups not sent yet stay in Follow ups")),
        ].filter(Boolean),
        text: "",
        button: T("Delete it"),
      };
    });
  }

  /* Add (id null) or edit a deal. `preset` fills a new deal's contact or company. */
  C.editDeal = function (id, preset) {
    preset = preset || {};
    var asked = ["contact", "company"].filter(function (k) { return preset[k + "_id"]; }).map(function (k) { return k + "=" + preset[k + "_id"]; }).join("&");
    var who = "c.name AS contact, c.email, co.name AS company, co.website";
    return C.query(id
      ? "SELECT d.*, " + who + " FROM deal d LEFT JOIN contact c ON c.id = d.contact_id LEFT JOIN company co ON co.id = d.company_id WHERE d.id = ?"
      : "SELECT c.id AS contact_id, co.id AS company_id, " + who + " FROM (SELECT 1) LEFT JOIN contact c ON c.id = ? LEFT JOIN company co ON co.id = ?",
    id ? [id] : [preset.contact_id || null, preset.company_id || null]).then(function (r) {
      var d = r[0];
      if (!d) return C.fail(T("This deal is not here"), T("It may have been deleted."));
      C.form({
        what: "deal", id: id, base: d, path: id ? "/deals/" + id + "/edit" : "/deals/new" + (asked ? "?" + asked : ""),
        title: id ? T("Edit deal") : T("Add a deal"),
        submit: id ? T("Save deal") : T("Add deal"),
        gone: T("This deal was deleted meanwhile, so nothing was saved."),
        fields: [
          { name: "title", label: T("Title"), required: true, value: d.title, placeholder: T("Annual plan") },
          { name: "contact_id", label: T("Contact"), type: "pick", source: "contact", value: d.contact_id ? { id: d.contact_id, name: d.contact, more: d.email } : null },
          { name: "company_id", label: T("Company"), type: "pick", source: "company", value: d.company_id ? { id: d.company_id, name: d.company, more: d.website } : null,
            hint: T("Left empty, the contact's company is used.") },
          { name: "stage", label: T("Stage"), half: true, type: "select", options: C.STAGES, value: d.stage || "lead" },
          { name: "value", label: C.currency() ? T("Value in {currency}", { currency: C.currencyName(C.currency()) }) : T("Value"), half: true, type: "money", value: d.value },
        ],
        more: function (v, number) {
          var own = number === "?" ? [id] : [];
          var fill = v.contact_id && !v.company_id
            ? [["UPDATE deal SET company_id = (SELECT company_id FROM contact WHERE id = deal.contact_id) WHERE id = " + number + " AND company_id IS NULL", own]] : [];
          return id ? fill : fill.concat([["UPDATE deal SET last_reply_at = (SELECT last_reply_at FROM contact WHERE id = deal.contact_id) WHERE id = " + number, own]]);
        },
        said: function (field, value) {
          if (field === "value") return C.money(value);
          if (field === "stage") return C.stageLabel(value);
          return value && /_id$/.test(field) ? value.add || nameOf(field.slice(0, -3), value) : value;
        },
        saved: C.render,
        question: id && function () { return question(d); },
        remove: function () { return C.write([["DELETE FROM deal WHERE id = ?", [id]]]); },
        removed: function () {
          kit.toast(T("{name} is deleted", { name: d.title }));
          return C.go("/deals");
        },
      });
    }).catch(function (err) {
      C.fail(T("Could not open the deal form"), err);
    });
  };

  /* A deal's mark: its company's, else its contact's. */
  function mark(d, size) {
    if (d.company_name) return kit.avatar(d.company_name, { company: true, size: size });
    return kit.avatar(d.contact_name || d.title, { size: size });
  }

  /* The deals that wait for you, as a filter: how many, and whether it is on. */
  function lateTab(n) {
    if (!n && !onlyLate) return "";
    return '<button type="button" class="tab" data-late aria-pressed="' + onlyLate + '" title="' + C.esc(T("No reply and no follow up sent for {days} days or more", { days: C.pref("stale_days") })) + '">' +
      T("Needs a follow up") + " <small>" + kit.number(n) + "</small></button>";
  }

  /* `by` holds each stage's { n, value, late, late_value }. */
  function of(by, stages, key) {
    return stages.reduce(function (sum, s) { return sum + (Number((by[s] || {})[key]) || 0); }, 0);
  }

  /* The value still open, how it spreads over the stages, and the deals that wait for you. */
  function summary(by) {
    var n = of(by, C.OPEN, "n");
    return (
      '<div class="desktop"><span class="sum"><span class="title num">' + C.money(of(by, C.OPEN, "value")) + '</span><span class="sec">' +
      T(n === 1 ? "open in {n} deal" : "open in {n} deals", { n: kit.number(n) }) + "</span>" + C.moneyNote() +
      '<span class="funnel" aria-hidden="true">' + C.STAGES.slice(0, 3).map(function (s) {
        var part = of(by, [s[0]], "value");
        return part ? '<i style="--c:' + kit.color(s[2]) + ";flex:" + part + '"></i>' : "";
      }).join("") + "</span>" + lateTab(of(by, C.OPEN, "late")) + "</span></div>"
    );
  }

  /* A deal in two lines: its name, then who, how much and how long it waits. */
  function card(d) {
    return (
      '<article class="card press" draggable="true" tabindex="0" role="button" data-item data-deal="' + d.id + '" data-path="/deals/' + d.id + '"' +
      (C.openId() === d.id ? ' aria-current="true"' : "") + '><span class="m">' + C.esc(d.title) + "</span>" +
      kit.line([d.contact_name || T("No contact yet"), C.money(d.value), { html: C.age(d, C.isLate(d)) }]) + "</article>"
    );
  }

  /* The stages side by side, their cards on the page itself; a phone shows one, picked above. */
  function board(by, deals) {
    var n = onlyLate ? "late" : "n";
    var value = onlyLate ? "late_value" : "value";
    var one = of(by, [lane], n);
    return '<div class="phone"><nav class="lanes vlist" aria-label="' + T("Stage") + '">' + C.STAGES.map(function (s) {
      return '<button type="button" class="view" data-lane="' + s[0] + '"' + (lane === s[0] ? ' aria-current="page"' : "") + "><span>" + s[1] +
        '</span><small class="num">' + kit.number(of(by, [s[0]], n)) + "</small></button>";
    }).join("") + '</nav><div class="sum"><span class="title num">' + C.money(of(by, [lane], value)) + '</span><span class="sec">' +
      T(one === 1 ? "in {n} deal" : "in {n} deals", { n: kit.number(one) }) + "</span>" + C.moneyNote() + lateTab(of(by, C.OPEN, "late")) + '</div></div><div class="board">' + C.STAGES.map(function (s) {
      var mine = deals.filter(function (d) { return d.stage === s[0]; });
      var all = of(by, [s[0]], n);
      return '<section class="stage" data-stage="' + s[0] + '"' + (lane === s[0] ? "" : " data-off") + ' aria-label="' + s[1] + '"><header class="row">' +
        '<h2 class="b">' + s[1] + '</h2><span class="quiet num sp">' + kit.number(all) + '</span><span class="quiet num">' + C.money(of(by, [s[0]], value)) + "</span></header>" +
        mine.map(card).join("") + C.moreRows(mine.length, all, s[0], CARDS) + "</section>";
    }).join("") + "</div>";
  }

  function row(d) {
    return '<tr data-item data-path="/deals/' + d.id + '" tabindex="0"' + (C.openId() === d.id ? ' aria-current="true"' : "") + '><td><span class="row">' + mark(d) +
      '<span class="m">' + C.esc(d.title) + "</span></span></td><td>" + C.stagePill(d.stage) + '</td><td class="desktop">' +
      (d.contact_name ? '<span class="row">' + kit.avatar(d.contact_name) + C.esc(d.contact_name) + "</span>" : "") +
      '</td><td class="desktop">' + C.age(d, C.isLate(d)) + '</td><td class="end num b">' + C.money(d.value) + "</td></tr>";
  }

  /* What is looked for, as SQL over JOINS. */
  function wanted() {
    var match = C.matching(search, { d: "deal", c: "contact", co: "company" });
    return { sql: match.sql, late: match.sql + (onlyLate ? " AND w.waits" : ""), params: match.params };
  }

  /* The first cards of each stage. */
  function firstOf(want) {
    return C.query("SELECT " + COLUMNS + " FROM (SELECT d.id, row_number() OVER (PARTITION BY d.stage ORDER BY d.updated_at DESC, d.id DESC) AS place FROM deal d" + JOINS +
      " WHERE " + want.late + ") p JOIN deal d ON d.id = p.id" + JOINS + " WHERE p.place <= CASE d.stage " +
      C.STAGES.map(function (s) { return "WHEN '" + s[0] + "' THEN " + (cards[s[0]] || CARDS); }).join(" ") + " ELSE 0 END ORDER BY d.updated_at DESC, d.id DESC", want.params);
  }

  function list(view, old) {
    var want = wanted();
    var key = search.trim() + "\n" + onlyLate;
    if (cards.key !== key) cards = { key: key };
    var table = shape === "table" && !phone.matches;
    return Promise.all([
      C.query("SELECT d.stage, COUNT(*) AS n, SUM(d.value) AS value, SUM(w.waits) AS late, SUM(CASE WHEN w.waits THEN d.value END) AS late_value FROM deal d" + JOINS +
        " WHERE " + want.sql + " GROUP BY d.stage", want.params),
      table ? null : firstOf(want),
    ]).then(function (r) {
      if (old()) return;
      var by = {};
      r[0].forEach(function (s) { by[s.stage] = s; });
      if (!r[0].length) {
        C.sum("");
        if (search.trim()) return C.noMatch(view, T("No deal matches “{search}”", { search: search.trim() }), function () { search = ""; });
        view.innerHTML = kit.empty({ icon: "handshake", title: T("No deals yet"), text: T("Add one for each opportunity and drag it from Lead to Won as it moves."),
          action: kit.button({ label: T("Add a deal"), icon: "plus", attrs: { "data-act": "first" } }) });
        view.querySelector('[data-act="first"]').onclick = function () { C.editDeal(null); };
        return;
      }
      C.sum(summary(by));
      function draw(html) {
        view.innerHTML = '<div class="deals">' + C.moneyLine() + html + "</div>";
        wire(view);
        return view;
      }
      if (!table) {
        draw(board(by, r[1]));
        return C.wireMore(view, function (stage) {
          cards[stage] = (cards[stage] || CARDS) + CARDS;
          C.render();
        });
      }
      var stages = C.STAGES.map(function (s) { return s[0]; });
      return C.table({
        name: "deals", all: of(by, stages, onlyLate ? "late" : "n"), key: key, old: old, row: row, draw: draw,
        head: "<th>" + T("Deal") + "</th><th>" + T("Stage") + '</th><th class="desktop">' + T("Contact") + '</th><th class="desktop">' + T("Last reply") + '</th><th class="end">' + T("Value") + "</th>",
        read: function (limit, offset) {
          return C.query("SELECT " + COLUMNS + " FROM deal d" + JOINS + " WHERE " + want.late + " ORDER BY d.updated_at DESC, d.id DESC LIMIT ? OFFSET ?", want.params.concat([limit, offset]));
        },
      });
    });
  }

  /* The strip, the money line, the stages of a phone and the cards that move. */
  function wire(view) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-late]"), function (b) {
      b.onclick = function () {
        onlyLate = !onlyLate;
        C.render();
      };
    });
    C.wireMoney(document);
    Array.prototype.forEach.call(view.querySelectorAll("[data-lane]"), function (b) {
      b.onclick = function () {
        lane = b.getAttribute("data-lane");
        C.render();
      };
    });
    wireDrag(view);
  }

  function moveTo(id, stage, from) {
    return C.moveDeal(id, stage, from).then(C.render, function (err) {
      C.fail(T("Could not move the deal to {stage}", { stage: C.stageLabel(stage) }), err);
      return C.render();
    });
  }

  /* A card is dragged onto a stage; the keyboard and a phone use the steps in its panel. */
  function wireDrag(view) {
    var dragged = null;
    var stages = Array.prototype.slice.call(view.querySelectorAll(".stage"));
    function over(stage) {
      stages.forEach(function (s) { s.toggleAttribute("data-over", s === stage); });
    }
    Array.prototype.forEach.call(view.querySelectorAll(".card[data-deal]"), function (el) {
      el.ondragstart = function (e) {
        dragged = el;
        C.dragging = true;
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", el.querySelector(".m").textContent);
      };
      el.ondragend = function () {
        dragged = null;
        C.dragging = false;
        over(null);
      };
    });
    stages.forEach(function (s) {
      s.ondragover = function (e) {
        if (!dragged) return;
        e.preventDefault();
        over(s);
      };
      s.ondrop = function (e) {
        if (!dragged) return;
        e.preventDefault();
        var el = dragged;
        over(null);
        var from = el.parentNode.getAttribute("data-stage");
        if (el.parentNode === s) return;
        s.insertBefore(el, s.children[1] || null);
        C.dragging = false;
        moveTo(Number(el.getAttribute("data-deal")), s.getAttribute("data-stage"), from);
      };
    });
  }

  /* ---------- a deal's panel ---------- */

  var shown = null;

  /* The four steps of a deal: the ones it passed are filled, a press moves it. */
  function steps(deal) {
    var at = C.STAGES.map(function (s) { return s[0]; }).indexOf(deal.stage);
    return '<div class="path" role="group" aria-label="' + T("Stage") + '" style="--c:' + kit.color(C.stageTone(deal.stage)) + '">' + C.STAGES.map(function (s, i) {
      return '<button type="button" data-to="' + s[0] + '"' + (i <= at ? " data-done" : "") + ' aria-pressed="' + (i === at) + '">' + s[1] + "</button>";
    }).join("") + "</div>";
  }

  /* Since when nobody answered and, when a follow up left since, that too. */
  function waited(deal) {
    var ago = deal.last_reply_at ? C.ago(deal.last_reply_at) : T("No reply yet");
    var left = C.parseTime(deal.left_at);
    if (left > (C.parseTime(deal.last_reply_at) || 0)) ago += T(", your follow up left {when}", { when: C.ago(deal.left_at) });
    return C.isLate(deal) ? kit.pill(ago, { tone: "warn" }) : C.esc(ago);
  }

  function link(path, avatar, name) {
    return '<a class="row plain" href="#" data-path="' + path + '">' + avatar + C.esc(name) + "</a>";
  }

  /* A follow up can be asked for an open deal that went quiet, unless one is on its way: a
     draft not sent yet, or a chat that took the deal within the hour. */
  function followUp(deal, drafts) {
    if (!C.isLate(deal) || !deal.contact_email) return "";
    if (drafts.some(function (f) { return f.status === "draft" || f.status === "waiting"; })) return "";
    var taken = C.parseTime(deal.flagged_at);
    var written = drafts.some(function (f) { return C.parseTime(f.created_at) >= taken; });
    if (Date.now() - taken < 3600000 && !written) {
      return '<p class="row quiet">' + kit.mark("working") + "<span>" + T("A chat is drafting a follow up. It shows in Follow ups, ready to send.") + "</span></p>";
    }
    return kit.button({ label: T("Draft a follow up"), icon: "sparkles", attrs: { "data-act": "draft" } });
  }

  function history(deal, notes, drafts) {
    return C.timeline(
      drafts.map(function (f) {
        return { icon: "send", title: T("Follow up"), at: f.created_at, text: f.subject, html: "<div>" + C.draftPill(f) + "</div>" };
      }).concat(notes.map(C.noteEntry), [{ icon: "plus", title: T("Deal added"), at: deal.created_at }])
    );
  }

  function panel(id) {
    var limit = C.notesOf("deal/" + id);
    return C.query("SELECT " + COLUMNS + " FROM deal d" + JOINS + " WHERE d.id = ?", [id]).then(function (r) {
      var deal = shown = r[0] || null;
      if (!deal) return C.missing(T("This deal is not here"));
      return Promise.all([
        /* Mail and calls are filed on the contact, with no deal: they tell of this one too. */
        C.query("SELECT id, text, source, created_at FROM note WHERE deal_id = ? OR (deal_id IS NULL AND contact_id = ?) ORDER BY created_at DESC, id DESC LIMIT ?", [id, deal.contact_id, limit]),
        C.query("SELECT id, subject, status, doubt, created_at FROM draft WHERE deal_id = ? ORDER BY id DESC LIMIT 500", [id]),
        C.query("SELECT COUNT(*) AS n FROM note WHERE deal_id = ? OR (deal_id IS NULL AND contact_id = ?)", [id, deal.contact_id]),
      ]).then(function (more) {
        return C.panel({
          kind: T("Deal"),
          avatar: mark(deal, "xl"),
          title: deal.title,
          sub: C.esc(deal.company_name || ""),
          body: steps(deal) +
            kit.facts([
              ["circle-dollar-sign", T("Value"), '<span class="b num">' + C.money(deal.value) + "</span>"],
              ["user", T("Contact"), deal.contact_id ? link("/contacts/" + deal.contact_id, kit.avatar(deal.contact_name), deal.contact_name) : ""],
              ["briefcase", T("Job title"), C.esc(deal.contact_title || "")],
              ["building-2", T("Company"), deal.company_id ? link("/companies/" + deal.company_id, kit.avatar(deal.company_name, { company: true }), deal.company_name) : ""],
              ["clock", T("Last reply"), waited(deal)],
            ]) +
            followUp(deal, more[1]) +
            (deal.contact_id ? C.noteBox(null, "note:deal:" + deal.id) : '<p class="quiet">' + T("Give this deal a contact to keep notes on it.") + "</p>") +
            history(deal, more[0], more[1]) + C.moreNotes(more[0].length, Number(more[2][0].n)),
        });
      });
    });
  }

  function wirePanel(box) {
    var deal = shown;
    C.wirePanel(box, function () { C.editDeal(deal.id); });
    if (!deal) return;
    C.wireNote(box, deal.contact_id, deal.id, "note:deal:" + deal.id);
    Array.prototype.forEach.call(box.querySelectorAll("[data-to]"), function (b) {
      b.onclick = function () {
        if (b.getAttribute("data-to") !== deal.stage) moveTo(deal.id, b.getAttribute("data-to"), deal.stage);
      };
    });
    var draft = box.querySelector('[data-act="draft"]');
    if (draft) draft.onclick = function () {
      draft.disabled = true;
      kit.job("follow-up", { deal: deal.id }).then(function (r) {
        if (r && r.handed) kit.toast(T("A chat is drafting it. It shows in Follow ups, ready to send."), { icon: "sparkles", ms: 5000 });
        C.render();
      }, function (err) {
        draft.disabled = false;
        C.fail(T("Could not ask for a follow up"), err);
      });
    };
  }

  C.views.deals = {
    list: list,
    panel: panel,
    wire: wirePanel,
    name: function () { return shown && shown.title; },
    add: function (preset) { return C.editDeal(null, preset); },
    edit: function (id) { return C.editDeal(id); },
    tools: function () {
      return C.searchBox(T("Search deals"), search) + '<span class="seg desktop">' + [["board", T("Board")], ["table", T("Table")]].map(function (v) {
        return '<button type="button" data-shape="' + v[0] + '" aria-pressed="' + (shape === v[0]) + '">' + v[1] + "</button>";
      }).join("") + "</span>";
    },
    bind: function (box) {
      C.wireSearch(box, function (text) { search = text; });
      Array.prototype.forEach.call(box.querySelectorAll("[data-shape]"), function (b) {
        b.onclick = function () {
          shape = b.getAttribute("data-shape");
          localStorage.setItem("crm.deals", shape);
          C.redrawTools();
          C.render();
        };
      });
    },
  };
})();
