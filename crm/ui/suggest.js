/* People you talk to: who writes, meets or chats with you and is not a contact
   yet, from the Inbox, the Messaging and the Calendar (people.js), strongest first. Each says
   why it is there and takes one of three answers: Add, Same person as (a contact) and Not a
   contact. Several can be added at once. Nothing is written but on those presses. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  var APPS = { mail: T("Mail"), meeting: T("Calendar"), chat: T("WhatsApp") };
  /* What is drawn now: the people and the ones ticked. */
  var shown = { people: [], picked: {} };
  var STEP = 60;
  var most = STEP;

  C.peopleCount = null;

  function load() {
    return C.readApps().then(function (data) {
      return Promise.all([C.contactsWithAddresses(data), C.dismissedKeys()]).then(function (r) {
        var people = C.suggest(data, r[0], r[1]);
        C.peopleCount = people.length;
        return { data: data, people: people };
      });
    });
  }

  function personOf(el) {
    var row = el && el.closest ? el.closest("[data-person]") : null;
    var key = row && row.getAttribute("data-person");
    return shown.people.filter(function (p) { return p.key === key; })[0] || null;
  }

  function hint(p) {
    if (!p.hint) {
      return p.twins && p.twins.length ? '<span class="quiet">' + C.esc(T("Same name in another app: maybe one person. Add one, then join the other with Same person as.")) + "</span>" : "";
    }
    var text = p.hint.why === "number"
      ? T("Maybe {name}: their number is written without its country code.", { name: p.hint.contact.name })
      : T("Same name as your contact {name}.", { name: p.hint.contact.name });
    return '<span class="row hint">' + kit.icon("link") + "<span>" + C.esc(text) + "</span></span>";
  }

  function row(p) {
    var apps = Object.keys(p.apps).map(function (a) { return APPS[a]; }).join(", ");
    var name = p.name === p.address ? "" : '<span class="quiet">' + C.esc(p.address) + "</span>";
    return '<li class="person-row" data-item data-person="' + C.esc(p.key) + '" tabindex="0">' +
      '<label class="pick" title="' + C.esc(T("Pick to add")) + '"><input type="checkbox" data-pick' + (shown.picked[p.key] ? " checked" : "") +
      ' aria-label="' + C.esc(T("Pick {name}", { name: p.name })) + '"></label>' +
      kit.avatar(p.name, { size: "l" }) +
      '<div class="col sp g4"><span class="row wraps"><span class="b">' + C.esc(p.name) + "</span>" + name + "</span>" +
      kit.line([apps, C.reasonOf(p)]) + hint(p) + "</div>" +
      '<div class="row wraps acts">' +
      kit.button({ label: T("Add"), size: "sm", attrs: { "data-answer": "add" } }) +
      kit.button({ label: T("Same person as"), kind: "ghost", size: "sm", attrs: { "data-answer": "same" } }) +
      kit.button({ label: T("Not a contact"), kind: "ghost", size: "sm", attrs: { "data-answer": "dismiss" } }) +
      "</div></li>";
  }

  /* In the bar: how many there are and, once some are ticked, the button that adds them. */
  function head() {
    var n = Object.keys(shown.picked).length;
    C.sum('<span class="row wraps">' + C.counted(T("1 person you talk to is not a contact yet"), T("{n} people you talk to are not contacts yet"), C.peopleCount) +
      (n ? kit.button({ label: T("Add the {n} picked", { n: kit.number(n) }), icon: "user-plus", size: "sm", attrs: { "data-add-picked": true } }) : "") + "</span>");
    var b = document.querySelector("#sum [data-add-picked]");
    if (b) b.onclick = function () { addPicked(b); };
  }

  function none(data) {
    var off = !data.mail && !data.chats && !data.events;
    return kit.empty(off
      ? { icon: "users", title: T("No app to read people from"), text: T("Add the Inbox, Messaging or the Calendar: the people you talk to there show here.") }
      : { icon: "check", title: T("Everyone you talk to is a contact"), text: T("New people you write, meet or chat with show here.") });
  }

  function list(view, old) {
    if (!view.querySelector(".people")) view.innerHTML = kit.waiting(6);
    return load().then(function (r) {
      if (old && old()) return;
      shown.people = r.people.slice(0, most);
      var keys = {};
      shown.people.forEach(function (p) { keys[p.key] = true; });
      Object.keys(shown.picked).forEach(function (k) { if (!keys[k]) delete shown.picked[k]; });
      if (!shown.people.length) {
        C.sum("");
        view.innerHTML = none(r.data);
        return;
      }
      head();
      view.innerHTML = '<div class="wrap people"><ul class="col">' + shown.people.map(row).join("") + "</ul>" + C.moreRows(shown.people.length, r.people.length, "people", STEP) + '<p class="quiet">' +
        C.esc(T("From your mail, WhatsApp and calendar, strongest first. Nothing is added until you press.")) +
        (C.readMost(r.data) ? " " + C.esc(T("The newest 500 of each are read.")) : "") + "</p></div>";
      wire(view);
      C.wireMore(view, function () {
        most += STEP;
        C.render();
      });
    });
  }

  /* ---------- the answers ---------- */

  function done(text) {
    kit.toast(text, { state: "done" });
    return C.render();
  }

  function add(p) {
    return C.addPeople([p]).then(function () { return done(T("{name} added to your contacts", { name: p.name })); });
  }

  function dismiss(p) {
    return C.dismissPerson(p).then(function () { return done(T("{name} will not be suggested again", { name: p.name })); });
  }

  /* Same person as: find the contact; the address joins them. */
  function same(p) {
    var hint = p.hint && p.hint.contact;
    var f = { name: "same", label: T("Contact"), source: "contact", value: hint ? { id: hint.id, name: hint.name, more: hint.emails[0] || hint.phones[0] } : null };
    var d = kit.dialog('<div class="col g12"><h2 class="name">' + C.esc(T("Same person as")) + "</h2>" +
      '<p class="sec">' + C.esc(T("{address} joins the contact you pick, with their other emails and numbers.", { address: p.address })) + "</p>" + C.pickBox(f) +
      '<p class="bad-text" data-msg role="alert" hidden></p>' +
      '<div class="row"><span class="sp"></span>' + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-no": true } }) +
      kit.button({ label: T("Join"), kind: "pri", attrs: { "data-yes": true } }) + "</div></div>");
    var pick = C.wirePick(d.root.querySelector("[data-pick]"), f);
    d.root.querySelector("[data-no]").onclick = d.close;
    d.root.querySelector("[data-yes]").onclick = function () {
      pick.settle().then(function () {
        var c = pick.value();
        if (!c || c.unsure) return pick.ask();
        var write = c.add ? C.addPeople([Object.assign({}, p, { name: c.add })]) : C.addToContact(p, c.id);
        return write.then(function () {
          d.close();
          return done(T("{address} added to {name}", { address: p.address, name: c.name || c.add }));
        });
      }).catch(function (err) {
        var msg = d.root.querySelector("[data-msg]");
        msg.textContent = T("Could not join them") + ". " + C.message(err);
        msg.hidden = false;
      });
    };
    return Promise.resolve();
  }

  var ANSWERS = { add: add, same: same, dismiss: dismiss };

  C.answerPerson = function (answer, p) {
    return ANSWERS[answer](p).catch(function (err) { C.fail(T("Could not do it"), err); });
  };

  function addPicked(button) {
    var picked = shown.people.filter(function (p) { return shown.picked[p.key]; });
    if (!picked.length) return;
    button.disabled = true;
    C.addPeople(picked).then(function () {
      shown.picked = {};
      return done(picked.length === 1 ? T("1 contact added") : T("{n} contacts added", { n: picked.length }));
    }, function (err) {
      button.disabled = false;
      C.fail(T("Could not add them"), err);
    });
  }

  function wire(view) {
    view.querySelector(".people").onclick = function (e) {
      var b = e.target.closest("[data-answer]");
      var p = personOf(e.target);
      if (b && p) {
        b.disabled = true;
        C.answerPerson(b.getAttribute("data-answer"), p).then(function () { b.disabled = false; });
      }
    };
    view.querySelector(".people").onchange = function (e) {
      var p = e.target.hasAttribute("data-pick") && personOf(e.target);
      if (!p) return;
      if (e.target.checked) shown.picked[p.key] = true;
      else delete shown.picked[p.key];
      head();
    };
  }

  /* The shared keys: A adds the person the keys are on, Cmd+K lists the three answers. */
  C.peopleActions = function () {
    var on = function (item) { return C.here().indexOf("/people") === 0 && personOf(item); };
    kit.action({ id: "person-add", label: T("Add"), icon: "user-plus", key: "a", item: true, when: on, run: function (item) { return C.answerPerson("add", personOf(item)); } });
    kit.action({ id: "person-same", label: T("Same person as"), icon: "link", item: true, when: on, run: function (item) { return C.answerPerson("same", personOf(item)); } });
    kit.action({ id: "person-dismiss", label: T("Not a contact"), icon: "x", item: true, when: on, run: function (item) { return C.answerPerson("dismiss", personOf(item)); } });
  };

  C.views.people = {
    list: list,
    tools: function () {
      return kit.button({ icon: "refresh-cw", kind: "ghost", title: T("Read again"), attrs: { "data-act": "again" } });
    },
    bind: function (box) {
      box.querySelector('[data-act="again"]').onclick = function () {
        C.readApps(true);
        C.render();
      };
    },
  };
})();
