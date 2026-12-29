// The "open" action of the rooms share: makes the room with that id and a fresh secret
// when it is missing, and keeps it as it is when it exists (one that was deleted is back). Jobs import nothing.

// The app's settings (app.toml's [[settings]], changed in the app's Settings), with the
// page's defaults.
async function prefs(rev0) {
  var p = { room_prefix: "rev0", call_service: "https://meet.jit.si" }
  var s = (await rev0.call("settings.get", {})) || {}
  Object.keys(p).forEach(function (k) {
    var v = s.values && s.values[k]
    if (v !== null && v !== undefined && String(v).trim()) p[k] = String(v).trim()
  })
  var prefix = String(p.room_prefix).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/-{2,}/g, "-").replace(/^-+|-+$/g, "")
  var service = String(p.call_service).replace(/\/+$/, "")
  if (!/^https:\/\/[^\/\s]+$/i.test(service)) service = "https://meet.jit.si"
  return { prefix: prefix || "rev0", service: service }
}

function rowsOf(answer) {
  var a = answer || {}
  var cols = a.columns || []
  return (a.rows || []).map(function (row) {
    if (!Array.isArray(row)) return row
    var o = {}
    cols.forEach(function (c, i) {
      o[c] = row[i]
    })
    return o
  })
}

function optional(value) {
  if (value === undefined || value === null) return null
  var s = String(value).trim()
  return s ? s : null
}

// Ten random letters. A room's secret must not be guessable and Math.random is not meant for
// secrets, so the randomness comes from SQLite's randomblob.
async function secret(rev0) {
  var letters = "abcdefghijklmnopqrstuvwxyz"
  var row = rowsOf(await rev0.call("db.query", { sql: "SELECT hex(randomblob(10)) AS r" }))[0] || {}
  var hex = String(row.r || "")
  if (hex.length < 20) throw new Error("Could not make a secret for the room.")
  var out = ""
  for (var i = 0; i < 10; i++) out += letters[parseInt(hex.substr(i * 2, 2), 16) % 26]
  return out
}

export default async function (params, rev0) {
  var p = params || {}
  var id = String(p.room || "").trim().toLowerCase()
  if (!id || id.length > 80 || !/^[a-z0-9-]+$/.test(id)) {
    throw new Error(
      "A room id is made of lowercase letters, digits and hyphens (such as weekly-sync-12), and " +
        JSON.stringify(String(p.room || "")) + " is not."
    )
  }
  var title = optional(p.title)
  if (!title) throw new Error("A room needs a title.")
  var link = "/rooms/" + id

  var pref = await prefs(rev0)
  var found = rowsOf(await rev0.call("db.query", { sql: "SELECT id FROM room WHERE id = ?1", params: [id] }))
  if (found.length) {
    // One that was deleted is back, with its notes and its link.
    var back = await rev0.call("db.exec", { sql: "UPDATE room SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL", params: [id] })
    var restored = back.changes > 0
    await rev0.call("log", { text: "Room " + id + (restored ? " was deleted, and is back with its notes." : " already exists; kept as it is.") })
    return { room: id, created: false, restored: restored, link: link, call_service: pref.service, name_starts: pref.prefix }
  }

  var fresh = await secret(rev0)
  await rev0.call("db.exec", {
    sql:
      "INSERT INTO room (id, title, with_name, with_email, lead_key, starts_at, secret) " +
      "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (id) DO NOTHING",
    params: [id, title, optional(p.with_name), optional(p.with_email), optional(p.lead_key), optional(p.starts_at), fresh],
  })
  await rev0.call("log", { text: "Made room " + id + "." })
  return { room: id, created: true, link: link, call_service: pref.service, name_starts: pref.prefix }
}
