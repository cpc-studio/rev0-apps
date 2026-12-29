/* What the pages write: each press is one batch, all of it or nothing. A record that is
   saved changes only the fields that changed since its form opened, and says so when somebody
   changed the same one meanwhile. Migration 005 keeps the rest: the numbers, who changed what,
   and that nothing of a deleted person stays. */
(function () {
  "use strict";
  var C = (window.CRM = window.CRM || {});

  /* ---------- searching ---------- */

  var LETTERS = { "œ": "oe", "æ": "ae", "ß": "ss", "ø": "o", "đ": "d", "ð": "d", "ł": "l", "þ": "th", "ı": "i" };
  /* As the board's fold(): small letters without their accents. */
  C.fold = function (text) {
    return String(text == null ? "" : text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[œæßøđðłþı]/g, function (c) { return LETTERS[c]; });
  };

  var TWO = " 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 ";
  /* The digits a typed number ends with, without its country and its leading 0, so it finds
     every way to write it; "" for what is no number. */
  C.digits = function (text) {
    text = String(text || "").trim().replace(/\(0\)/g, "");
    if (!/^[\d\s\u00a0\u202f().\/+-]+$/.test(text)) return "";
    var all = text.replace(/\D/g, "");
    if (all.length < 3) return "";
    var abroad = /^00/.test(all) ? all.slice(2) : text.charAt(0) === "+" || (all.length > 10 && all.charAt(0) !== "0") ? all : "";
    var own = abroad ? abroad.slice(/^[17]/.test(abroad) ? 1 : TWO.indexOf(" " + abroad.slice(0, 2) + " ") >= 0 ? 2 : 3) : all;
    own = own.replace(/^0/, "");
    return own.length < 3 ? abroad || all : own;
  };

  /* Where a search looks, by the table's letter in the query. The folded column, or the text
     folded now for a row somebody wrote past the app. */
  var FOLDED = {
    contact: "coalesce({t}.folded, fold({t}.name || char(31) || coalesce({t}.email, '') || char(31) || coalesce({t}.title, '')))",
    company: "coalesce({t}.folded, fold({t}.name || char(31) || coalesce({t}.website, '')))",
    deal: "coalesce({t}.folded, fold({t}.title))",
  };
  function folded(what, t) { return FOLDED[what].replace(/\{t\}/g, t); }

  /* A search as SQL: every word in one of `places` ({ c: "contact", co: "company" }, letter to
     table), or for a contact in their other addresses, or the digits of their numbers.
     { sql, params }, "1" when nothing is typed. */
  C.matching = function (text, places) {
    var words = String(text || "").trim().split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return { sql: "1", params: [] };
    var person = Object.keys(places).filter(function (t) { return places[t] === "contact"; })[0];
    var params = [];
    var sql = words.map(function (word) {
      var any = Object.keys(places).map(function (t) {
        params.push(word);
        return "instr(" + folded(places[t], t) + ", fold(?)) > 0";
      });
      if (person) {
        params.push(word);
        any.push(person + ".id IN (SELECT contact_id FROM contact_address WHERE instr(coalesce(folded, fold(value)), fold(?)) > 0)");
      }
      return "(" + any.join(" OR ") + ")";
    }).join(" AND ");
    var digits = person ? C.digits(text) : "";
    if (digits) {
      params.push(digits);
      sql = "((" + sql + ") OR " + person + ".id IN (SELECT contact_id FROM contact_address WHERE kind = 'phone' AND instr(folded, ?) > 0))";
    }
    return { sql: sql, params: params };
  };

  /* ---------- writing ---------- */

  /* The texts a search reads, for what the data's own triggers leave: a name with accents. */
  var FILL = [
    "UPDATE contact SET folded = " + folded("contact", "contact") + " WHERE folded IS NULL",
    "UPDATE company SET folded = " + folded("company", "company") + " WHERE folded IS NULL",
    "UPDATE deal SET folded = " + folded("deal", "deal") + " WHERE folded IS NULL",
    "UPDATE contact_address SET folded = fold(value) WHERE folded IS NULL",
  ];

  /* Statements ([sql, params]) written together, or none of them. Resolves to what each did. */
  C.write = function (statements) {
    return rev0.call("db.batch", { statements: statements.concat(FILL.map(function (sql) { return [sql]; })).map(function (s) {
      return { sql: s[0], params: s[1] || [] };
    }) }).then(function (answer) { return answer.results; });
  };
  /* Rows an agent wrote straight into the tables get their folded text. */
  C.fillFolded = function () { return C.write([]); };

  var TABLE_OF = { contact_id: "contact", company_id: "company" };
  function next(what) { return "(SELECT n + 1 FROM number_state WHERE what = '" + what + "')"; }
  function last(what) { return "(SELECT n FROM number_state WHERE what = '" + what + "')"; }

  /* A value as SQL: "?" and its parameter, or for somebody added in the form ({ add: name })
     the number they just took. */
  function value(field, v, params) {
    if (v && v.add) return last(TABLE_OF[field]);
    params.push(v == null ? null : v);
    return "?";
  }

  /* Who is added with the record: "Add NAME" in its form. `only` guards them as the record is. */
  function added(values, only) {
    var out = [];
    ["company_id", "contact_id"].forEach(function (field) {
      var v = values[field];
      if (!v || !v.add) return;
      var what = TABLE_OF[field];
      var params = [v.add];
      var company = field === "contact_id" && "company_id" in values ? value("company_id", values.company_id, params) : "NULL";
      out.push(["INSERT INTO " + what + " (id, name" + (what === "contact" ? ", company_id" : "") + ") SELECT " + next(what) + ", ?" +
        (what === "contact" ? ", " + company : "") + (only ? " WHERE " + only.sql : ""), params.concat(only ? only.params : [])]);
    });
    return out;
  }

  /* A new record. Resolves to its number. `more(sql)` gives what goes with it, `sql` being its
     number. */
  C.insert = function (what, values, more) {
    var fields = Object.keys(values);
    var params = [];
    var first = added(values);
    var places = fields.map(function (f) { return value(f, values[f], params); });
    first.push(["INSERT INTO " + what + " (id, " + fields.join(", ") + ") VALUES (" + [next(what)].concat(places).join(", ") + ")", params]);
    var at = first.length - 1;
    return C.write(first.concat(more ? more(last(what)) : [])).then(function (r) { return r[at].last_id; });
  };

  function empty(v) { return v == null || v === ""; }
  C.same = function (a, b) { return empty(a) ? empty(b) : !empty(b) && !a.add && !b.add && String(a) === String(b); };

  /* Saves the fields of a record that differ from `base`, what they said when the form opened,
     and only while they still say it. Resolves to { done }, { gone } when the record was
     deleted, or { clash: [{ field, theirs, who, at }], now } for the fields somebody else
     changed too: nothing is written then. `more(only)` gives statements that go with it. */
  C.update = function (what, id, base, values, more, again) {
    var fields = Object.keys(values).filter(function (f) { return !C.same(values[f], base[f]); });
    var rest = more ? more() : [];
    if (!fields.length && !rest.length) return Promise.resolve({ done: true });
    var still = { sql: "EXISTS (SELECT 1 FROM " + what + " WHERE id = ?" + fields.map(function (f) { return " AND " + f + " IS ?"; }).join("") + ")",
      params: [id].concat(fields.map(function (f) { return base[f] == null ? null : base[f]; })) };
    var params = [];
    var sets = fields.map(function (f) { return f + " = " + value(f, values[f], params); });
    if (what === "deal" && fields.length) {
      sets.push("updated_at = ?");
      params.push(C.now());
    }
    var statements = added(pick(values, fields), still);
    var at = statements.length;
    statements.push(sets.length
      ? ["UPDATE " + what + " SET " + sets.join(", ") + " WHERE id = ? AND " + still.sql, params.concat([id], still.params)]
      : ["UPDATE " + what + " SET id = id WHERE id = ?", [id]]);
    /* Runs only when the record took the change: changes() is what the line above did. */
    statements.push(["INSERT OR REPLACE INTO crm_setting (key, value) VALUES ('saved', changes())"]);
    var took = "(SELECT value FROM crm_setting WHERE key = 'saved') <> '0'";
    if (fields.length) {
      statements.push(["UPDATE change_log SET who = 'page' WHERE what = ? AND id = ? AND who = '' AND field IN (" + fields.map(function () { return "?"; }).join(", ") + ") AND " + took,
        [what, id].concat(fields)]);
    }
    rest.forEach(function (s) { statements.push([s[0] + " AND " + took, s[1]]); });
    statements.push(["DELETE FROM crm_setting WHERE key = 'saved'"]);
    return C.write(statements).then(function (r) {
      if (r[at].changes) return { done: true };
      return clash(what, id, base, values, fields).then(function (found) {
        /* What changed meanwhile now says the same as this form, or the field was given back. */
        if (!found.clash || found.clash.length || again > 2) return found;
        return C.update(what, id, found.now, values, more, (again || 0) + 1);
      });
    });
  };

  function pick(values, fields) {
    var out = {};
    fields.forEach(function (f) { out[f] = values[f]; });
    return out;
  }

  function clash(what, id, base, values, fields) {
    return Promise.all([
      C.query("SELECT * FROM " + what + " WHERE id = ?", [id]),
      C.query("SELECT field, who, at FROM change_log WHERE what = ? AND id = ?", [what, id]),
    ]).then(function (r) {
      var now = r[0][0];
      if (!now) return { gone: true };
      var by = {};
      r[1].forEach(function (c) { by[c.field] = c; });
      return { now: now, clash: fields.filter(function (f) { return !C.same(now[f], base[f]) && !C.same(now[f], values[f]); }).map(function (f) {
        return { field: f, theirs: now[f], who: (by[f] || {}).who || "", at: (by[f] || {}).at || "" };
      }) };
    });
  }

  /* ---------- letting go ---------- */

  /* A mail the board did not let go of: nothing is left to do once it was sent or discarded, or
     the board has none of that number. One that is leaving may still fail and be sent later, so
     its number is kept and asked again: `err` goes on. */
  function settled(id, err) {
    if (err && err.code === "not_found") return;
    if (!err || err.code === "not_allowed" || err.code === "unavailable") throw err;
    return rev0.call("outbox.list", { limit: 200 }).then(function (items) {
      var it = (Array.isArray(items) ? items : []).filter(function (i) { return i && String(i.id) === String(id); })[0];
      if (!it || it.leaving || (it.state !== "sent" && it.state !== "declined")) throw err;
    });
  }

  /* The mails of somebody who was deleted wait in the board's Outbox no more. The board takes
     that from a person's press alone, so what an agent's deletion left goes with the next one. */
  C.letGo = function () {
    return C.query("SELECT outbox_id FROM let_go_log LIMIT 100").then(function (rows) {
      C.toLetGo = rows.length > 0;
      if (!rows.length) return;
      return Promise.all(rows.map(function (r) {
        return rev0.call("outbox.discard", { id: Number(r.outbox_id) }).then(null, function (err) {
          return settled(r.outbox_id, err);
        }).then(function () { return r.outbox_id; }).catch(function () { return null; });
      })).then(function (gone) {
        gone = gone.filter(Boolean);
        C.toLetGo = gone.length < rows.length;
        if (gone.length) return C.write(gone.map(function (id) { return ["DELETE FROM let_go_log WHERE outbox_id = ?", [id]]; }));
      });
    });
  };
})();
