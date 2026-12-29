/* A box that finds somebody as one types, 20 at a time, and adds them when nobody has that
   name. It opens as fast with 50,000 people as with ten: it only ever asks for 21. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;
  var MOST = 20;
  var made = 0;

  var ORDER = " ORDER BY substr({t}.folded, 1, length(fold(?))) = fold(?) DESC, {t}.folded, {t}.id LIMIT " + (MOST + 1);

  function find(what, text, sql) {
    var t = what === "contact" ? "c" : "co";
    var found = C.matching(text, what === "contact" ? { c: "contact", co: "company" } : { co: "company" });
    var typed = String(text || "").trim();
    return C.query(sql + " WHERE " + found.sql + (typed ? ORDER.replace(/\{t\}/g, t) : " ORDER BY " + t + ".folded, " + t + ".id LIMIT " + (MOST + 1)),
      found.params.concat(typed ? [typed, typed] : []));
  }

  /* Who a box offers: find(text) resolves to [{ id, name, more }], `more` telling two of one
     name apart. */
  C.SOURCES = {
    contact: {
      add: T("Add {name} as a contact"), added: T("A new contact, saved with this form"), icon: { size: "s" }, none: T("No contact of that name"),
      find: function (text) {
        return find("contact", text, "SELECT c.id, c.name, c.email, c.title, co.name AS company FROM contact c LEFT JOIN company co ON co.id = c.company_id").then(function (rows) {
          return rows.map(function (r) { return { id: r.id, name: r.name, more: [r.email || r.title, r.company].filter(Boolean).join(", ") }; });
        });
      },
    },
    company: {
      add: T("Add {name} as a company"), added: T("A new company, saved with this form"), icon: { company: true, size: "s" }, none: T("No company of that name"),
      find: function (text) {
        return find("company", text, "SELECT co.id, co.name, co.website FROM company co").then(function (rows) {
          return rows.map(function (r) { return { id: r.id, name: r.name, more: r.website || "" }; });
        });
      },
    },
  };

  /* The box's HTML: { name, label, source, value: { id, name, more } or null, keep, hint,
     placeholder }. */
  C.pickBox = function (f) {
    var id = "pick" + ++made;
    var v = f.value || {};
    return '<div class="ask picks" data-pick="' + C.esc(f.name) + '"><label for="' + id + '">' + C.esc(f.label) + "</label>" +
      '<input class="in" type="text" id="' + id + '" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="' + id + 'l" autocomplete="off" spellcheck="false"' +
      kit.attrs({ name: f.name, placeholder: f.placeholder || T("Type a name"), "data-keep": f.keep }) + ' value="' + C.esc(v.name || "") + '">' +
      '<div class="found over" id="' + id + 'l" role="listbox" hidden></div><small data-more>' + C.esc(v.name ? v.more || "" : f.hint || "") + "</small></div>";
  };

  /* Brings a box to life. Answers { value() }: null for nobody, { id, name }, { add: name },
     or { unsure: words } for words that are nobody yet; settle() finds who they are first;
     set(value) puts somebody in it. `changed(value)` hears each pick. */
  C.wirePick = function (box, f, changed) {
    var source = C.SOURCES[f.source];
    var input = box.querySelector("input");
    var list = box.querySelector(".found");
    var more = box.querySelector("[data-more]");
    var value = f.value && f.value.id != null ? f.value : null;
    var rows = [];
    var at = -1;
    var turn = 0;
    var timer = null;
    var asking = null;

    function typed() { return input.value.trim().replace(/\s+/g, " "); }
    function same(r) { return C.fold(r.name) === C.fold(typed()); }

    function draw(offered, cut) {
      rows = offered;
      at = typed() && rows.length ? 0 : -1;
      list.innerHTML = rows.map(function (r, i) {
        return '<button type="button" role="option" tabindex="-1" id="' + list.id + i + '" data-at="' + i + '" aria-selected="' + (i === at) + '">' +
          (r.add ? kit.icon("plus") : kit.avatar(r.name, source.icon)) + '<span class="col sp"><span>' +
          C.esc(r.add ? T.fill(source.add, { name: r.add }) : r.name) + "</span>" + (r.more ? '<span class="quiet">' + C.esc(r.more) + "</span>" : "") + "</span></button>";
      }).join("") + (cut ? '<p class="quiet">' + C.esc(T("The first {n}. Type more letters to find the others.", { n: MOST })) + "</p>" : "") +
        (rows.length ? "" : '<p class="quiet">' + C.esc(source.none) + "</p>");
      point(at);
    }

    function point(i) {
      at = i;
      Array.prototype.forEach.call(list.querySelectorAll("[data-at]"), function (b, n) { b.setAttribute("aria-selected", n === i); });
      if (i >= 0) input.setAttribute("aria-activedescendant", list.id + i);
      else input.removeAttribute("aria-activedescendant");
      var b = list.querySelector('[data-at="' + i + '"]');
      if (b && b.scrollIntoView) b.scrollIntoView({ block: "nearest" });
    }

    function show(on) {
      if (on === !list.hidden) return;
      list.hidden = !on;
      input.setAttribute("aria-expanded", on);
      /* Over the box where there is no room under it. */
      var place = input.getBoundingClientRect();
      list.classList.toggle("up", on && window.innerHeight - place.bottom < 250 && place.top > window.innerHeight - place.bottom);
      if (on) window.addEventListener("keydown", escape, true);
      else window.removeEventListener("keydown", escape, true);
    }
    /* Escape closes the list before it asks to close the form. */
    function escape(e) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      show(false);
    }

    function look(open) {
      clearTimeout(timer);
      timer = null;
      var mine = ++turn;
      var words = typed();
      asking = source.find(words).then(function (found) {
        if (mine !== turn) return;
        var cut = found.length > MOST;
        found = found.slice(0, MOST);
        if (words && !found.some(same)) found.push({ add: words });
        draw(found, cut);
        if (open) show(true);
      }, function (err) {
        if (mine === turn) more.textContent = C.message(err);
      });
      return asking;
    }

    function set(v, quiet) {
      value = v;
      turn++;
      clearTimeout(timer);
      timer = null;
      input.value = v ? v.name || v.add : "";
      more.textContent = !v ? f.hint || "" : v.add ? source.added : v.more || "";
      show(false);
      if (changed && !quiet) changed(value);
    }
    function choose(r) { set(r.add ? { add: r.add } : r); }

    input.addEventListener("input", function () {
      value = null;
      more.textContent = typed() ? "" : f.hint || "";
      if (changed) changed(null);
      clearTimeout(timer);
      timer = setTimeout(function () { look(document.activeElement === input); }, 120);
    });
    input.addEventListener("click", function () { if (list.hidden) look(true); });
    input.addEventListener("focus", function () { if (value) input.select(); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (list.hidden) return look(true);
        var n = rows.length;
        if (n) point((at + (e.key === "ArrowDown" ? 1 : at < 0 ? 0 : n - 1) + (at < 0 && e.key === "ArrowUp" ? n - 1 : 0)) % n);
      } else if (e.key === "Enter" && (timer || !list.hidden)) {
        e.preventDefault();
        (timer ? look(false) : asking || Promise.resolve()).then(function () { if (rows[at]) choose(rows[at]); });
      }
    });
    input.addEventListener("blur", function () {
      show(false);
      settle();
    });
    /* A press on a row must not take the focus first: the list would be gone under it. */
    list.addEventListener("mousedown", function (e) { e.preventDefault(); });
    list.addEventListener("click", function (e) {
      var b = e.target.closest("[data-at]");
      if (b) choose(rows[Number(b.getAttribute("data-at"))]);
    });

    /* Words that are one person's whole name are that person; of two they are nobody yet. */
    function settle() {
      if (value || !typed()) return Promise.resolve();
      return (timer || !asking ? look(false) : asking).then(function () {
        var exact = rows.filter(function (r) { return !r.add && same(r); });
        if (!value && exact.length === 1) set(exact[0]);
        else if (!value && typed()) more.textContent = unsure(exact.length);
      });
    }
    function unsure(n) {
      return n ? T("{n} have this name: pick one of them.", { n: n }) : T("Pick a name from the list, or add this one.");
    }

    return {
      settle: settle,
      set: function (v) { set(v, true); },
      value: function () { return value || (typed() ? { unsure: typed() } : null); },
      ask: function () {
        input.focus();
        look(true);
      },
    };
  };
})();
