/* Contacts: a table searched from the bar, and a contact's page with the whole relationship
   (relationship.js): how to reach them, their deals, and one timeline across every app. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;
  var search = "";
  var shown = null;

  /* The contact's other emails and numbers, the main ones left out, one a line. */
  function othersOf(id) {
    return C.query("SELECT value FROM contact_address WHERE contact_id = ? AND main = 0 ORDER BY kind, id", [id])
      .then(function (rows) { return rows.map(function (r) { return r.value; }); });
  }

  /* What was added to the other emails and numbers and what was taken out, as statements on
     the contact whose number is `number`, the SQL for it ("?" takes `id`). */
  function others(was, text, number, id) {
    var now = kit.people.list(text);
    var own = number === "?" ? [id] : [];
    var gone = was.filter(function (v) { return now.indexOf(v) < 0; });
    return now.filter(function (v) { return was.indexOf(v) < 0; }).map(function (v) {
      var email = kit.people.email(v);
      return ["INSERT OR IGNORE INTO contact_address (contact_id, kind, value) SELECT " + number + ", ?, ? WHERE 1", own.concat([email ? "email" : "phone", email || v])];
    }).concat(gone.map(function (v) {
      return ["DELETE FROM contact_address WHERE contact_id = " + number + " AND main = 0 AND value = ?", own.concat([v])];
    }));
  }

  /* What goes with a contact who is deleted, before it is: triggers of migration 005 do it. */
  function question(c) {
    var theirs = "(f.contact_id = ?1 OR (f.contact_id IS NULL AND lower(f.to_email) IN (SELECT lower(value) FROM contact_address WHERE contact_id = ?1 AND kind = 'email')))";
    return C.query("SELECT (SELECT COUNT(*) FROM note WHERE contact_id = ?1) AS notes, (SELECT COUNT(*) FROM deal WHERE contact_id = ?1) AS deals, " +
      "(SELECT COUNT(*) FROM draft f WHERE " + theirs + " AND f.status IN ('draft', 'waiting', 'failed')) AS waiting, " +
      "(SELECT COUNT(*) FROM draft f WHERE " + theirs + " AND f.status NOT IN ('draft', 'waiting', 'failed')) AS kept", [c.id]).then(function (r) {
      return {
        title: T("Delete {name}?", { name: c.name }),
        lines: [
          C.goes(r[0].notes, T("1 note goes too"), T("{n} notes go too")),
          C.goes(r[0].deals, T("1 deal stays, without its contact"), T("{n} deals stay, without their contact")),
          C.goes(r[0].waiting, T("1 mail waiting is not sent"), T("{n} mails waiting are not sent")),
          C.goes(r[0].kept, T("1 earlier follow up goes too"), T("{n} earlier follow ups go too")),
        ].filter(Boolean),
        text: T("Their emails and numbers go too: nothing of them stays in the CRM."),
        button: T("Delete them"),
      };
    });
  }

  function nameOf(id) {
    return C.query("SELECT name FROM company WHERE id = ?", [id]).then(function (r) { return r[0] ? r[0].name : ""; });
  }

  /* Add (id null) or edit a contact. `preset` fills a new one's company. */
  C.editContact = function (id, preset) {
    preset = preset || {};
    var company = "SELECT co.id AS company_id, co.name AS company, co.website FROM company co WHERE co.id = ?";
    return Promise.all([
      id ? C.query("SELECT c.*, co.name AS company, co.website FROM contact c LEFT JOIN company co ON co.id = c.company_id WHERE c.id = ?", [id])
        : preset.company_id ? C.query(company, [preset.company_id]) : [{}],
      id ? othersOf(id) : [],
    ]).then(function (got) {
      var c = got[0][0];
      var was = got[1];
      if (!c && id) return C.fail(T("This contact is not here"), T("It may have been deleted."));
      c = c || {};
      C.form({
        what: "contact", id: id, base: c, path: id ? "/contacts/" + id + "/edit" : "/contacts/new" + (preset.company_id ? "?company=" + preset.company_id : ""),
        title: id ? T("Edit contact") : T("Add a contact"),
        submit: id ? T("Save contact") : T("Add contact"),
        gone: T("This person was deleted meanwhile, so nothing was saved."),
        fields: [
          { name: "name", label: T("Name"), required: true, value: c.name },
          { name: "email", label: T("Email"), half: true, type: "email", value: c.email },
          { name: "phone", label: T("Phone"), half: true, type: "tel", value: c.phone },
          { name: "others", label: T("Other emails and numbers"), type: "textarea", rows: 2, apart: true, value: was.join("\n"), hint: T("One a line. Mail, chats and meetings with any of them show on the contact.") },
          { name: "title", label: T("Job title"), value: c.title },
          { name: "company_id", label: T("Company"), type: "pick", source: "company", value: c.company_id ? { id: c.company_id, name: c.company, more: c.website } : null },
        ],
        check: function (v) {
          if (v.email && !/^[^\s@]+@[^\s@]+$/.test(v.email)) throw new Error(T("The email does not look like an address."));
          var bad = kit.people.list(v.others).filter(function (l) { return !kit.people.email(l) && !kit.people.phone(l); });
          if (bad.length) throw new Error(T("Not an email or a number: {value}", { value: bad[0] }));
        },
        more: function (v, number) { return others(was, v.others, number, id); },
        said: function (field, value) { return field === "company_id" && value ? value.add || nameOf(value) : value; },
        saved: function (n) { return id ? C.render() : C.go("/contacts/" + n); },
        question: id && function () { return question(c); },
        remove: function () { return C.write([["DELETE FROM contact WHERE id = ?", [id]]]); },
        removed: function () {
          C.letGo().catch(function () {});
          kit.toast(T("{name} is deleted", { name: c.name }));
          return C.go("/contacts");
        },
      });
    }).catch(function (err) {
      C.fail(T("Could not open the contact form"), err);
    });
  };

  function count(shown, all) {
    C.sum(all ? C.counted(T("1 contact"), T("{n} contacts"), all, shown) : "");
  }

  function row(c) {
    return '<tr data-item data-path="/contacts/' + c.id + '" tabindex="0"' + (C.openId() === c.id ? ' aria-current="true"' : "") + '><td><span class="row">' +
      kit.avatar(c.name, { size: "l" }) + '<span class="col"><span class="m">' + C.esc(c.name) + "</span>" +
      (c.email ? '<span class="quiet">' + C.esc(c.email) + "</span>" : "") + '</span></span></td><td class="sec desktop">' + C.esc(c.title) + "</td><td>" +
      (c.company ? '<span class="row">' + kit.avatar(c.company, { company: true }) + "<span>" + C.esc(c.company) + "</span></span>" : "") + '</td><td class="desktop">' +
      (c.deal ? kit.pill(c.deal, { tone: C.stageTone(c.stage), dot: true, line: true, title: C.stageLabel(c.stage) }) : "") + '</td><td class="desktop">' +
      (c.last_reply_at ? C.age(c, C.isLate(c)) : '<span class="quiet">' + T("None yet") + "</span>") + "</td></tr>";
  }

  function list(view, old) {
    var match = C.matching(search, { c: "contact", co: "company" });
    var from = " FROM contact c" + (search.trim() ? " LEFT JOIN company co ON co.id = c.company_id WHERE " + match.sql : "");
    return C.query("SELECT COUNT(*) AS n" + from, match.params).then(function (r) {
      var all = Number(r[0].n);
      if (old()) return;
      if (!all) {
        count(0, 0);
        if (search.trim()) return C.noMatch(view, T("No contact matches “{search}”", { search: search.trim() }), function () { search = ""; });
        view.innerHTML = kit.empty({ icon: "contact", title: T("No contacts yet"), text: T("Add the people you talk to. The Inbox and Calls file mail and calls on them."),
          action: kit.button({ label: T("Add a contact"), icon: "plus", attrs: { "data-act": "first" } }) });
        view.querySelector("button").onclick = function () { C.editContact(null); };
        return;
      }
      return C.table({
        name: "contacts", all: all, key: search.trim(), old: old, row: row,
        head: "<th>" + T("Name") + '</th><th class="desktop">' + T("Job title") + "</th><th>" + T("Company") + '</th><th class="desktop">' + T("Deal") + '</th><th class="desktop">' + T("Last reply") + "</th>",
        read: function (limit, offset) {
          return C.query("SELECT c.id, c.name, c.email, c.title, c.last_reply_at, c.created_at, co.name AS company, d.title AS deal, d.stage AS stage, " +
            "(SELECT w.waits FROM deal_wait w WHERE w.id = d.id) AS waits FROM (SELECT c.id" + from + " ORDER BY c.folded, c.id LIMIT ? OFFSET ?) p " +
            "JOIN contact c ON c.id = p.id LEFT JOIN company co ON co.id = c.company_id " +
            "LEFT JOIN deal d ON d.id = (SELECT x.id FROM deal x WHERE x.contact_id = c.id ORDER BY x.stage = 'won', x.created_at DESC, x.id DESC LIMIT 1) " +
            "ORDER BY c.folded, c.id", match.params.concat([limit, offset]));
        },
        draw: function (html) {
          view.innerHTML = html;
          return view;
        },
        count: function (n) { count(n, all); },
      });
    });
  }

  /* The contact's page: every app's part of the relationship on one timeline. */
  function panel(id) {
    var limit = C.notesOf("contact/" + id);
    return Promise.all([
      C.query("SELECT c.*, co.name AS company FROM contact c LEFT JOIN company co ON co.id = c.company_id WHERE c.id = ?", [id]),
      C.query("SELECT id, title, stage, value, created_at, updated_at FROM deal WHERE contact_id = ? ORDER BY stage = 'won', updated_at DESC", [id]),
      C.query("SELECT id, text, source, record, created_at FROM note WHERE contact_id = ? ORDER BY created_at DESC, id DESC LIMIT ?", [id, limit]),
      C.query("SELECT id, subject, status, doubt, created_at FROM draft WHERE contact_id = ? ORDER BY id DESC LIMIT 500", [id]),
      C.query("SELECT kind, value FROM contact_address WHERE contact_id = ? ORDER BY main DESC, id", [id]),
      C.readApps().catch(function () { return {}; }),
      C.query("SELECT COUNT(*) AS n FROM note WHERE contact_id = ?", [id]),
    ]).then(function (r) {
      var c = shown = r[0][0] || null;
      if (!c) return C.missing(T("This contact is not here"));
      var deals = r[1];
      var notes = r[2];
      var person = { id: c.id, emails: addressesOf(r[4], "email", c.email), phones: addressesOf(r[4], "phone", c.phone) };
      c.emails = person.emails;
      c.phones = person.phones;
      var tokens = [C.recordOf("leads", c.id)].concat(deals.map(function (d) { return C.recordOf("deals", d.id); }));
      return Promise.all([C.referencesOf(tokens), C.readAbout(person, r[5])]).then(function (more) {
        var refs = more[0];
        var found = C.appItems(C.recordsOf(person, more[1]), notes);
        var entries = notes.map(function (n) { return C.noteItem(n); })
          .concat(deals.map(C.dealItems).reduce(function (a, b) { return a.concat(b); }, []), r[3].map(C.draftItem), found.items, C.refItems(refs, notes.concat(found.notes)),
            [{ type: "added", icon: "plus", title: T("Contact added"), at: c.created_at }]);
        return C.page({
          key: "contact/" + c.id,
          kind: T("Contact"),
          avatar: kit.avatar(c.name, { size: "xl" }),
          title: c.name,
          sub: C.esc(c.title || "") + (c.title && c.company_id ? C.esc(T(" at ")) : "") +
            (c.company_id ? '<a class="plain" href="#" data-path="/companies/' + c.company_id + '">' + C.esc(c.company) + "</a>" : ""),
          pills: heads(c, deals),
          actions: (c.email ? '<a class="btn" data-act="mail" href="mailto:' + C.esc(c.email) + '">' + kit.icon("mail") + "<span>" + T("Email") + "</span></a>" : "") +
            (c.phone ? '<a class="btn" href="tel:' + C.esc(c.phone) + '">' + kit.icon("phone") + "<span>" + T("Call") + "</span></a>" : "") +
            kit.button({ label: T("Add note"), icon: "notebook-pen", attrs: { "data-act": "note" } }) +
            kit.button({ label: T("Add deal"), icon: "plus", attrs: { "data-act": "add-deal" } }),
          compose: C.noteBox(deals, "note:contact:" + c.id),
          entries: entries,
          more: C.moreNotes(notes.length, Number(r[6][0].n)),
          empty: T("Nothing with {name} yet.", { name: c.name }),
          side: C.side({ entries: entries, refs: refs, notes: notes, none: T("Nothing planned with {name}.", { name: c.name }),
            more: C.dealRows(deals, T("No deals with {name} yet.", { name: c.name }), "add-deal-side") }),
        });
      });
    });
  }

  /* A contact's emails or numbers, the main one first. */
  function addressesOf(rows, kind, main) {
    var out = main ? [main] : [];
    rows.forEach(function (a) { if (a.kind === kind && out.indexOf(a.value) < 0) out.push(a.value); });
    return out;
  }

  /* The head's chips: the open deal's stage and value, all their emails and numbers, the
     last reply. */
  function heads(c, deals) {
    var open = deals.filter(function (d) { return C.OPEN.indexOf(d.stage) >= 0; })[0];
    return (open ? kit.pill(C.stageLabel(open.stage) + ", " + C.money(open.value), { tone: C.stageTone(open.stage), dot: true, line: true, title: open.title }) : "") +
      (c.emails || []).map(function (e) { return kit.pill(e, { line: true, icon: "mail" }); }).join("") +
      (c.phones || []).map(function (p) { return kit.pill(p, { line: true, icon: "phone" }); }).join("") +
      kit.pill(c.last_reply_at ? T("Last reply {when}", { when: C.ago(c.last_reply_at) }) : T("No reply yet"), { line: true, icon: "clock" });
  }

  /* A new mail to them: in the Inbox when the board has it now, else in the mail program of
     their computer or phone. */
  function writeTo(email) {
    function open(url) { return rev0.call("open", { url: url }); }
    rev0.call("open", { look: "/?app=inbox" }).then(function (answer) { return !!(answer && answer.there); }, function () { return false; }).then(function (there) {
      if (!there) return open("mailto:" + email);
      return open("/?app=inbox&path=" + encodeURIComponent("/write?to=" + encodeURIComponent(email)));
    }).catch(function (err) { C.fail(T("Could not open a mail"), err); });
  }

  function wire(box) {
    var c = shown;
    C.wirePage(box, function () { C.editContact(c.id); });
    if (!c) return;
    C.wireNote(box, c.id, null, "note:contact:" + c.id);
    function addDeal() { C.editDeal(null, { contact_id: c.id, company_id: c.company_id }); }
    box.querySelector('[data-act="add-deal"]').onclick = addDeal;
    box.querySelector('[data-act="add-deal-side"]').onclick = addDeal;
    var mail = box.querySelector('[data-act="mail"]');
    if (mail) mail.onclick = function (e) { e.preventDefault(); writeTo(c.email); };
    box.querySelector('[data-act="note"]').onclick = function () { box.querySelector("[data-note] textarea").focus(); };
  }

  C.views.contacts = {
    list: list,
    panel: panel,
    wire: wire,
    page: true,
    name: function () { return shown && shown.name; },
    add: function (preset) { return C.editContact(null, preset); },
    edit: function (id) { return C.editContact(id); },
    tools: function () { return C.searchBox(T("Search contacts"), search); },
    bind: function (box) { C.wireSearch(box, function (text) { search = text; }); },
  };
})();
