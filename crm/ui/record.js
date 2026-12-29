/* What every record's panel is made of: its head, its notes as a timeline, the box that adds
   one and its deals. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  /* The panel fills the app while this is on. */
  C.wide = false;

  var KINDS = {
    note: [T("Note"), "notebook-pen"], mail: [T("Mail"), "mail"], call: [T("Call"), "video"],
    chat: [T("Chat"), "message-square"], meeting: [T("Meeting"), "calendar-days"],
  };

  /* A panel: what it is, its edit button, then its body. */
  C.panel = function (opts) {
    return (
      '<div class="bar"><span class="quiet sp">' + C.esc(opts.kind) + "</span>" +
      kit.button({ icon: "pencil", kind: "ghost", title: T("Edit"), attrs: { "data-act": "edit" } }) +
      '<span class="desktop">' + kit.button({ icon: "maximize-2", kind: "ghost", title: C.wide ? T("Show beside the list") : T("Fill the app"), attrs: { "data-act": "wide" } }) + "</span>" +
      closeButton() + '</div><div class="body">' +
      '<div class="row g12">' + opts.avatar + '<div class="col"><h2 class="head">' + C.esc(opts.title) + "</h2>" +
      (opts.sub ? '<div class="sec">' + opts.sub + "</div>" : "") + "</div></div>" + opts.body + "</div>"
    );
  };

  function closeButton() {
    return kit.button({ icon: "x", kind: "ghost", title: T("Close"), attrs: { "data-act": "close" } });
  }

  C.missing = function (title) {
    return '<div class="bar"><span class="sp"></span>' + closeButton() + "</div>" +
      kit.empty({ icon: "search", title: title, text: T("It may have been deleted.") });
  };

  /* The head's buttons; edit() opens the record's form. */
  C.wirePanel = function (box, edit) {
    function act(name, fn) {
      var b = box.querySelector('[data-act="' + name + '"]');
      if (b) b.onclick = fn;
    }
    act("close", C.closeRecord);
    act("edit", edit);
    C.wireNotes(box);
    act("wide", function () {
      C.wide = !C.wide;
      C.render();
    });
  };

  /* One thing that happened: { icon, title, at, text, html }. */
  C.entry = function (e) {
    return '<li><span class="ic">' + kit.icon(e.icon) + '</span><div class="col"><div class="row wraps"><span class="m">' + C.esc(e.title) + "</span>" +
      '<span class="quiet" title="' + C.esc(C.when(e.at)) + '">' + C.esc(kit.day(new Date(C.parseTime(e.at)))) + "</span></div>" +
      (e.text ? '<p class="sec keep">' + C.esc(e.text) + "</p>" : "") + (e.html || "") + "</div></li>";
  };

  C.noteEntry = function (n) {
    var kind = KINDS[n.source] || KINDS.note;
    return { icon: kind[1], title: kind[0], at: n.created_at, text: n.text };
  };

  /* Entries as a timeline, newest first; those of one second keep their order. */
  C.timeline = function (entries) {
    var sorted = entries.slice().sort(function (a, b) { return (C.parseTime(b.at) || 0) - (C.parseTime(a.at) || 0); });
    return '<ul class="tl">' + sorted.map(C.entry).join("") + "</ul>";
  };

  /* How many notes the open record shows, the newest first; the next ones come on a press or as
     one scrolls to them. */
  var STEP = 200;
  var notes = { key: "", n: STEP };
  C.notesOf = function (key) {
    if (notes.key !== key) notes = { key: key, n: STEP };
    return notes.n;
  };
  C.moreNotes = function (shown, all) {
    return C.moreRows(shown, all, "notes", STEP, T("{shown} of {all} notes", { shown: kit.number(shown), all: kit.number(all) }));
  };
  C.wireNotes = function (box) {
    C.wireMore(box, function () {
      notes.n += STEP;
      C.render();
    });
  };

  /* A note from the page; a mail moves the last reply forward, as the add_note action does. */
  C.addNote = function (contactId, text, source, dealId) {
    var at = C.now();
    var writes = [["INSERT INTO note (contact_id, deal_id, text, source, created_at) VALUES (?, ?, ?, ?, ?)", [contactId, dealId == null ? null : dealId, text, source, at]]];
    if (source === "mail") {
      writes.push(["UPDATE contact SET last_reply_at = ? WHERE id = ? AND (last_reply_at IS NULL OR last_reply_at < ?)", [at, contactId, at]]);
      writes.push(["UPDATE deal SET last_reply_at = ?, updated_at = ? WHERE contact_id = ? " +
        "AND stage IN ('lead', 'qualified', 'proposal') AND (last_reply_at IS NULL OR last_reply_at < ?)", [at, at, contactId, at]]);
    }
    return C.write(writes);
  };

  /* The box that adds a note, with the deal to file it on where there is a choice. `keep` is
     the record its words belong to. */
  C.noteBox = function (deals, keep) {
    return (
      '<form class="compose" data-note><textarea name="text" rows="2" data-keep="' + keep + '" placeholder="' + T("Add a note: a call, a meeting, what they said") + '" aria-label="' + T("Note") + '"></textarea>' +
      '<footer class="wraps"><select class="pick" name="source" aria-label="' + T("Kind") + '" title="' + T("A mail counts as a reply from them") + '">' +
      Object.keys(KINDS).map(function (k) { return '<option value="' + k + '">' + KINDS[k][0] + "</option>"; }).join("") + "</select>" +
      (deals && deals.length
        ? '<select class="pick" name="deal" aria-label="' + T("Deal") + '"><option value="">' + T("No deal") + "</option>" + deals.map(function (d) {
            return '<option value="' + d.id + '">' + C.esc(d.title) + "</option>";
          }).join("") + "</select>"
        : "") +
      '<span class="sp"></span><button type="submit" class="btn">' + T("Add") + "</button></footer></form>"
    );
  };

  C.wireNote = function (box, contactId, dealId, keep) {
    var form = box.querySelector("[data-note]");
    if (!form) return;
    var area = form.elements.text;
    kit.grow(area, 240);
    form.onsubmit = function (e) {
      e.preventDefault();
      var button = form.querySelector('[type="submit"]');
      var text = area.value.trim();
      if (button.disabled) return;
      if (!text) return area.focus();
      button.disabled = true;
      var deal = form.elements.deal ? C.id(form.elements.deal.value) : dealId;
      C.addNote(contactId, text, form.elements.source.value, deal).then(function () {
        area.value = "";
        if (rev0.forget) rev0.forget(keep);
        return C.render();
      }, function (err) {
        button.disabled = false;
        C.fail(T("Could not add the note"), err);
      });
    };
  };

  /* A record's deals in one box, with a button that adds one (data-act `act`, add-deal by
     default). */
  C.dealRows = function (deals, none, act) {
    return (
      '<section class="col g8"><div class="row"><h3 class="lab sp">' + T("Deals") + "</h3>" +
      kit.button({ label: T("Add deal"), icon: "plus", kind: "ghost", size: "sm", attrs: { "data-act": act || "add-deal" } }) + "</div>" +
      (deals.length
        ? '<div class="rows">' + deals.map(function (d) {
            return '<div data-path="/deals/' + d.id + '" tabindex="0" role="link"><span class="m sp">' + C.esc(d.title) + "</span>" +
              C.stagePill(d.stage) + '<span class="b num">' + C.money(d.value) + "</span></div>";
          }).join("") + "</div>"
        : '<p class="quiet">' + C.esc(none) + "</p>") +
      "</section>"
    );
  };
})();
