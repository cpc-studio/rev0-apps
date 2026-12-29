/* The CRM's one form, for every add and edit of a record, in the kit's dialog. It saves only
   what changed since it opened. When somebody else changed the same thing meanwhile it says who
   and when, shows both and asks which to keep. What is typed outlives a refresh (data-keep). */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;
  var open = null;

  C.closeForm = function () {
    if (open) open.close();
  };

  function keyOf(o, f) { return o.what + ":" + (o.id || "new") + ":" + f.name; }

  function box(f, keep) {
    if (f.type === "pick") return C.pickBox(Object.assign({ keep: keep }, f));
    var value = f.value == null ? "" : f.type === "money" ? C.typeAmount(f.value || "") : f.value;
    var attrs = kit.attrs({ name: f.name, placeholder: f.placeholder, "data-keep": f.type === "select" ? null : keep });
    var field;
    if (f.type === "select") {
      field = '<select class="in"' + attrs + ">" + f.options.map(function (o) {
        return '<option value="' + C.esc(o[0]) + '"' + (String(o[0]) === String(value) ? " selected" : "") + ">" + C.esc(o[1]) + "</option>";
      }).join("") + "</select>";
    } else if (f.type === "textarea") {
      field = '<textarea class="in" rows="' + (f.rows || 4) + '"' + attrs + ">" + C.esc(value) + "</textarea>";
    } else {
      field = '<input class="in" type="' + (f.type === "money" ? "text" : f.type || "text") + '"' + attrs +
        (f.type === "money" ? ' inputmode="decimal" autocomplete="off"' : "") + ' value="' + C.esc(value) + '">';
    }
    return '<label class="ask">' + C.esc(f.label) + (f.required ? " " + T("(required)") : "") + field +
      (f.hint ? "<small>" + C.esc(f.hint) + "</small>" : "") + "</label>" + (f.type === "money" ? '<div class="amount" data-amount="' + f.name + '"></div>' : "");
  }

  /* An amount as it is read, under its field; one that reads two ways is asked, in words. */
  function wireMoney(form, f) {
    var input = form.elements[f.name];
    var out = form.querySelector('[data-amount="' + f.name + '"]');
    var first = input.value;
    function choice(read, how) {
      return kit.button({ label: C.inWords(read[how]), size: "sm", attrs: { "data-how": how } });
    }
    function draw() {
      var read = C.readAmount(input.value);
      if (input.value === first || !input.value.trim() || read.error) out.innerHTML = "";
      else if (read.ask) {
        out.innerHTML = '<span class="sec">' + C.esc(T("“{text}” can be read two ways. Which one?", { text: input.value.trim() })) + '</span><span class="row wraps">' +
          choice(read, "thousand") + choice(read, "decimal") + "</span>";
      } else {
        var other = read.other == null ? "" : read.value === read.thousand ? "decimal" : "thousand";
        out.innerHTML = '<span class="quiet num">' + C.esc(C.money(read.value)) + (other
          ? ' <button type="button" class="link" data-how="' + other + '">' + C.esc(T("No, {amount}", { amount: C.inWords(read[other]).toLowerCase() })) + "</button>" : "") + "</span>";
      }
    }
    input.addEventListener("input", draw);
    out.onclick = function (e) {
      var b = e.target.closest("[data-how]");
      if (!b) return;
      C.readsAs(C.readAmount(input.value).sign, b.getAttribute("data-how"));
      draw();
      input.focus();
    };
    return {
      value: function () {
        if (input.value === first) return f.value == null ? 0 : f.value;
        var read = C.readAmount(input.value);
        if (read.error) throw at(input, read.error);
        if (read.ask) throw at(out.querySelector("button"), T("Say first which amount you mean."));
        return read.value;
      },
    };
  }

  /* An error with the box it is about. */
  function at(el, text) { return Object.assign(new Error(text), { el: el }); }

  /* o: { what, id (null for a new one), base (the record as it was read for the form), title,
     submit, path, fields: [{ name, label, type, value, options, source, required, hint, half,
     placeholder }], check(values), more(values, number) -> statements, saved(id), said(field,
     value) -> its words or a promise of them, gone (what to say when it was deleted meanwhile),
     question() -> promise of { title, lines, text, button }, remove() -> promise, removed() }.
     `number` is the SQL of the record's number. A field that is `apart` goes in more() alone. */
  C.form = function (o) {
    C.closeForm();
    open = kit.dialog(
      '<form class="col g16" novalidate><div class="row"><h2 class="head sp">' + C.esc(o.title) + "</h2>" +
      kit.button({ icon: "x", kind: "ghost", title: T("Close"), attrs: { "data-act": "cancel" } }) + "</div>" +
      '<div class="form-grid">' + o.fields.map(function (f) { return '<div class="' + (f.half ? "half" : "") + '">' + box(f, keyOf(o, f)) + "</div>"; }).join("") + "</div>" +
      '<p class="bad-text" data-msg role="alert" hidden></p>' +
      '<div class="row">' + (o.question ? kit.button({ label: T("Delete"), icon: "trash-2", kind: "bad", attrs: { "data-act": "delete" } }) : "") +
      '<span class="sp"></span><button type="submit" class="btn pri">' + C.esc(o.submit || T("Save")) + "</button></div></form>" +
      '<div class="col g16" data-step hidden></div>',
      function () {
        open = null;
        C.tellPlace();
      }
    );
    C.tellPlace(o.path, o.title);
    var mine = open;
    var form = mine.root.querySelector("form");
    var step = mine.root.querySelector("[data-step]");
    var save = form.querySelector('[type="submit"]');
    var base = o.base || {};
    var parts = {};
    o.fields.forEach(function (f) {
      if (f.type === "money") parts[f.name] = wireMoney(form, f);
      if (f.type === "pick") parts[f.name] = C.wirePick(form.querySelector('[data-pick="' + f.name + '"]'), f);
    });
    var first = form.querySelector(".form-grid input, .form-grid textarea");
    if (first) first.focus();

    function say(text) {
      var msg = form.querySelector("[data-msg]");
      msg.textContent = text;
      msg.hidden = !text;
    }
    form.querySelector('[data-act="cancel"]').onclick = function (e) {
      /* The same way out as Escape: typed words are asked about first. */
      e.currentTarget.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    };
    function done() {
      o.fields.forEach(function (f) { if (rev0.forget) rev0.forget(keyOf(o, f)); });
      mine.close();
    }

    /* What the form says now, as the record's own values. */
    function values() {
      return Promise.all(Object.keys(parts).map(function (n) { return parts[n].settle && parts[n].settle(); })).then(function () {
        var out = {};
        var missing = [];
        o.fields.forEach(function (f) {
          var el = form.elements[f.name];
          var part = parts[f.name];
          var v = part ? part.value() : C.blank(el.value);
          if (f.type === "pick") {
            if (v && v.unsure) throw Object.assign(new Error(T("Pick “{name}” from the list, or add them there.", { name: v.unsure })), { ask: part.ask });
            v = v && (v.add ? { add: v.add } : v.id);
          }
          if (f.required && v == null) missing.push(f.label);
          out[f.name] = v;
        });
        if (missing.length) throw new Error(T("Fill in {fields} first.", { fields: missing.join(T(" and ")) }));
        if (o.check) o.check(out);
        return out;
      });
    }

    function send(now) {
      var own = {};
      o.fields.forEach(function (f) { if (!f.apart) own[f.name] = now[f.name]; });
      function more(number) { return o.more ? o.more(now, number) : []; }
      if (!o.id) {
        own.created_at = C.now();
        return C.insert(o.what, own, more).then(function (id) {
          done();
          return o.saved(id);
        });
      }
      return C.update(o.what, o.id, base, own, function () { return more("?"); }).then(function (r) {
        if (r.gone) throw new Error(o.gone);
        if (r.clash) return ask(r, now);
        done();
        return o.saved(o.id);
      });
    }

    function failed(err) {
      save.disabled = false;
      view(form);
      var text = C.message(err);
      say(err && (err.el || err.ask || err.plain) || err instanceof Error && !err.code ? text : T("Could not save: {why}", { why: text }));
      if (err && err.ask) err.ask();
      else if (err && err.el) err.el.focus();
    }

    function view(which) {
      form.hidden = which !== form;
      step.hidden = which !== step;
    }

    /* The frame's client fires submit for the button and for Enter in a box. */
    form.onsubmit = function (e) {
      e.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      say("");
      values().then(send).then(function () { save.disabled = false; }).catch(failed);
    };

    /* ---------- the same thing changed twice ---------- */

    function who(c) {
      var when = c.at && C.changedWhen(c.at);
      if (!when) return T("It was changed since you opened this.");
      if (c.who === "agent") return T("An agent changed it {when}.", { when: when });
      if (c.who === "page") return T("It was changed in the CRM {when}.", { when: when });
      return T("Another app changed it {when}.", { when: when });
    }

    function ask(found, now) {
      var labels = {};
      o.fields.forEach(function (f) { labels[f.name] = f.label; });
      return Promise.all(found.clash.map(function (c) {
        return Promise.all([o.said(c.field, c.theirs), o.said(c.field, now[c.field])]);
      })).then(function (words) {
        var kept = {};
        function card(i, side, title) {
          var text = words[i][side === "theirs" ? 0 : 1];
          return '<button type="button" class="choice" aria-pressed="false" data-at="' + i + '" data-side="' + side + '"><small>' + title + "</small><span>" + C.esc(text || T("Empty")) + "</span></button>";
        }
        step.innerHTML = '<h2 class="head">' + T("Somebody changed this too") + '</h2><p class="sec">' + T("Nothing is saved yet. Pick what to keep.") + "</p>" +
          found.clash.map(function (c, i) {
            return '<section class="col g8"><div class="col"><h3 class="b">' + C.esc(labels[c.field]) + '</h3><span class="quiet">' + C.esc(who(c)) + "</span></div>" +
              '<div class="choices">' + card(i, "theirs", T("What it says now")) + card(i, "yours", T("What you wrote")) + "</div></section>";
          }).join("") +
          '<p class="bad-text" data-msg role="alert" hidden></p><div class="row">' + kit.button({ label: T("Back"), kind: "ghost", attrs: { "data-act": "back" } }) + '<span class="sp"></span>' +
          kit.button({ label: o.submit || T("Save"), kind: "pri", attrs: { "data-act": "keep", disabled: true } }) + "</div>";
        view(step);
        var go = step.querySelector('[data-act="keep"]');
        step.onclick = function (e) {
          var b = e.target.closest("button");
          if (!b) return;
          if (b.hasAttribute("data-side")) {
            var i = b.getAttribute("data-at");
            kept[i] = b.getAttribute("data-side");
            Array.prototype.forEach.call(step.querySelectorAll('[data-at="' + i + '"]'), function (x) { x.setAttribute("aria-pressed", x === b); });
            go.disabled = Object.keys(kept).length < found.clash.length;
          } else if (b === go) {
            go.disabled = true;
            found.clash.forEach(function (c, i) {
              base = Object.assign({}, base);
              base[c.field] = c.theirs;
              if (kept[i] === "theirs") now[c.field] = c.theirs;
            });
            send(now).catch(failed);
          } else {
            save.disabled = false;
            view(form);
          }
        };
        step.querySelector(".choice").focus();
      });
    }

    /* ---------- deleting ---------- */

    /* Says what goes with it, and asks. */
    var del = form.querySelector('[data-act="delete"]');
    if (del) del.onclick = function () {
      del.disabled = true;
      o.question().then(function (q) {
        del.disabled = false;
        step.innerHTML = '<h2 class="head">' + C.esc(q.title) + "</h2>" +
          (q.lines.length ? '<ul class="goes">' + q.lines.map(function (l) { return "<li>" + C.esc(l) + "</li>"; }).join("") + "</ul>" : "") +
          (q.text ? '<p class="sec">' + C.esc(q.text) + "</p>" : "") +
          '<p class="bad-text" data-msg role="alert" hidden></p><div class="row"><span class="sp"></span>' + kit.button({ label: T("Cancel"), kind: "ghost", attrs: { "data-act": "back" } }) +
          kit.button({ label: q.button, icon: "trash-2", kind: "bad", attrs: { "data-act": "yes" } }) + "</div>";
        view(step);
        step.onclick = null;
        step.querySelector('[data-act="back"]').onclick = function () { view(form); };
        var yes = step.querySelector('[data-act="yes"]');
        yes.onclick = function () {
          yes.disabled = true;
          o.remove().then(function () {
            done();
            return o.removed();
          }, function (err) {
            yes.disabled = false;
            var msg = step.querySelector("[data-msg]");
            msg.textContent = T("Could not delete: {why}", { why: C.message(err) });
            msg.hidden = false;
          });
        };
        step.querySelector('[data-act="back"]').focus();
      }, function (err) {
        del.disabled = false;
        say(T("Could not delete: {why}", { why: C.message(err) }));
      });
    };
  };

  /* A number of things in words, for the question before a deletion: "" for none. */
  C.goes = function (n, one, many) {
    n = Number(n) || 0;
    return n ? (n === 1 ? one : T.fill(many, { n: kit.number(n) })) : "";
  };
})();
