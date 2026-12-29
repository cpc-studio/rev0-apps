/* One person across mail, WhatsApp and the calendar. Reads what the Inbox, the
   Messaging and the Calendar already hold, through their shares, on the board: no model, no
   outside service. An app the board does not have is skipped. Matching is kit.people's, the
   one every app uses. Nothing here writes, but the three answers of "People you talk to"
   (add, addTo, dismiss), each run on the human's press. */
(function () {
  "use strict";
  var C = window.CRM;
  var P = window.kit.people;

  var PAGE = 100;
  var PAGES = 5;
  /* The apps' records are read again after this long (the page draws again on every change). */
  var FRESH = 60000;
  var DAY = 86400000;
  /* A thread or an event with more people than this is a list or an all hands: it counts
     for no one. */
  var CROWD = 12;

  /* ---------- reading ---------- */

  /* The newest records of a share, PAGES pages at most, or those `ask` names ({ query } or
     { where }); null when the board has no such app or the CRM may not read it. */
  function readAll(share, ask) {
    var out = [];
    function page(n) {
      return rev0.call("shares.find", Object.assign({ share: share, query: "", limit: PAGE, page: n }, ask)).then(function (r) {
        var got = (r && r.records) || [];
        got.forEach(function (rec) {
          var f = rec.fields || {};
          f.key = rec.key;
          out.push(f);
        });
        return got.length === PAGE && n + 1 < PAGES ? page(n + 1) : out;
      });
    }
    return page(0).catch(function () { return null; });
  }

  var cache = null;

  /* { mail, chats, events }: each app's records, or null for an app the board lacks. */
  C.readApps = function (again) {
    if (!again && cache && Date.now() - cache.at < FRESH) return cache.ready;
    var ready = Promise.all([readAll("inbox.threads"), readAll("messaging.chats"), readAll("calendar.events")]).then(function (r) {
      return { mail: r[0], chats: r[1], events: r[2] };
    });
    cache = { at: Date.now(), ready: ready };
    ready.catch(function () { cache = null; });
    return ready;
  };

  /* Whether the apps hold more than what was read, so the page can say so. */
  C.readMost = function (data) {
    return [data.mail, data.chats, data.events].some(function (l) { return l && l.length >= PAGE * PAGES; });
  };

  var about = { key: "", at: 0, ready: null };
  /* What the apps hold about one contact, however old: asked by each of their emails and
     numbers, on top of the newest records `data` holds. */
  C.readAbout = function (contact, data) {
    var key = JSON.stringify([contact.id, contact.emails, contact.phones]);
    if (about.key !== key || Date.now() - about.at > FRESH) {
      var none = function () { return Promise.resolve(null); };
      var emails = contact.emails.map(P.email).filter(Boolean).slice(0, 10);
      var asks = function (share, has, list) {
        return !has ? [none()] : list.map(function (ask) { return readAll(share, ask); });
      };
      var by = emails.map(function (e) { return { query: e }; });
      about = { key: key, at: Date.now(), ready: Promise.all([
        Promise.all(asks("inbox.threads", data.mail, by)),
        Promise.all(asks("messaging.chats", data.chats, [{ where: { contact: String(contact.id) } }].concat(contact.phones.slice(0, 10).map(function (n) { return { query: n }; })))),
        Promise.all(asks("calendar.events", data.events, by)),
      ]) };
    }
    return about.ready.then(function (r) {
      return { mail: joined(data.mail, r[0]), chats: joined(data.chats, r[1]), events: joined(data.events, r[2]) };
    });
  };

  /* Lists of one share's records as one, without twins. */
  function joined(first, lists) {
    var seen = {};
    return [first].concat(lists).reduce(function (all, list) {
      (list || []).forEach(function (r) {
        if (seen[r.key]) return;
        seen[r.key] = true;
        all.push(r);
      });
      return all;
    }, []);
  }

  /* The contacts the apps' people may be, by an email, the end of a number or a name, with all
     their emails and numbers: [{ id, name, emails, phones }]. Of 50,000 only those. */
  C.contactsWithAddresses = function (data) {
    var emails = [];
    var ends = [];
    var names = [];
    C.gather(data).forEach(function (p) {
      if (p.kind === "email") emails.push(p.address);
      else ends.push(p.address.replace(/\D/g, "").slice(-8));
      if (P.name(p.name).length >= 3) names.push(P.name(p.name));
    });
    var plain = "-_.,;:'()\"/".split("").reduce(function (sql, c) { return "replace(" + sql + ", '" + c.replace("'", "''") + "', ' ')"; },
      "substr(folded, 1, instr(folded, char(31)) - 1)");
    var found = "SELECT contact_id AS id FROM contact_address WHERE kind = 'email' AND folded IN (SELECT value FROM json_each(?1)) " +
      "UNION SELECT contact_id FROM contact_address WHERE kind = 'phone' AND substr(folded, -8) IN (SELECT value FROM json_each(?2)) " +
      "UNION SELECT id FROM contact WHERE trim(" + plain + ") IN (SELECT value FROM json_each(?3))";
    var params = [JSON.stringify(emails), JSON.stringify(ends), JSON.stringify(names)];
    return Promise.all([
      C.query("SELECT id, name, email, phone FROM contact WHERE id IN (" + found + ") ORDER BY folded, id LIMIT 5000", params),
      C.query("SELECT contact_id, kind, value FROM contact_address WHERE contact_id IN (" + found + ") ORDER BY main DESC, id LIMIT 5000", params),
    ]).then(function (r) {
      var byId = {};
      var list = r[0].map(function (c) {
        byId[c.id] = { id: c.id, name: c.name, emails: c.email ? [c.email] : [], phones: c.phone ? [c.phone] : [] };
        return byId[c.id];
      });
      r[1].forEach(function (a) {
        var c = byId[a.contact_id];
        var to = c && (a.kind === "email" ? c.emails : c.phones);
        if (to && to.indexOf(a.value) < 0) to.push(a.value);
      });
      return list;
    });
  };

  /* ---------- the apps' records, as people ---------- */

  function json(text) {
    if (Array.isArray(text)) return text;
    try {
      var v = JSON.parse(text || "[]");
      return Array.isArray(v) ? v : [];
    } catch (e) {
      return [];
    }
  }

  function time(at) {
    var t = C.parseTime ? C.parseTime(at) : Date.parse(at);
    return isNaN(t) ? 0 : t;
  }

  /* A direct chat with a number: not a group, not a broadcast, a number WhatsApp gave. */
  function direct(chat) {
    var jid = String(chat.jid || chat.key || "");
    return !chat.is_group && !/@(g\.us|broadcast|newsletter)$/.test(jid) && /^\+\d{6,}$/.test(String(chat.phone || "").replace(/\s/g, ""));
  }

  /* The human's own addresses: the accounts the apps read, and an address on most threads
     or events (the human's own, where the account has no name). */
  C.ownAddresses = function (data) {
    var own = {};
    var seen = {};
    var threads = data.mail || [];
    var events = data.events || [];
    threads.concat(events).forEach(function (r) {
      var a = P.email(r.account);
      if (a) own[a] = true;
    });
    function count(list, people) {
      list.forEach(function (r) {
        var here = {};
        people(r).forEach(function (a) { here[P.email(a)] = true; });
        Object.keys(here).forEach(function (a) { if (a) seen[a] = (seen[a] || 0) + 1; });
      });
      Object.keys(seen).forEach(function (a) { if (list.length >= 6 && seen[a] >= list.length * 0.6) own[a] = true; });
      seen = {};
    }
    count(threads, function (t) { return json(t.people).map(function (p) { return p.email; }).concat([t.from_email]); });
    count(events, function (e) { return json(e.attendees).map(function (p) { return p.email; }).concat([e.organizer]); });
    return own;
  };

  /* Whether a mail thread says nothing of people: Gmail's Noise, a robot or a team writing. */
  function noisy(t) {
    return P.noise(t.labels) || P.bulk(t.from_email);
  }

  function nobody(address) {
    return P.bulk(address) || /(resource|group|import)\.calendar\.google\.com$/.test(address);
  }

  /* Each person the apps show, by key ("email:<address>", "phone:<number>"): their name, how
     many mails, meetings and chats, from whom, when last, in which apps and the records. */
  C.gather = function (data) {
    var own = C.ownAddresses(data);
    var people = {};
    function person(kind, value, name) {
      var key = kind + ":" + value;
      var p = people[key] || (people[key] = { key: key, kind: kind, address: value, name: "", mails: 0, wrote: 0, answered: 0, meetings: 0, chats: 0, saved: false, last: 0, apps: {}, records: [] });
      if (name && (!p.name || p.name === p.address)) p.name = String(name).trim();
      return p;
    }
    function saw(p, app, at, record) {
      p.apps[app] = true;
      p.last = Math.max(p.last, at);
      if (record) p.records.push(record);
    }
    (data.mail || []).forEach(function (t) {
      if (noisy(t)) return;
      var list = json(t.people).concat([{ email: t.from_email, name: t.from_name }]);
      var here = {};
      list.forEach(function (x) {
        var a = P.email(x && x.email);
        if (!a || own[a] || nobody(a) || here[a]) return;
        here[a] = person("email", a, x.name);
      });
      var keys = Object.keys(here);
      if (keys.length > CROWD) return;
      var at = time(t.last_at);
      /* The human wrote on it: they sent its last message, or Gmail files it as sent. */
      var mine = !!own[P.email(t.from_email)] || /(^|\s)SENT(\s|$)/.test(String(t.labels || ""));
      keys.forEach(function (a) {
        var p = here[a];
        p.mails += 1;
        if (a === P.email(t.from_email)) p.wrote += 1;
        if (mine) p.answered += 1;
        saw(p, "mail", at, "record:inbox/threads/" + t.key);
      });
    });
    (data.events || []).forEach(function (e) {
      var guests = json(e.attendees).concat([{ email: e.organizer }]);
      var here = {};
      guests.forEach(function (g) {
        var a = P.email(g && g.email);
        if (!a || own[a] || nobody(a) || here[a]) return;
        here[a] = person("email", a, g.name);
      });
      var keys = Object.keys(here);
      if (keys.length > CROWD) return;
      var at = time(e.start_at);
      keys.forEach(function (a) {
        here[a].meetings += 1;
        saw(here[a], "meeting", at, "record:calendar/events/" + e.key);
      });
    });
    (data.chats || []).forEach(function (c) {
      if (!direct(c)) return;
      var number = P.phoneKey(c.phone, true);
      if (!number) return;
      var named = c.name && !/^\+?[\d\s]+$/.test(c.name) ? c.name : "";
      var p = person("phone", number, named);
      p.chats += 1;
      p.saved = p.saved || !!named;
      if (c.contact) p.linked = String(c.contact);
      saw(p, "chat", time(c.last_at), "record:messaging/chats/" + (c.jid || c.key));
    });
    return Object.keys(people).map(function (k) {
      var p = people[k];
      if (!p.name) p.name = p.address;
      return p;
    });
  };

  /* How strong a person is: how recently, how often and in how many apps. */
  C.score = function (p, now) {
    var days = p.last ? Math.max(0, (now - p.last) / DAY) : 365;
    var apps = Object.keys(p.apps).length;
    /* A chat with a name the human saved in WhatsApp weighs more than a bare number. */
    var chats = p.chats * (p.saved ? 4 : 1);
    var often = Math.log(1 + p.mails + p.wrote + 2 * p.answered + 3 * p.meetings + chats) / Math.LN2;
    return often + 3 * Math.exp(-days / 45) + 2 * (apps - 1);
  };

  /* Whether a person is worth a suggestion, in the last year: a meeting, a chat (a bare
     number only in the last three months), or mail the human answered, or mail from someone
     with a person's full name (a shop or a bank writes under one word). */
  function worth(p, now) {
    var age = p.last ? now - p.last : Infinity;
    if (age > 365 * DAY) return false;
    if (p.meetings > 0) return true;
    if (p.chats > 0 && (p.saved || age < 90 * DAY)) return true;
    var full = /\S+\s+\S+/.test(p.name) && p.name !== p.address;
    return p.answered > 0 || (p.wrote > 0 && full);
  }

  /* The people who are not contacts yet, strongest first: each with its `contact` when a
     number may be theirs (its country unknown) or when the name is a contact's. A sure
     match, a chat linked by hand and a person dismissed are left out. */
  C.suggest = function (data, contacts, dismissed, now) {
    now = now || Date.now();
    var gone = {};
    (dismissed || []).forEach(function (k) { gone[k] = true; });
    var byName = {};
    contacts.forEach(function (c) { byName[P.name(c.name)] = c; });
    var out = [];
    C.gather(data).forEach(function (p) {
      if (gone[p.key] || p.linked || !worth(p, now)) return;
      var hit = P.find(p.kind === "email" ? { emails: [p.address] } : { phones: [p.address], international: true }, contacts);
      if (hit && hit.how === "same") return;
      p.score = C.score(p, now);
      if (hit) p.hint = { contact: hit.contact, why: "number" };
      else if (byName[P.name(p.name)] && P.name(p.name).length >= 3) p.hint = { contact: byName[P.name(p.name)], why: "name" };
      out.push(p);
    });
    /* The same name in two apps: a suggestion to join, never a join. */
    var named = {};
    out.forEach(function (p) {
      var n = P.name(p.name);
      if (n.length < 3 || n === P.name(p.address)) return;
      (named[n] = named[n] || []).push(p);
    });
    Object.keys(named).forEach(function (n) {
      var same = named[n];
      if (same.length < 2) return;
      same.forEach(function (p) { p.twins = same.filter(function (q) { return q !== p; }).map(function (q) { return q.key; }); });
    });
    return out.sort(function (a, b) { return b.score - a.score || b.last - a.last; });
  };

  /* Why a person is suggested: "12 mails, 2 meetings, last on Friday". */
  C.reasonOf = function (p, now) {
    var parts = [];
    if (p.mails) parts.push(p.mails === 1 ? T("1 mail") : T("{n} mails", { n: p.mails }));
    if (p.meetings) parts.push(p.meetings === 1 ? T("1 meeting") : T("{n} meetings", { n: p.meetings }));
    if (p.chats) parts.push(T("a WhatsApp chat"));
    if (p.last) parts.push(T("last {when}", { when: C.lastOn(p.last, now) }));
    return parts.join(", ");
  };

  /* "on Friday" within the week, else "on Dec 4". */
  C.lastOn = function (at, now) {
    var days = ((now || Date.now()) - at) / DAY;
    var d = new Date(at);
    if (days < 1 && d.getDate() === new Date(now || Date.now()).getDate()) return T("today");
    if (days < 7) return T("on {day}", { day: d.toLocaleDateString(T.locale, { weekday: "long" }) });
    return T("on {day}", { day: d.toLocaleDateString(T.locale, { month: "short", day: "numeric" }) });
  };

  /* ---------- the three answers, each on the human's press ---------- */

  /* Add: new contacts with the people's names and addresses, all of them or none. */
  C.addPeople = function (people) {
    var at = C.now();
    return C.write(people.map(function (p) {
      return ["INSERT INTO contact (id, name, email, phone, created_at) VALUES ((SELECT n + 1 FROM number_state WHERE what = 'contact'), ?, ?, ?, ?)",
        [cut(p.name || p.address), p.kind === "email" ? p.address : null, p.kind === "phone" ? p.address : null, at]];
    }));
  };
  /* 200 signs at most, never half of one. */
  function cut(name) { return Array.from(String(name)).slice(0, 200).join(""); }

  /* Same person as: the address joins the contact, as their main one when they have none. */
  C.addToContact = function (p, contactId) {
    var column = p.kind === "email" ? "email" : "phone";
    return C.write([
      ["UPDATE contact SET " + column + " = ? WHERE id = ? AND trim(coalesce(" + column + ", '')) = ''", [p.address, contactId]],
      ["INSERT OR IGNORE INTO contact_address (contact_id, kind, value) VALUES (?, ?, ?)", [contactId, p.kind, p.address]],
    ]);
  };

  /* Not a contact: never suggested again. */
  C.dismissPerson = function (p) {
    return C.exec("INSERT OR REPLACE INTO person_dismissed (key, name, dismissed_at) VALUES (?, ?, ?)", [p.key, String(p.name || ""), C.now()]);
  };

  C.dismissedKeys = function () {
    return C.query("SELECT key FROM person_dismissed LIMIT 5000").then(function (rows) { return rows.map(function (r) { return r.key; }); });
  };

  /* ---------- a contact's timeline ---------- */

  /* A contact's mail threads, WhatsApp chats and meetings, by any of their emails and
     numbers, and the chats linked to them by hand in Messaging. */
  C.recordsOf = function (contact, data) {
    var me = { emails: contact.emails, phones: contact.phones };
    function mine(addresses, international) {
      var person = international ? { phones: addresses, international: true } : { emails: addresses };
      return P.match(person, me) === "same";
    }
    var out = [];
    (data.mail || []).forEach(function (t) {
      var all = json(t.people).map(function (p) { return p && p.email; }).concat([t.from_email]);
      if (!mine(all)) return;
      out.push({ type: "mail", title: t.subject || T("(no subject)"), at: t.last_at, text: t.snippet || "", record: "record:inbox/threads/" + t.key });
    });
    (data.chats || []).forEach(function (c) {
      var linked = c.contact != null && String(c.contact) === String(contact.id);
      if (!linked && (!direct(c) || !mine([c.phone], true))) return;
      out.push({ type: "chat", title: T("WhatsApp: {name}", { name: c.name || c.phone }), at: c.last_at, text: c.preview || "", record: "record:messaging/chats/" + (c.jid || c.key) });
    });
    (data.events || []).forEach(function (e) {
      var all = json(e.attendees).map(function (g) { return g && g.email; }).concat([e.organizer]);
      if (!mine(all)) return;
      out.push({ type: "meeting", title: e.title || T("Meeting"), at: e.start_at, text: e.location || "", record: "record:calendar/events/" + e.key });
    });
    return out;
  };
})();
