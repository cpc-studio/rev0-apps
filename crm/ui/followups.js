/* Follow ups: the drafts the morning job asks a chat to write, and their state. The queue
   job readies each draft for the mail connection; then it is ready to send, and its own Send
   and Discard buttons decide it here (outbox.send, outbox.discard). A draft decided anywhere
   else takes the state the board kept for it (outbox.list): sent, discarded, failed with what
   went wrong, or one that may have left, which only the person can tell. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  /* Every word about a draft's state lives here, one line per state, in the order the list
     shows them: its label, its words in the counts ({n} of them), its tone and icon, whether it
     can still be discarded, sent or sent again, a note when it is stuck there for more than two
     minutes, and the words for when it was decided. */
  var STATES = {
    unsure: { label: T("May have left"), one: T("1 may have left"), count: T("{n} may have left"), tone: "warn", icon: "triangle-alert", decided: T("Tried {when}") },
    waiting: { label: T("Ready to send"), one: T("1 ready to send"), count: T("{n} ready to send"), tone: "warn", open: true, send: true },
    failed: { label: T("Failed to send"), count: T("{n} failed"), tone: "bad", icon: "triangle-alert", open: true, again: true, decided: T("Failed {when}") },
    draft: { label: T("Being prepared"), count: T("{n} being prepared"), tone: "accent", open: true, stuck: T("Not ready yet: the mail connection may not be set up for this app.") },
    sent: { label: T("Sent"), one: T("1 sent"), count: T("{n} sent"), tone: "ok", icon: "check", decided: T("Sent {when}") },
    discarded: { label: T("Discarded"), one: T("1 discarded"), count: T("{n} discarded"), decided: T("Discarded {when}") },
    /* Discarded from the app's menu, on an older board. */
    declined: { label: T("Discarded"), one: T("1 discarded"), count: T("{n} discarded"), decided: T("Discarded {when}") },
  };
  var ORDER = Object.keys(STATES);
  /* A draft's state as SQL and as read: one that may have left is kept as waiting, in doubt. */
  var STATE = "CASE WHEN f.status = 'waiting' AND f.doubt THEN 'unsure' ELSE f.status END";
  function stateOf(f) { return f.status === "waiting" && Number(f.doubt) ? "unsure" : f.status; }

  /* How many are shown, the next ones on a press or as one scrolls. */
  var STEP = 100;
  var shown = STEP;
  /* The mails leaving at this moment, by their number at the board. */
  var leaving = {};

  C.draftPill = function (f) {
    var s = STATES[stateOf(f)] || { label: f.status };
    return kit.pill(s.label, { tone: s.tone, icon: s.icon });
  };

  /* A draft ready to send, or one that failed, takes the state the board kept for it once it was
     sent or discarded, here or from the app's menu: outbox.list gives the app's items newest first,
     each with its state, when it was decided and, for a failure, what went wrong. Resolves to
     how many drafts took a new state. */
  C.syncOutbox = function () {
    return C.query("SELECT id, outbox_id, status, doubt, decided_at FROM draft WHERE status IN ('waiting', 'failed') AND outbox_id IS NOT NULL").then(function (drafts) {
      if (!drafts.length) return 0;
      return rev0.call("outbox.list", { limit: 200 }).then(function (items) {
        var byId = {};
        var was = Object.keys(leaving).join();
        leaving = {};
        (Array.isArray(items) ? items : []).forEach(function (it) {
          if (it && it.id != null) byId[String(it.id)] = it;
          if (it && it.leaving) leaving[String(it.id)] = true;
        });
        var writes = [];
        drafts.forEach(function (d) {
          var it = byId[String(d.outbox_id)];
          var state = it && it.state === "declined" ? "discarded" : it && it.state;
          if (!state || !STATES[state] || it.leaving) return;
          var doubt = state === "unsure" ? 1 : 0;
          var status = doubt ? "waiting" : state;
          if (status === d.status && doubt === Number(d.doubt) && (status === "waiting" || (it.decided_at || null) === d.decided_at)) return;
          writes.push(["UPDATE draft SET status = ?, doubt = ?, decided_at = ?, error = ?, asked_at = ? WHERE id = ? AND status = ?",
            [status, doubt, it.decided_at || null, it.error || null, new Date().toISOString(), d.id, d.status]]);
        });
        var moved = writes.length + (Object.keys(leaving).join() === was ? 0 : 1);
        return writes.length ? C.write(writes).then(function () { return moved; }) : moved;
      });
    });
  };

  function card(f) {
    var state = stateOf(f);
    var s = STATES[state] || {};
    var gone = leaving[String(f.outbox_id)];
    var stuck = s.stuck && Date.now() - C.parseTime(f.created_at) > 120000 ? s.stuck : "";
    var name = f.contact_name || f.to_email;
    function button(label, act, opts) {
      var attrs = {};
      attrs["data-" + act] = f.id;
      return kit.button(Object.assign({ label: label, attrs: attrs }, opts));
    }
    return (
      '<li class="sheet"><div class="row top wraps">' + kit.avatar(name, { size: "l" }) + '<div class="col sp"><span class="b">' + C.esc(f.subject) + "</span>" +
      '<span class="quiet" title="' + C.esc(f.to_email) + '">' + C.esc(T("To {who}", { who: name })) +
      (f.deal_id ? ', <a href="#" data-path="/deals/' + f.deal_id + '">' + C.esc(f.deal_title || T("deal {id}", { id: f.deal_id })) + "</a>" : "") + "</span></div>" +
      (gone ? kit.pill(T("Leaving now"), { tone: "accent" }) : C.draftPill(f)) + "</div>" +
      '<p class="sec keep">' + C.esc(f.body) + "</p>" +
      (stuck ? '<p class="warn-text">' + C.esc(stuck) + "</p>" : "") +
      (state === "unsure" && !gone ? '<p class="warn-text">' + C.esc(T("The mail service gave no clear answer. Look in your sent mail: did it leave?")) + "</p>" : "") +
      (state === "failed" && f.error ? '<p class="bad-text">' + C.esc(C.message(f.error)) + "</p>" : "") +
      '<div class="row wraps"><span class="quiet sp">' +
      C.esc(s.decided && f.decided_at ? T.fill(s.decided, { when: C.when(f.decided_at) }) : T("Drafted {when}", { when: C.when(f.created_at) })) + "</span>" +
      (gone ? "" : (s.open ? button(T("Discard"), "discard", { kind: "ghost" }) : "") +
        (s.send && f.outbox_id ? button(T("Send"), "send", { icon: "send" }) : "") +
        (s.again ? button(T("Try again"), "again") : "") +
        (state === "unsure" ? button(T("Discard"), "discard", { kind: "ghost" }) + button(T("It did not, send it again"), "anew") + button(T("It left"), "left", { icon: "check" }) : "")) +
      "</div></li>"
    );
  }

  /* How many follow ups are in each state, what needs the person first. */
  function counts(n) {
    return kit.line(ORDER.filter(function (s) { return n[s]; }).map(function (s) { return Number(n[s]) === 1 && STATES[s].one || T.fill(STATES[s].count, { n: kit.number(n[s]) }); }));
  }

  /* The board forgets the mail too, so it can never go; one it decided already stays so. */
  function forget(id) {
    if (!id) return Promise.resolve();
    return rev0.call("outbox.discard", { id: Number(id) }).then(null, function () {});
  }

  /* What became of it after a press. A card that failed or is in doubt says so itself, with why
     and what to press: the band is for a press that changed nothing. */
  function after(row, what, err) {
    return C.syncOutbox().then(function () {
      return C.query("SELECT status, doubt FROM draft WHERE id = ?", [row.id]);
    }).then(function (r) {
      if (r[0] && r[0].status === "sent") kit.toast(T("Follow up sent"), { state: "done", ms: 4000 });
      else if (r[0] && r[0].status !== "failed" && !Number(r[0].doubt) && err) C.fail(what, err);
    });
  }

  function send(row) {
    return rev0.call("outbox.send", { id: Number(row.outbox_id) }).then(function () {}, function (err) { return err; })
      .then(function (err) { return after(row, T("The follow up was not sent"), err); });
  }

  function word() {
    var bytes = crypto.getRandomValues(new Uint8Array(12));
    return "crm:" + Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }

  /* A new mail with a word of its own, sent on this press. Its word is written before it
     leaves: a page closed on the way, or the job that readies drafts, finds the same mail. */
  function anew(row) {
    var once = word();
    return C.write([["UPDATE draft SET once = ?, status = 'draft', doubt = 0, outbox_id = NULL, decided_at = NULL, error = NULL WHERE id = ? AND status = ? AND once IS ?", [once, row.id, row.status, row.once]]]).then(function (r) {
      if (!r[0].changes) return;
      forget(row.outbox_id);
      return rev0.call("tools.call", { role: "mail", tool: "send_message", once: once, arguments: { to: [String(row.to_email)], subject: String(row.subject), body: String(row.body) } }).then(function (answer) {
        var kept = answer && answer.outbox != null ? answer : answer && answer.result && answer.result.outbox != null ? answer.result : null;
        var now = new Date().toISOString();
        return C.write([["UPDATE draft SET status = ?, outbox_id = coalesce(?, outbox_id), doubt = ?, asked_at = ?, decided_at = ? WHERE once = ? AND status IN ('draft', 'waiting')",
          [kept ? "waiting" : "sent", kept ? String(kept.outbox) : null, kept && kept.state === "unsure" ? 1 : 0, now, now, once]]]);
      }).then(function () { return after(row, "", null); }, function (err) { return after(row, T("The follow up was not sent"), err); });
    });
  }

  function decide(row, status) {
    return C.write([["UPDATE draft SET status = ?, doubt = 0, decided_at = ? WHERE id = ?", [status, status === "sent" ? row.decided_at || new Date().toISOString() : new Date().toISOString(), row.id]]]);
  }

  var PRESSES = {
    send: [send, T("The follow up was not sent")],
    again: [function (row) { return row.outbox_id ? send(row) : anew(row); }, T("Could not try the follow up again")],
    anew: [anew, T("Could not try the follow up again")],
    left: [function (row) { return decide(row, "sent").then(function () { return forget(row.outbox_id); }); }, T("Could not write that it left")],
    discard: [function (row) { return forget(row.outbox_id).then(function () { return decide(row, "discarded"); }); }, T("Could not discard the follow up")],
  };

  /* Send, Discard, Try again and the answers about one that may have left, on each card. */
  function wire(view, rows) {
    Object.keys(PRESSES).forEach(function (act) {
      Array.prototype.forEach.call(view.querySelectorAll("[data-" + act + "]"), function (b) {
        b.onclick = function () {
          var id = Number(b.getAttribute("data-" + act));
          var row = rows.filter(function (r) { return r.id === id; })[0];
          if (!row) return;
          Array.prototype.forEach.call(b.parentNode.querySelectorAll("button"), function (x) { x.disabled = true; });
          PRESSES[act][0](row).catch(function (err) { C.fail(PRESSES[act][1], err); }).then(C.render);
        };
      });
    });
  }

  function list(view, old) {
    var order = ORDER.map(function (s, i) { return "WHEN '" + s + "' THEN " + i; }).join(" ");
    return Promise.all([
      C.query("SELECT " + STATE + " AS state, COUNT(*) AS n FROM draft f GROUP BY 1"),
      C.query("SELECT f.*, c.name AS contact_name, d.title AS deal_title FROM draft f " +
        "LEFT JOIN contact c ON c.id = f.contact_id LEFT JOIN deal d ON d.id = f.deal_id " +
        "ORDER BY CASE " + STATE + " " + order + " ELSE " + ORDER.length + " END, f.id DESC LIMIT ?", [shown]),
    ]).then(function (r) {
      if (old()) return;
      var n = {};
      var all = 0;
      r[0].forEach(function (s) {
        n[s.state] = Number(s.n);
        all += Number(s.n);
      });
      var rows = r[1];
      C.sum(all ? counts(n) : "");
      if (!all) {
        view.innerHTML = kit.empty({ icon: "send", title: T("No follow ups yet"),
          text: C.pref("draft_follow_ups")
            ? T("When a deal has had no reply for {days} days, a follow up is drafted here the next morning.", { days: C.pref("stale_days") })
            : T("Turn on follow ups in Settings, and a deal with no reply for {days} days gets one drafted here the next morning.", { days: C.pref("stale_days") }),
          action: kit.button({ label: T("Go to deals"), attrs: { "data-path": "/deals" } }) });
        return;
      }
      view.innerHTML = '<div class="wrap follow"><ul class="col g12">' + rows.map(card).join("") + "</ul>" + C.moreRows(rows.length, all, "follow", STEP) + '<p class="quiet">' + (C.pref("draft_follow_ups")
        ? T("Drafted at 08:30 after {days} days, {limit} a day at most. Change it in Settings.", { days: C.pref("stale_days"), limit: C.pref("follow_ups_per_day") })
        : T("Follow ups are drafted only when you ask on a deal. Turn on the daily ones in Settings.")) + "</p></div>";
      wire(view, rows);
      C.wireMore(view, function () {
        shown += STEP;
        C.render();
      });
    });
  }

  C.views["follow-ups"] = { list: list };
})();
