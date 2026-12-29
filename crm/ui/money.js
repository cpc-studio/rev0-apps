/* Money: how an amount somebody typed is read, how one is written, and the one currency they
   picked. A text that can be read two ways ("12.000") is asked once, in words, and the answer
   is kept for whoever uses this browser. Amounts are never converted. */
(function () {
  "use strict";
  var C = (window.CRM = window.CRM || {});
  var kit = window.kit;
  var french = T.lang === "fr";

  /* ---------- reading ---------- */

  /* What stands between the thousands besides a point and a comma: the spaces of a printed
     number and the apostrophe of Switzerland. */
  var SPACES = /[\s\u00a0\u2009\u202f]/g;
  var SIGNS = /[€$£¥₹₽₺₩₪]|\b(eur|euros?|usd|dollars?|gbp|chf|cad|aud|jpy)\b/gi;

  function groups(text, sign) {
    var parts = text.split(sign);
    var threes = parts.slice(1).every(function (p) { return p.length === 3; }) && parts[0].length <= 3;
    /* India writes 1,00,000: twos, then a three. */
    var twos = parts.length > 2 && parts[parts.length - 1].length === 3 && parts[0].length <= 2 &&
      parts.slice(1, -1).every(function (p) { return p.length === 2; });
    return parts[0] !== "" && (threes || twos);
  }

  /* The sign that stands between the thousands for this person: "thousand" or "decimal" as
     they answered, else what their language says when it is sure. */
  function known(sign) {
    var said = localStorage.getItem("crm.amount" + sign);
    if (said) return said;
    var own = (12345).toLocaleString(T.locale).replace(/\d/g, "");
    return own === sign ? "thousand" : null;
  }
  C.readsAs = function (sign, how) { localStorage.setItem("crm.amount" + sign, how); };

  /* A typed amount: { value }, { value, sign, other } when it could be `other` too, the same
     with `ask` when nobody said which yet, or { error }. Nothing typed is 0. */
  C.readAmount = function (typed) {
    var text = String(typed == null ? "" : typed).replace(SIGNS, "").trim();
    if (!text) return { value: 0 };
    if (/^[-\u2212\u2013]|^\(.*\)$|[-\u2212]$/.test(text)) return { error: T("An amount cannot be under zero.") };
    var bad = { error: T("Write the amount in figures, such as {example}.", { example: (1200.5).toLocaleString(T.locale, { minimumFractionDigits: 2 }) }) };
    text = text.replace(/^\+/, "").replace(/['\u2019](?=\d{3})/g, " ");
    var spaced = /\d[\s\u00a0\u2009\u202f]+\d/.test(text);
    var whole = text.replace(SPACES, " ").replace(/ +/g, " ").split(/[.,]/)[0];
    if (spaced && (!/^\d{1,3}( \d{3})+$/.test(whole) || / /.test(text.replace(SPACES, " ").slice(whole.length).trim()))) return bad;
    text = text.replace(SPACES, "");
    if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return bad;
    var points = text.split(".").length - 1;
    var commas = text.split(",").length - 1;
    var sign = points ? "." : ",";
    var value;
    if (points && commas) {
      /* The last one stands before the cents. */
      var last = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
      var other = last === "." ? "," : ".";
      var cents = text.split(last);
      if (cents.length !== 2 || !groups(cents[0], other)) return bad;
      value = Number(cents[0].split(other).join("") + "." + (cents[1] || "0"));
    } else if (points + commas > 1) {
      if (spaced || !groups(text, sign)) return bad;
      value = Number(text.split(sign).join(""));
    } else if (points + commas === 1) {
      var sides = text.split(sign);
      var decimal = Number((sides[0] || "0") + "." + (sides[1] || "0"));
      if (sides[1].length === 3 && /^[1-9]\d{0,2}$/.test(sides[0]) && !spaced) {
        var thousand = Number(sides[0] + sides[1]);
        var how = known(sign);
        return { value: how === "decimal" ? decimal : thousand, other: how === "decimal" ? thousand : decimal,
          sign: sign, thousand: thousand, decimal: decimal, ask: !how };
      }
      value = decimal;
    } else {
      value = Number(text);
    }
    return isFinite(value) && value < 1e15 ? { value: value } : bad;
  };

  /* A number in its field, as this person's language writes it, with nothing between the
     thousands: what stands there is never read two ways. */
  C.typeAmount = function (value) {
    if (value == null || value === "") return "";
    return Number(value).toLocaleString(T.locale, { useGrouping: false, maximumFractionDigits: 2 });
  };

  /* ---------- in words ---------- */

  var EN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
    "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
  var EN_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
  var FR = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize",
    "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
  var FR_TENS = ["", "", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];

  function english(n) {
    if (n < 20) return EN[n];
    if (n < 100) return EN_TENS[Math.floor(n / 10)] + (n % 10 ? "-" + EN[n % 10] : "");
    if (n < 1000) return EN[Math.floor(n / 100)] + " hundred" + (n % 100 ? " " + english(n % 100) : "");
    return english(Math.floor(n / 1000)) + " thousand" + (n % 1000 ? " " + english(n % 1000) : "");
  }
  /* `before`: a word follows (mille), so vingt and cent take no s. */
  function frenchOf(n, before) {
    if (n < 20) return FR[n];
    if (n < 100) {
      var ten = Math.floor(n / 10);
      var rest = ten === 7 || ten === 9 ? n - (ten - 1) * 10 : n % 10;
      if (!rest) return FR_TENS[ten] + (ten === 8 && !before ? "s" : "");
      return FR_TENS[ten] + ((rest === 1 || rest === 11) && ten < 8 ? " et " : "-") + FR[rest];
    }
    if (n < 1000) {
      var hundreds = Math.floor(n / 100);
      return (hundreds > 1 ? FR[hundreds] + " " : "") + "cent" + (n % 100 ? " " + frenchOf(n % 100, before) : hundreds > 1 && !before ? "s" : "");
    }
    var thousands = Math.floor(n / 1000);
    return (thousands > 1 ? frenchOf(thousands, true) + " " : "") + "mille" + (n % 1000 ? " " + frenchOf(n % 1000) : "");
  }

  /* A number under a million in words, its three decimals at most one by one: "Twelve
     thousand", "Douze virgule cinq". */
  C.inWords = function (n) {
    var say = french ? frenchOf : english;
    var parts = String(n).split(".");
    var words = say(Number(parts[0])) + (parts[1] ? (french ? " virgule " : " point ") + parts[1].split("").map(function (d) { return say(Number(d)); }).join(" ") : "");
    return words.charAt(0).toUpperCase() + words.slice(1);
  };

  /* ---------- the currency ---------- */

  var USUAL = ["EUR", "USD", "GBP", "CHF", "CAD", "AUD", "JPY", "SEK", "NOK", "DKK", "PLN", "MAD", "TND", "XOF", "XAF", "INR", "BRL", "MXN"];
  var BY_COUNTRY = { US: "USD", GB: "GBP", CH: "CHF", CA: "CAD", AU: "AUD", NZ: "NZD", JP: "JPY", SE: "SEK", NO: "NOK", DK: "DKK", PL: "PLN", CZ: "CZK",
    HU: "HUF", RO: "RON", BG: "EUR", TR: "TRY", MA: "MAD", TN: "TND", DZ: "DZD", SN: "XOF", CI: "XOF", CM: "XAF", IN: "INR", BR: "BRL", MX: "MXN", AR: "ARS",
    CL: "CLP", CO: "COP", ZA: "ZAR", AE: "AED", SA: "SAR", IL: "ILS", SG: "SGD", HK: "HKD", CN: "CNY", KR: "KRW", TW: "TWD", LB: "LBP" };
  var EURO = " AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK ";
  /* The country of the usual time zones, where a browser in another language still says it. */
  var BY_ZONE = { "Europe/London": "GBP", "Europe/Zurich": "CHF", "Europe/Stockholm": "SEK", "Europe/Oslo": "NOK", "Europe/Copenhagen": "DKK",
    "Europe/Warsaw": "PLN", "Europe/Prague": "CZK", "Europe/Budapest": "HUF", "Europe/Bucharest": "RON", "Europe/Istanbul": "TRY",
    "America/Toronto": "CAD", "America/Vancouver": "CAD", "Africa/Casablanca": "MAD", "Africa/Tunis": "TND", "Africa/Algiers": "DZD",
    "Africa/Dakar": "XOF", "Africa/Abidjan": "XOF", "Asia/Tokyo": "JPY", "Asia/Kolkata": "INR", "Asia/Calcutta": "INR", "Australia/Sydney": "AUD",
    "Asia/Beirut": "LBP", "Asia/Dubai": "AED", "Asia/Singapore": "SGD" };
  var IN_EURO = /^Europe\/(Paris|Berlin|Madrid|Rome|Brussels|Amsterdam|Vienna|Lisbon|Dublin|Helsinki|Athens|Luxembourg|Tallinn|Riga|Vilnius|Ljubljana|Bratislava|Zagreb|Malta|Sofia|Busingen)$/;

  var currency = "";
  C.currency = function () { return currency; };
  C.useCurrency = function (code) { currency = code || ""; };

  /* The currency of the country the board is read in, to propose. */
  C.likelyCurrency = function () {
    var zone = "";
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* no zone: the language says it */ }
    if (IN_EURO.test(zone)) return "EUR";
    if (BY_ZONE[zone]) return BY_ZONE[zone];
    var country = (/[-_]([A-Z]{2})\b/.exec(navigator.language || "") || [])[1];
    if (country) return BY_COUNTRY[country] || (EURO.indexOf(" " + country + " ") >= 0 ? "EUR" : "USD");
    return french ? "EUR" : "USD";
  };

  /* "euros": how several of them are called in the board's language. */
  C.currencyName = function (code) {
    var parts = new Intl.NumberFormat(T.lang, { style: "currency", currency: code, currencyDisplay: "name", maximumFractionDigits: 0 }).formatToParts(2);
    return parts.filter(function (p) { return p.type === "currency"; }).map(function (p) { return p.value; }).join("") || code;
  };

  C.money = function (value) {
    var n = Number(value) || 0;
    if (!currency) return n === Math.round(n) ? kit.number(n) : n.toLocaleString(T.locale, { minimumFractionDigits: 2 });
    var plain = { style: "currency", currency: currency, currencyDisplay: "narrowSymbol" };
    if (n === Math.round(n)) plain.minimumFractionDigits = plain.maximumFractionDigits = 0;
    return n.toLocaleString(T.locale, plain);
  };

  /* Every currency with its name, the usual ones first. */
  function all() {
    var codes = Intl.supportedValuesOf ? Intl.supportedValuesOf("currency") : USUAL;
    var names = new Intl.DisplayNames([T.lang], { type: "currency" });
    var rows = codes.map(function (code) { return { code: code, name: names.of(code) || code }; });
    rows.sort(function (a, b) {
      var x = USUAL.indexOf(a.code), y = USUAL.indexOf(b.code);
      if (x >= 0 || y >= 0) return (x < 0 ? 99 : x) - (y < 0 ? 99 : y);
      return a.name.localeCompare(b.name, T.lang);
    });
    return rows;
  }

  function keep(code) {
    return C.write(code
      ? [["INSERT OR REPLACE INTO crm_setting (key, value) VALUES ('currency', ?)", [code]]]
      : [["DELETE FROM crm_setting WHERE key = 'currency'"]]).then(function () {
      C.useCurrency(code);
      return C.render();
    }).catch(function (err) { C.fail(T("Could not keep the currency"), err); });
  }

  /* "Another currency": the names, found as one types. */
  C.pickCurrency = function () {
    var rows = all();
    var d = kit.dialog('<div class="col g12"><h2 class="head">' + T("Which currency?") + "</h2>" +
      '<input class="in" type="search" name="currency" placeholder="' + T("Euro, dollar, franc") + '" aria-label="' + T("Find a currency") + '">' +
      '<div class="found" role="listbox" aria-label="' + T("Currencies") + '"></div>' +
      '<div class="row"><span class="quiet sp">' + T("Amounts stay as they are, nothing is converted.") + "</span>" +
      kit.button({ label: T("No currency"), kind: "ghost", attrs: { "data-code": "" } }) + "</div></div>");
    var input = d.root.querySelector("input");
    var box = d.root.querySelector(".found");
    function draw() {
      var words = C.fold(input.value).split(/\s+/).filter(Boolean);
      var found = rows.filter(function (r) {
        var text = C.fold(r.name + " " + r.code + " " + C.currencyName(r.code));
        return words.every(function (w) { return text.indexOf(w) >= 0; });
      });
      box.innerHTML = found.map(function (r) {
        return '<button type="button" role="option" aria-selected="' + (r.code === currency) + '" data-code="' + r.code + '"><span class="sp">' + C.esc(r.name.charAt(0).toUpperCase() + r.name.slice(1)) + '</span><span class="quiet">' + r.code + "</span></button>";
      }).join("") || '<p class="quiet">' + T("No currency of that name.") + "</p>";
    }
    input.oninput = draw;
    input.onkeydown = function (e) {
      var one = box.querySelector("[data-code]");
      if (e.key === "Enter" && one) one.click();
    };
    d.root.addEventListener("click", function (e) {
      var b = e.target.closest("[data-code]");
      if (!b) return;
      d.close();
      keep(b.getAttribute("data-code"));
    });
    draw();
  };

  /* Over the deals until a currency is picked; nothing changes by itself. */
  C.moneyLine = function () {
    if (currency || localStorage.getItem("crm.currency") === "later") return "";
    var code = C.likelyCurrency();
    var name = C.currencyName(code);
    return '<div class="ask-money row wraps"><span class="sp">' + C.esc(T("Show amounts in {currency}?", { currency: name })) + "</span>" +
      kit.button({ label: T("Use {currency}", { currency: name }), size: "sm", attrs: { "data-money": code } }) +
      kit.button({ label: T("Another currency"), kind: "ghost", size: "sm", attrs: { "data-money": "other" } }) +
      kit.button({ icon: "x", kind: "ghost", size: "sm", title: T("Not now"), attrs: { "data-money": "later" } }) + "</div>";
  };
  /* Beside the total, where one looks for it. */
  C.moneyNote = function () {
    var said = currency ? T("Amounts in {currency}", { currency: C.currencyName(currency) }) : T("Amounts without a currency");
    if (!currency && localStorage.getItem("crm.currency") !== "later") return "";
    return '<span class="quiet">' + C.esc(said) + ' <button type="button" class="link" data-money="other">' + T("Change") + "</button></span>";
  };
  C.wireMoney = function (root) {
    Array.prototype.forEach.call(root.querySelectorAll("[data-money]"), function (b) {
      b.onclick = function () {
        var code = b.getAttribute("data-money");
        if (code === "other") return C.pickCurrency();
        if (code !== "later") return keep(code);
        localStorage.setItem("crm.currency", "later");
        C.render();
      };
    });
  };
})();
