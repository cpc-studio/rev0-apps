/* Companies: a table with their people and what is open with them, and a company's page
   (relationship.js) with its contacts, its deals and one timeline of everything with them. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;
  var shown = null;
  var search = "";
  /* The people its page names, the others are found in Contacts. */
  var PEOPLE = 100;
  var OPEN = "d.company_id = co.id AND d.stage IN ('lead','qualified','proposal')";

  function question(c) {
    return C.query("SELECT (SELECT COUNT(*) FROM contact WHERE company_id = ?1) AS contacts, (SELECT COUNT(*) FROM deal WHERE company_id = ?1) AS deals", [c.id]).then(function (r) {
      return {
        title: T("Delete {name}?", { name: c.name }),
        lines: [
          C.goes(r[0].contacts, T("1 contact stays, without a company"), T("{n} contacts stay, without a company")),
          C.goes(r[0].deals, T("1 deal stays, without a company"), T("{n} deals stay, without a company")),
        ].filter(Boolean),
        text: c.notes ? T("What you wrote about it goes too.") : "",
        button: T("Delete it"),
      };
    });
  }

  /* Add (id null) or edit a company. */
  C.editCompany = function (id) {
    return (id ? C.query("SELECT * FROM company WHERE id = ?", [id]) : Promise.resolve([{}])).then(function (r) {
      var c = r[0];
      if (!c) return C.fail(T("This company is not here"), T("It may have been deleted."));
      C.form({
        what: "company", id: id, base: c, path: id ? "/companies/" + id + "/edit" : "/companies/new",
        title: id ? T("Edit company") : T("Add a company"),
        submit: id ? T("Save company") : T("Add company"),
        gone: T("This company was deleted meanwhile, so nothing was saved."),
        fields: [
          { name: "name", label: T("Name"), required: true, value: c.name },
          { name: "website", label: T("Website"), value: c.website, hint: T("Such as example.com") },
          { name: "notes", label: T("Notes"), type: "textarea", value: c.notes },
        ],
        said: function (field, value) { return value; },
        saved: function (n) { return id ? C.render() : C.go("/companies/" + n); },
        question: id && function () { return question(c); },
        remove: function () {
          return C.write([["UPDATE contact SET company_id = NULL WHERE company_id = ?", [id]], ["UPDATE deal SET company_id = NULL WHERE company_id = ?", [id]],
            ["DELETE FROM company WHERE id = ?", [id]]]);
        },
        removed: function () {
          kit.toast(T("{name} is deleted", { name: c.name }));
          return C.go("/companies");
        },
      });
    }).catch(function (err) {
      C.fail(T("Could not open the company form"), err);
    });
  };

  function people(row) {
    var names = String(row.people || "").split("\u001f").filter(Boolean);
    var more = Number(row.people_count) - names.length;
    if (!names.length) return '<span class="quiet">' + T("Nobody yet") + "</span>";
    return '<span class="row" title="' + C.esc(names.join(", ")) + '"><span class="stack">' + names.map(function (n) { return kit.avatar(n); }).join("") + "</span>" +
      (more > 0 ? '<span class="quiet num">' + T("and {n} more", { n: kit.number(more) }) + "</span>" : "") + "</span>";
  }

  function count(shown, all) {
    C.sum(all ? C.counted(T("1 company"), T("{n} companies"), all, shown) : "");
  }

  function row(co) {
    return '<tr data-item data-path="/companies/' + co.id + '" tabindex="0"' + (C.openId() === co.id ? ' aria-current="true"' : "") + '><td><span class="row">' +
      kit.avatar(co.name, { company: true, size: "l" }) + '<span class="col"><span class="m">' + C.esc(co.name) + "</span>" +
      (co.website ? '<span class="quiet">' + C.esc(co.website.replace(/^https?:\/\/(www\.)?|\/$/g, "")) + "</span>" : "") + "</span></span></td><td>" + people(co) +
      '</td><td class="num desktop">' + co.open_deals + '</td><td class="end num b">' + (Number(co.open_value) ? C.money(co.open_value) : "") + "</td></tr>";
  }

  function list(view, old) {
    var match = C.matching(search, { co: "company" });
    var where = search.trim() ? " WHERE " + match.sql : "";
    return C.query("SELECT COUNT(*) AS n FROM company co" + where, match.params).then(function (r) {
      var all = Number(r[0].n);
      if (old()) return;
      if (!all) {
        count(0, 0);
        if (search.trim()) return C.noMatch(view, T("No company matches “{search}”", { search: search.trim() }), function () { search = ""; });
        view.innerHTML = kit.empty({ icon: "building-2", title: T("No companies yet"), text: T("Add who you work with, then their people and their deals."),
          action: kit.button({ label: T("Add a company"), icon: "plus", attrs: { "data-act": "first" } }) });
        view.querySelector("button").onclick = function () { C.editCompany(null); };
        return;
      }
      return C.table({
        name: "companies", all: all, key: search.trim(), old: old, row: row,
        head: "<th>" + T("Company") + "</th><th>" + T("People") + '</th><th class="desktop">' + T("Open deals") + '</th><th class="end">' + T("Open value") + "</th>",
        read: function (limit, offset) {
          return C.query("SELECT co.id, co.name, co.website, " +
            "(SELECT group_concat(name, char(31)) FROM (SELECT name FROM contact WHERE company_id = co.id ORDER BY folded, id LIMIT 4)) AS people, " +
            "(SELECT COUNT(*) FROM contact WHERE company_id = co.id) AS people_count, " +
            "(SELECT COUNT(*) FROM deal d WHERE " + OPEN + ") AS open_deals, " +
            "(SELECT COALESCE(SUM(d.value), 0) FROM deal d WHERE " + OPEN + ") AS open_value " +
            "FROM company co" + where + " ORDER BY co.folded, co.id LIMIT ? OFFSET ?", match.params.concat([limit, offset]));
        },
        draw: function (html) {
          view.innerHTML = html;
          return view;
        },
        count: function (n) { count(n, all); },
      });
    });
  }

  /* The company's page: its people, its deals and one timeline of everything with them. */
  function panel(id) {
    var limit = C.notesOf("company/" + id);
    return Promise.all([
      C.query("SELECT * FROM company WHERE id = ?", [id]),
      C.query("SELECT id, name, email, title FROM contact WHERE company_id = ? ORDER BY folded, id LIMIT ?", [id, PEOPLE]),
      C.query("SELECT id, title, stage, value, created_at, updated_at FROM deal WHERE company_id = ? ORDER BY stage = 'won', updated_at DESC", [id]),
      C.query("SELECT n.id, n.text, n.source, n.record, n.created_at, c.name AS who FROM note n JOIN contact c ON c.id = n.contact_id " +
        "WHERE c.company_id = ? ORDER BY n.created_at DESC, n.id DESC LIMIT ?", [id, limit]),
      C.query("SELECT (SELECT COUNT(*) FROM contact WHERE company_id = ?1) AS people, " +
        "(SELECT COUNT(*) FROM note n JOIN contact c ON c.id = n.contact_id WHERE c.company_id = ?1) AS notes", [id]),
    ]).then(function (r) {
      var co = shown = r[0][0] || null;
      if (!co) return C.missing(T("This company is not here"));
      var people = r[1];
      var deals = r[2];
      var notes = r[3];
      var all = r[4][0];
      var tokens = [C.recordOf("companies", co.id)].concat(
        deals.map(function (d) { return C.recordOf("deals", d.id); }),
        people.map(function (c) { return C.recordOf("leads", c.id); }));
      return C.referencesOf(tokens).then(function (refs) {
        var entries = notes.map(function (n) { return C.noteItem(n, n.who); })
          .concat(deals.map(C.dealItems).reduce(function (a, b) { return a.concat(b); }, []), C.refItems(refs, notes),
            [{ type: "added", icon: "plus", title: T("Company added"), at: co.created_at }]);
        return C.page({
          key: "company/" + co.id,
          kind: T("Company"),
          avatar: kit.avatar(co.name, { company: true, size: "xl" }),
          title: co.name,
          sub: site(co),
          pills: heads(Number(all.people), deals),
          actions: kit.button({ label: T("Add contact"), icon: "plus", attrs: { "data-act": "add-contact" } }) +
            kit.button({ label: T("Add deal"), icon: "plus", attrs: { "data-act": "add-deal" } }),
          compose: co.notes ? '<p class="sec keep">' + C.esc(co.notes) + "</p>" : "",
          entries: entries,
          more: C.moreNotes(notes.length, Number(all.notes)),
          empty: T("Nothing with {name} yet.", { name: co.name }),
          side: C.side({ entries: entries, refs: refs, notes: notes, none: T("Nothing planned with {name}.", { name: co.name }),
            more: contacts(co, people, Number(all.people)) + C.dealRows(deals, T("No deals with {name} yet.", { name: co.name }), "add-deal-side") }),
        });
      });
    });
  }

  function site(co) {
    if (!co.website) return "";
    var url = /^https?:/i.test(co.website) ? co.website : "https://" + co.website;
    return '<a href="' + C.esc(url) + '">' + C.esc(co.website) + "</a>";
  }

  /* The head's chips: how many people, and the value still open. */
  function heads(n, deals) {
    var open = deals.filter(function (d) { return C.OPEN.indexOf(d.stage) >= 0; });
    var value = open.reduce(function (a, d) { return a + (Number(d.value) || 0); }, 0);
    return kit.pill(n === 1 ? T("1 person") : T("{n} people", { n: kit.number(n) }), { line: true, icon: "users" }) +
      (open.length ? kit.pill(T("{n} open, {value}", { n: open.length, value: C.money(value) }), { line: true }) : "");
  }

  function contacts(co, people, all) {
    return '<section class="col g8"><div class="row"><h3 class="lab sp">' + T("Contacts") + "</h3>" +
      kit.button({ label: T("Add contact"), icon: "plus", kind: "ghost", size: "sm", attrs: { "data-act": "add-contact-side" } }) + "</div>" +
      (people.length
        ? '<div class="rows">' + people.map(function (c) {
            return '<div data-path="/contacts/' + c.id + '" tabindex="0" role="link">' + kit.avatar(c.name, { size: "l" }) + '<span class="col sp"><span class="m">' + C.esc(c.name) + "</span>" +
              '<span class="quiet">' + C.esc(c.title || c.email || "") + "</span></span></div>";
          }).join("") + "</div>" + (all > people.length
            ? '<p class="quiet">' + C.esc(T("{shown} of {all}. Search {name} in Contacts to see everybody.", { shown: kit.number(people.length), all: kit.number(all), name: co.name })) + "</p>" : "")
        : '<p class="quiet">' + C.esc(T("Nobody at {name} yet.", { name: co.name })) + "</p>") + "</section>";
  }

  function wire(box) {
    var co = shown;
    C.wirePage(box, function () { C.editCompany(co.id); });
    if (!co) return;
    function addContact() { C.editContact(null, { company_id: co.id }); }
    function addDeal() { C.editDeal(null, { company_id: co.id }); }
    box.querySelector('[data-act="add-contact"]').onclick = addContact;
    box.querySelector('[data-act="add-contact-side"]').onclick = addContact;
    box.querySelector('[data-act="add-deal"]').onclick = addDeal;
    box.querySelector('[data-act="add-deal-side"]').onclick = addDeal;
  }

  C.views.companies = {
    list: list,
    panel: panel,
    wire: wire,
    page: true,
    name: function () { return shown && shown.name; },
    add: function () { return C.editCompany(null); },
    edit: function (id) { return C.editCompany(id); },
    tools: function () { return C.searchBox(T("Search companies"), search); },
    bind: function (box) { C.wireSearch(box, function (text) { search = text; }); },
  };
})();
