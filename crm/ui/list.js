/* A long list: it says how many of how many it shows, and the next ones come as one scrolls,
   or on a press. */
(function () {
  "use strict";
  var C = window.CRM;
  var kit = window.kit;

  C.PAGE = 500;

  /* "1 contact", "4,812 contacts", or while more wait "500 of 5,000 contacts". */
  C.counted = function (one, many, n, shown) {
    var all = kit.number(n);
    var text = n === 1 ? one : T.fill(many, { n: all });
    if (shown != null && shown < n) text = T("{shown} of {all}", { shown: kit.number(shown), all: text });
    return '<span class="quiet num">' + C.esc(text) + "</span>";
  };

  /* Under rows that are not all there: what is shown, and the press for the next ones, which
     comes by itself once it is on the screen. "" when nothing is left. */
  C.moreRows = function (shown, all, key, step, words) {
    if (shown >= all) return "";
    return '<div class="row more"><span class="quiet num">' + C.esc(words || T("{shown} of {all}", { shown: kit.number(shown), all: kit.number(all) })) + "</span>" +
      kit.button({ label: T("Show {n} more", { n: kit.number(Math.min(step || C.PAGE, all - shown)) }), kind: "ghost", size: "sm", attrs: { "data-more": key || "rows" } }) + "</div>";
  };

  /* `next(key, button)` loads the next ones; a button is pressed once. */
  C.wireMore = function (root, next) {
    var seen = "IntersectionObserver" in window && new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) press(e.target); });
    }, { rootMargin: "300px" });
    function press(b) {
      if (b.disabled) return;
      b.disabled = true;
      if (seen) seen.unobserve(b);
      next(b.getAttribute("data-more"), b);
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-more]"), function (b) {
      b.onclick = function () { press(b); };
      if (seen) seen.observe(b);
    });
  };

  /* A table read a page at a time. o: { name, all, read(limit, offset) -> rows, head, row(r),
     key (what the rows depend on: another one starts again at the first page), draw(html),
     old() }. What was shown stays shown when it is read again. */
  var shown = {};
  C.table = function (o) {
    var was = shown[o.name];
    var many = was && was.key === o.key ? Math.max(C.PAGE, was.n) : C.PAGE;
    function chunks(from, to) {
      var asks = [];
      for (var at = from; at < to; at += C.PAGE) asks.push(o.read(Math.min(C.PAGE, to - at), at));
      return Promise.all(asks).then(function (r) { return Array.prototype.concat.apply([], r); });
    }
    return chunks(0, Math.min(many, o.all)).then(function (rows) {
      if (o.old()) return;
      var at = shown[o.name] = { key: o.key, n: rows.length };
      var root = o.draw('<table class="k-table"><thead><tr>' + o.head + "</tr></thead><tbody>" + rows.map(o.row).join("") + "</tbody></table>" + C.moreRows(at.n, o.all));
      if (o.count) o.count(at.n);
      function wire() {
        C.wireMore(root, function (_, button) {
          chunks(at.n, Math.min(at.n + C.PAGE, o.all)).then(function (next) {
            if (o.old() || shown[o.name] !== at) return;
            at.n += next.length;
            root.querySelector("tbody").insertAdjacentHTML("beforeend", next.map(o.row).join(""));
            button.parentNode.outerHTML = next.length ? C.moreRows(at.n, o.all) : "";
            if (o.count) o.count(at.n);
            wire();
          }, function (err) {
            button.disabled = false;
            C.fail(T("Could not show more"), err);
          });
        });
      }
      wire();
    });
  };

  /* The search box of a section's bar: { get(), set(text), run() }. */
  C.searchBox = function (label, value) {
    return '<label class="field">' + kit.icon("search") + '<input type="search" placeholder="' + C.esc(label) + '" aria-label="' + C.esc(label) + '" value="' + C.esc(value) + '"></label>';
  };
  C.wireSearch = function (box, take) {
    var input = box.querySelector(".field input");
    var timer = null;
    input.oninput = function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        take(input.value);
        C.render();
      }, 150);
    };
  };
  /* Nothing fits a search: clear(). */
  C.noMatch = function (view, title, clear) {
    view.innerHTML = kit.empty({ icon: "search", title: title, text: T("Try fewer letters."), action: kit.button({ label: T("Clear the search"), attrs: { "data-act": "clear" } }) });
    view.querySelector("button").onclick = function () {
      clear();
      C.redrawTools();
      C.render();
    };
  };
})();
