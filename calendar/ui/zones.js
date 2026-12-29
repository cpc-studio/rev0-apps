/* Calendar app: other time zones beside the hours. Each zone picked adds a column of its hours
   left of yours, a mouse over the days reads that moment in every zone, and the month column
   lists them with their time now and the hours all of them work. The zone math is the board's
   Timezone Converter app's. Uses window.Cal and window.kit; the zones are kept in the app's
   storage. */
;(function () {
  "use strict"
  var Cal = window.Cal
  var kit = window.kit
  var esc = kit.esc
  var KEY = "calendar.zones"
  var MOST = 4
  var LOCAL = (function () {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" } catch (e) { return "UTC" }
  })()

  // Cities, countries, airport codes and abbreviations a search finds a zone by.
  var ALIASES = {
    "UTC": "utc gmt zulu universal",
    "Europe/London": "uk britain england bst gmt london lhr",
    "Europe/Paris": "france cet cest paris cdg lyon",
    "Europe/Berlin": "germany cet cest berlin munich frankfurt",
    "Europe/Madrid": "spain madrid barcelona",
    "Europe/Rome": "italy rome milan",
    "Europe/Amsterdam": "netherlands amsterdam",
    "Europe/Zurich": "switzerland zurich geneva",
    "Europe/Lisbon": "portugal lisbon",
    "Europe/Istanbul": "turkey istanbul",
    "America/New_York": "usa us nyc new york est edt eastern boston miami washington",
    "America/Chicago": "usa us cst cdt central chicago dallas austin houston",
    "America/Denver": "usa us mst mdt mountain denver",
    "America/Los_Angeles": "usa us pst pdt pacific sf san francisco la seattle",
    "America/Toronto": "canada toronto montreal",
    "America/Sao_Paulo": "brazil sao paulo rio",
    "America/Mexico_City": "mexico cdmx",
    "Asia/Dubai": "uae dubai abu dhabi",
    "Asia/Beirut": "lebanon beirut",
    "Asia/Kolkata": "india ist mumbai delhi bangalore bengaluru",
    "Asia/Singapore": "singapore sgt",
    "Asia/Hong_Kong": "hong kong hkt",
    "Asia/Shanghai": "china beijing shanghai shenzhen",
    "Asia/Tokyo": "japan jst tokyo osaka",
    "Asia/Seoul": "korea kst seoul",
    "Australia/Sydney": "australia aest sydney melbourne",
    "Pacific/Auckland": "new zealand nz auckland wellington",
  }

  var ALL = (function () {
    var list = []
    try { if (typeof Intl.supportedValuesOf === "function") list = Intl.supportedValuesOf("timeZone") } catch (e) { list = [] }
    if (!list.length) list = Object.keys(ALIASES)
    if (list.indexOf("UTC") === -1) list.unshift("UTC")
    return list
  })()

  /* ---------- the zone math (from the Timezone Converter) ---------- */

  var formats = {}
  function partsFormat(tz) {
    if (!formats[tz]) {
      formats[tz] = new Intl.DateTimeFormat("en-US", {
        timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
      })
    }
    return formats[tz]
  }

  /** The wall clock of `date` in `tz`: year, month, day, hour, minute, second. */
  function wall(date, tz) {
    var map = {}
    partsFormat(tz).formatToParts(date).forEach(function (p) { if (p.type !== "literal") map[p.type] = Number(p.value) })
    return { year: map.year, month: map.month, day: map.day, hour: map.hour === 24 ? 0 : map.hour, minute: map.minute, second: map.second }
  }

  /** How far `tz` is ahead of UTC at `date`, in minutes. */
  function offset(date, tz) {
    var p = wall(date, tz)
    var asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
    return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60000)
  }

  /** The instant a wall clock time of `tz` names. */
  function fromWall(year, month, day, hour, minute, tz) {
    var guess = Date.UTC(year, month - 1, day, hour, minute)
    var first = offset(new Date(guess), tz)
    return new Date(guess - offset(new Date(guess - first * 60000), tz) * 60000)
  }

  function valid(tz) {
    try { Intl.DateTimeFormat(undefined, { timeZone: tz }); return true } catch (e) { return false }
  }

  function city(tz) {
    var parts = String(tz).split("/")
    return parts[parts.length - 1].replace(/_/g, " ")
  }

  /** "+5h", "-3h 30m", or Same, from yours. */
  function diff(minutes) {
    if (!minutes) return T("Same as yours")
    var abs = Math.abs(minutes)
    var h = Math.floor(abs / 60)
    var m = abs % 60
    return (minutes > 0 ? "+" : "-") + (h ? h + "h" : "") + (m ? (h ? " " : "") + m + "m" : "")
  }

  function clock(date, tz) {
    try {
      return new Intl.DateTimeFormat(T.locale, { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date)
    } catch (e) {
      return kit.time(date)
    }
  }

  /** The moment your clock shows `hour` (and `minutes`) on `day`: right on the day it changes too. */
  function hourOf(day, hour, minutes) {
    return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minutes || 0)
  }

  /** Whether the hour is in working hours (9 to 18), awake (7 to 22) or night. */
  function part(hour) {
    if (hour >= 9 && hour < 18) return "work"
    if (hour >= 7 && hour < 22) return "awake"
    return "night"
  }

  /** The longest run of the day's hours where every zone works (or else is awake), yours
      included: { start, length, kind } in your hours, or null. */
  function overlap(day, zones) {
    var all = [LOCAL].concat(zones)
    function run(ok) {
      var best = null
      var start = -1
      for (var h = 0; h <= 24; h++) {
        var at = hourOf(day, h)
        var good = h < 24 && all.every(function (tz) { return ok(part(wall(at, tz).hour)) })
        if (good && start === -1) start = h
        if (!good && start !== -1) {
          if (!best || h - start > best.length) best = { start: start, length: h - start }
          start = -1
        }
      }
      return best
    }
    var work = run(function (p) { return p === "work" })
    if (work) return { start: work.start, length: work.length, kind: "work" }
    var awake = run(function (p) { return p !== "night" })
    return awake ? { start: awake.start, length: awake.length, kind: "awake" } : null
  }

  /* ---------- the zones kept ---------- */

  function kept() {
    try {
      var list = JSON.parse(localStorage.getItem(KEY) || "[]")
      return Array.isArray(list) ? list.filter(function (tz) { return typeof tz === "string" && valid(tz) && tz !== LOCAL }).slice(0, MOST) : []
    } catch (e) {
      return []
    }
  }
  var zones = kept()

  function keep() {
    try { localStorage.setItem(KEY, JSON.stringify(zones)) } catch (e) { /* storage full: shown until the page closes */ }
    Cal.draw()
  }

  /** The zone a search names: a zone's own name, its city, or an alias. */
  function find(text) {
    var q = String(text || "").trim().toLowerCase().replace(/\s+/g, " ")
    if (!q) return null
    var exact = ALL.filter(function (tz) { return tz.toLowerCase() === q || city(tz).toLowerCase() === q })[0]
    if (exact) return exact
    var alias = Object.keys(ALIASES).filter(function (tz) { return (" " + ALIASES[tz] + " ").indexOf(" " + q + " ") !== -1 })[0]
    if (alias) return alias
    return ALL.filter(function (tz) { return tz.toLowerCase().replace(/_/g, " ").indexOf(q) !== -1 })[0] || null
  }

  Cal.zones = {
    local: LOCAL,
    list: function () { return zones.slice() },
    /** Adds a zone; answers why not in words, or "". */
    add: function (text) {
      var tz = find(text)
      if (!tz) return T("No time zone is called {name}", { name: String(text).trim() })
      if (tz === LOCAL || zones.indexOf(tz) !== -1) return T("{zone} is shown already", { zone: city(tz) })
      if (zones.length >= MOST) return T("Four zones at most: remove one first")
      zones.push(tz)
      keep()
      return ""
    },
    remove: function (tz) {
      zones = zones.filter(function (z) { return z !== tz })
      keep()
    },
    wall: wall,
    fromWall: fromWall,
    offset: offset,
    overlap: overlap,
  }

  /* ---------- drawing ---------- */

  /** The gutter's width: yours, and one column per zone. */
  Cal.zones.gutter = function () { return 52 + zones.length * 44 }

  /** The zones' short names over their columns, in the corner of the days' heads. */
  Cal.zones.heads = function () {
    if (!zones.length) return "<span></span>"
    return '<span class="zh">' + zones.map(function (tz) {
      return '<i title="' + esc(tz) + '">' + esc(city(tz)) + "</i>"
    }).join("") + '<i title="' + esc(LOCAL) + '">' + esc(T("You")) + "</i></span>"
  }

  /** Each zone's hours, for the day the hours begin on. */
  Cal.zones.hours = function (day, hour) {
    var at = hourOf(day, hour)
    return zones.map(function (tz, i) {
      var p = wall(at, tz)
      return '<span class="hl zl ' + part(p.hour) + '" style="top:' + (hour * Cal.HOUR - 6) + "px;left:" + i * 44 + 'px">' + esc(clock(at, tz)) + "</span>"
    }).join("")
  }

  /* The box that adds a zone is made once: what is typed in it stays while the rest is drawn. */
  var section = null
  function made() {
    if (section) return section
    var options = ALL.map(function (tz) { return '<option value="' + esc(tz) + '"></option>' }).join("")
    section = kit.node('<section class="col g8 zones"><h2 class="lab">' + T("Time zones") + '</h2><div class="col g8"></div>' +
      '<form data-zone class="row"><input name="zone" list="zone-names" autocomplete="off" placeholder="' + esc(T("Add a city or zone")) +
      '" aria-label="' + esc(T("Add a time zone")) + '"><datalist id="zone-names">' + options + "</datalist></form></section>")
    return section
  }

  /** The zones in the month's column: each with its time now and how far from yours, the
      hours all of you work, and the box that adds one. */
  Cal.zones.render = function (state) {
    var now = new Date()
    var rows = zones.map(function (tz) {
      var p = wall(now, tz)
      var away = offset(now, tz) - offset(now, LOCAL)
      return '<li class="row"><span class="zt ' + part(p.hour) + '">' + esc(clock(now, tz)) + '</span><span class="sp col"><span class="b">' + esc(city(tz)) +
        '</span><span class="quiet">' + esc(diff(away)) + "</span></span>" +
        kit.button({ icon: "x", kind: "ghost", size: "sm", title: T("Remove {zone}", { zone: city(tz) }), attrs: { "data-unzone": tz } }) + "</li>"
    }).join("")
    var best = zones.length ? overlap(state.day, zones) : null
    var span = best && T("{from} to {to}", { from: kit.time(hourOf(state.day, best.start)), to: kit.time(hourOf(state.day, best.start + best.length)) })
    var fit = !zones.length ? "" : best
      ? '<p class="quiet zfit">' + esc(T(best.kind === "work" ? "All of you work {span}" : "All of you are awake {span}", { span: span })) + "</p>"
      : '<p class="quiet zfit">' + esc(T("No hour suits every zone on this day")) + "</p>"
    var box = made()
    var list = box.children[1]
    list.hidden = !zones.length
    Cal.put(list, [["rows", rows ? '<ul class="col g8">' + rows + "</ul>" : ""], ["fit", fit]])
    box.querySelector("form").hidden = zones.length >= MOST
    return box
  }

  /* ---------- reading a moment in every zone ---------- */

  var tip = null
  function hide() {
    if (tip) tip.hidden = true
  }

  /** Over the days: the moment under the mouse, to the quarter hour, in your zone and each one. */
  function read(ev) {
    var col = ev.target.closest && ev.target.closest(".dcol")
    if (!col || !zones.length) return hide()
    var cols = Array.prototype.slice.call(col.parentNode.querySelectorAll(".dcol"))
    var day = Cal.shownDays()[cols.indexOf(col)]
    if (!day) return hide()
    var box = col.getBoundingClientRect()
    var minutes = Math.max(0, Math.min(24 * 60 - 15, Math.floor(((ev.clientY - box.top) / Cal.HOUR) * 4) * 15))
    var at = hourOf(day, 0, minutes)
    if (!tip) {
      tip = document.createElement("div")
      tip.className = "ztip"
      tip.setAttribute("role", "status")
      document.body.appendChild(tip)
    }
    tip.innerHTML = [LOCAL].concat(zones).map(function (tz, i) {
      var p = wall(at, tz)
      var other = Cal.dayKey(new Date(p.year, p.month - 1, p.day)) !== Cal.dayKey(day)
      return '<span class="row"><i class="dot ' + part(p.hour) + '"></i><b>' + esc(clock(at, tz)) + "</b>" +
        (other ? '<small class="quiet">' + esc(new Date(p.year, p.month - 1, p.day).toLocaleDateString(T.locale, { weekday: "short" })) + "</small>" : "") +
        '<span class="quiet">' + esc(i ? city(tz) : T("You")) + "</span></span>"
    }).join("")
    tip.hidden = false
    var x = Math.min(ev.clientX + 14, window.innerWidth - tip.offsetWidth - 8)
    var y = Math.min(ev.clientY + 14, window.innerHeight - tip.offsetHeight - 8)
    tip.style.transform = "translate(" + x + "px," + y + "px)"
  }

  document.addEventListener("mousemove", read)
  document.addEventListener("mouseleave", hide)
  document.addEventListener("submit", function (ev) {
    var form = ev.target.closest("[data-zone]")
    if (!form) return
    ev.preventDefault()
    var why = Cal.zones.add(form.zone.value)
    if (why) kit.toast(why, { icon: "triangle-alert", ms: 5000 })
    else form.zone.value = ""
  })
  document.addEventListener("change", function (ev) {
    var form = ev.target.closest && ev.target.closest("[data-zone]")
    if (form && ALL.indexOf(ev.target.value) !== -1) form.requestSubmit()
  })
  document.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-unzone]")
    if (b) Cal.zones.remove(b.getAttribute("data-unzone"))
  })
})()
