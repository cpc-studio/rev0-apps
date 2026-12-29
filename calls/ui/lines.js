// The notes of a room as lines. What is typed is told apart line by line from what was read, and
// put together with what others wrote meanwhile: a line somebody else changed, added or took
// away is theirs, and two changes to one line are both kept, one under the other. No page here:
// notes.js draws it.
;(function () {
  "use strict"
  var C = window.Calls

  function newId() { return "n-" + C.letters(16, "abcdefghijklmnopqrstuvwxyz0123456789") }

  function textOf(lines) { return lines.map(function (l) { return l.text }).join("\n") }

  /** The lines two lists have in common, as pairs of places, in order. */
  function common(a, b) {
    if (a.length * b.length > 1e6) return []
    var best = [], i, j
    for (i = a.length; i >= 0; i--) {
      best[i] = new Array(b.length + 1).fill(0)
      if (i === a.length) continue
      for (j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1])
    }
    var pairs = []
    for (i = 0, j = 0; i < a.length && j < b.length;) {
      if (a[i] === b[j]) pairs.push([i++, j++])
      else if (best[i + 1][j] >= best[i][j + 1]) i++
      else j++
    }
    return pairs
  }

  /** The lines of `text` as somebody left it: each is the line it was in `was`, changed or not,
      or a new one. */
  function follow(was, text) {
    var now = text.split("\n"), out = new Array(now.length), a = 0, z = 0
    while (a < was.length && a < now.length && was[a].text === now[a]) { out[a] = was[a]; a++ }
    while (z < was.length - a && z < now.length - a && was[was.length - 1 - z].text === now[now.length - 1 - z]) {
      out[now.length - 1 - z] = was[was.length - 1 - z]
      z++
    }
    var old = was.slice(a, was.length - z), fresh = now.slice(a, now.length - z), i = 0, j = 0
    common(old.map(function (l) { return l.text }), fresh).concat([[old.length, fresh.length]]).forEach(function (same) {
      // Between two lines that stayed, the first one that changed is the first one that was there.
      while (i < same[0] && j < same[1]) {
        old[i].text = fresh[j]
        out[a + j++] = old[i++]
      }
      i = same[0] + 1
      j = same[1] + 1
      if (old[same[0]]) out[a + same[1]] = old[same[0]]
    })
    for (var n = 0; n < now.length; n++) if (!out[n]) out[n] = { id: newId(), text: now[n] }
    return out
  }

  // Each new line under the one it follows, wherever that is now: ?2 lists { id, text, after (the
  // line before it), at (where that one stood, should it be gone), n of m lines there, and of (the
  // line these words were meant for: they are added only when somebody else changed it first) }.
  var ADD = "INSERT OR IGNORE INTO note_line (id, room_id, place, text, changed_at) " +
    "SELECT v ->> 'id', ?1, at + (COALESCE((SELECT MIN(place) FROM note_line WHERE room_id = ?1 AND place > at), at + (v ->> 'm') + 1) - at) * (v ->> 'n') / ((v ->> 'm') + 1.0), v ->> 'text', ?3 " +
    "FROM (SELECT value AS v, COALESCE((SELECT place FROM note_line WHERE id = value ->> 'after'), value ->> 'at', (SELECT MIN(place) - 1 FROM note_line WHERE room_id = ?1), 0) AS at FROM json_each(?2)) " +
    "WHERE v ->> 'of' IS NULL OR NOT EXISTS (SELECT 1 FROM note_line WHERE id = v ->> 'of' AND text = v ->> 'text')"
  // Only what still says what was read here: what somebody else changed is theirs.
  var CHANGE = "UPDATE note_line SET text = j.value ->> 'text', changed_at = ?2 FROM json_each(?1) j WHERE note_line.id = j.value ->> 'id' AND note_line.text = j.value ->> 'was'"
  var DROP = "DELETE FROM note_line WHERE (id, text) IN (SELECT value ->> 'id', value ->> 'was' FROM json_each(?1))"

  function blank(lines) { return !textOf(lines).trim() }

  // A call holds 262,144 bytes, and what it carries is written twice as JSON: this much of it is
  // for the words of one write, the rest for its sentences.
  var MOST = 180000
  var bytes = new TextEncoder()
  function weigh(text) { return bytes.encode(JSON.stringify(JSON.stringify(text))).length + 160 }

  /** The writes that bring the rows from `base` (what was read, by id: { text, place }) to
      `lines`, as much as one call holds: what is left waits for the next one. Answers
      { statements, after (the rows then, by id), under (by line, the id its words get when
      somebody else changed it first), long (one line alone is more than a call holds) }. */
  function writes(room, lines, base, now) {
    var changed = [], added = [], gone = [], run = [], after = {}, under = {}, before = null
    var last = lines.length, left = MOST, long = false
    function fits(size) {
      if (size > MOST) return !(long = true)
      if (size > left) return !!(left = 0) // the ones after it wait too: they stay in order
      left -= size
      return true
    }
    // Empty lines at the end are where one is about to write: kept once something follows. A box
    // with nothing in it has no lines.
    while (last && !lines[last - 1].text.trim() && !base[lines[last - 1].id]) last--
    if (blank(lines)) last = 0
    function counted() {
      run.forEach(function (l, i) { l.n = i + 1; l.m = run.length })
      added = added.concat(run)
      run = []
    }
    lines.slice(0, last).forEach(function (l) {
      var was = base[l.id]
      if (!was) {
        if (!fits(weigh(l.text))) return
        after[l.id] = { text: l.text }
        return run.push({ id: l.id, text: l.text, after: before && before.id, at: before && before.place })
      }
      counted()
      before = { id: l.id, place: was.place }
      after[l.id] = was
      if (l.text === was.text || !fits(2 * weigh(l.text) + weigh(was.text))) return
      after[l.id] = { text: l.text, place: was.place }
      changed.push({ id: l.id, text: l.text, was: was.text })
      if (!l.text.trim()) return
      under[l.id] = newId()
      added.push({ id: under[l.id], text: l.text, after: l.id, at: was.place, n: 0.01, m: 1, of: l.id })
    })
    counted()
    Object.keys(base).forEach(function (id) {
      if (after[id]) return
      if (fits(weigh(base[id].text))) gone.push({ id: id, was: base[id].text })
      else after[id] = base[id]
    })
    var out = []
    if (changed.length) out.push({ sql: CHANGE, params: [JSON.stringify(changed), now] })
    if (added.length) out.push({ sql: ADD, params: [room, JSON.stringify(added), now] })
    if (gone.length) out.push({ sql: DROP, params: [JSON.stringify(gone)] })
    return { statements: out, after: after, under: under, long: long }
  }

  /** `lines` as they stand in the box, put together with what the rows say now (`theirs`). `sent`
      is what the last writes meant: { after, under }. `typing`: somebody is in the box. */
  function merge(sent, lines, theirs, typing) {
    var base = Object.assign({}, sent.after), mine = {}, now = {}, out = []
    theirs.forEach(function (t) { now[t.id] = t })
    lines.forEach(function (l) {
      var other = sent.under[l.id]
      if (now[other]) {
        // Somebody else changed this line first: the words written here got a line of their own.
        base[other] = base[l.id]
        delete base[l.id]
        l.id = other
      }
      mine[l.id] = l
    })
    function news(t) { return !base[t.id] || base[t.id].text !== t.text }
    if (blank(lines)) {
      out = theirs.filter(news).map(function (t) { return { id: t.id, text: t.text } })
      if (!out.length) return lines
      return typing ? out.concat({ id: newId(), text: "" }) : out
    }
    theirs.forEach(function (t) {
      var l = mine[t.id], was = base[t.id]
      if (!l) {
        // One taken away here is not brought back, unless somebody changed it since.
        if (news(t)) out.push({ id: t.id, text: t.text, theirs: true })
        return
      }
      if (was && l.text !== was.text && t.text !== was.text && l.text !== t.text) {
        out.push({ id: t.id, text: t.text })
        l.id = newId()
      } else if (was && l.text === was.text) l.text = t.text
      out.push(l)
    })
    // The empty line one is about to write on stays the last one.
    var end = lines.length
    while (end && !lines[end - 1].text.trim() && !base[lines[end - 1].id]) end--
    var before = -1
    lines.forEach(function (l, i) {
      if (i >= end) return void out.push(l)
      var at = out.indexOf(l)
      if (at >= 0) return void (before = at)
      if (base[l.id]) {
        if (l.text === base[l.id].text) return // somebody took it away
        l.id = newId()
      }
      // The very same words at the same place are one line.
      var next = out[before + 1]
      if (next && next.theirs && next.text === l.text && l.text.trim()) {
        l.id = next.id
        out[++before] = l
      } else out.splice(++before, 0, l)
    })
    return out.length ? out : [{ id: newId(), text: "" }]
  }

  // Lines put between two others halve the room between them each time.
  var EVEN = "WITH o AS MATERIALIZED (SELECT id, row_number() OVER (ORDER BY place, id) AS n FROM note_line WHERE room_id = ?1) " +
    "UPDATE note_line SET place = (SELECT n FROM o WHERE o.id = note_line.id) WHERE room_id = ?1"

  var WHOLE = "INSERT INTO call_note (room_id, notes, next_steps, updated_at) SELECT room_id, notes, next_steps, ?2 FROM room_text WHERE room_id = ?1 " +
    "ON CONFLICT (room_id) DO UPDATE SET notes = excluded.notes, next_steps = excluded.next_steps, updated_at = excluded.updated_at"

  /** Runs `statements` on a room, all or nothing, and writes its whole text beside its lines, for
      the list of rooms (the same as jobs/log_notes.js); `then` runs after that. With a `mark`,
      C.wasKept can ask later whether it was written. */
  C.keep = function (room, statements, then, mark) {
    var now = new Date().toISOString()
    var marked = mark ? [{ sql: "INSERT INTO note_save (mark, at) VALUES (?1, ?2)", params: [mark, now] },
      { sql: "DELETE FROM note_save WHERE at < ?1", params: [new Date(Date.now() - 86400000).toISOString()] }] : []
    return rev0.call("db.batch", { statements: marked.concat(statements, { sql: WHOLE, params: [room, now] }, then || []) })
  }

  /** Whether the save with this mark was written. When it was not, it cannot be any more: the
      mark is taken. */
  C.wasKept = function (mark) {
    return C.exec("INSERT OR IGNORE INTO note_save (mark, at) VALUES (?1, ?2)", [mark, new Date().toISOString()]).then(function (done) { return !done.changes })
  }

  var READ = "SELECT (SELECT filed_at FROM call_note WHERE room_id = ?1) AS filed_at, " +
    "(SELECT json_group_array(json_array(id, text, place)) FROM (SELECT id, text, place FROM note_line WHERE room_id = ?1 ORDER BY place, id)) AS lines, " +
    "(SELECT json_group_array(json_object('id', id, 'text', text, 'done', done, 'offered_at', offered_at, 'place', place)) " +
    "FROM (SELECT * FROM next_step WHERE room_id = ?1 ORDER BY place, id)) AS steps"

  /** What a room holds, read at one moment: { lines, steps, filed_at }. */
  C.readNotes = async function (room) {
    var got = (await C.query(READ, [room]))[0]
    var lines = JSON.parse(got.lines).map(function (l) { return { id: l[0], text: l[1], place: l[2] } })
    if (lines.some(function (l, i) { return i && l.place - lines[i - 1].place < 1e-6 })) await C.keep(room, [{ sql: EVEN, params: [room] }])
    return { lines: lines, steps: JSON.parse(got.steps), filed_at: got.filed_at }
  }

  C.lines = { newId: newId, textOf: textOf, follow: follow, writes: writes, merge: merge }
})()
