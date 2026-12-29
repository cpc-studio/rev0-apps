// Each morning, when "Send a briefing of the day" is on in the app's Settings: today's
// events as the last read keeps them, put in a few sentences by the board's model and sent
// to you as a notification. It is kept as the state "briefing" too. Off, it does nothing.

function pad(n) {
  return (n < 10 ? "0" : "") + n
}

function day(d) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
}

function rowsOf(answer) {
  const cols = (answer && answer.columns) || []
  return ((answer && answer.rows) || []).map((row) => {
    if (!Array.isArray(row)) return row
    const o = {}
    cols.forEach((c, i) => {
      o[c] = row[i]
    })
    return o
  })
}

function clock(ms) {
  const d = new Date(ms)
  return d.getHours() + ":" + pad(d.getMinutes())
}

// An event as this day sees it: its hours here, or the whole day.
function onDay(e, from, to) {
  const whole = Number(e.all_day) === 1 || (e.starts <= from && e.ends >= to)
  const hours = whole ? null : { start: clock(Math.max(e.starts, from)), end: clock(Math.min(e.ends, to)) }
  return { title: e.title, all_day: whole, ...hours, location: e.location, attendees: e.attendees, organizer: e.organizer }
}

// The plain list, when the model cannot be reached: one line per event.
function plain(events, fr) {
  if (!events.length) return fr ? "Rien à l'agenda aujourd'hui." : "Nothing on your calendar today."
  return events
    .map((e) => (e.all_day ? (fr ? "Toute la journée" : "All day") : e.start + "-" + e.end) + " " + e.title)
    .join("\n")
}

async function keep(rev0, key, value) {
  await rev0.call("db.exec", {
    sql: "INSERT INTO state (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    params: [key, value],
  })
}

export default async function (params, rev0) {
  const settings = await rev0.call("settings.get", {})
  if (settings.values.daily_briefing !== true) return { ok: true, off: true }
  const fr = settings.language === "fr"
  const now = new Date()
  const today = day(now)
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime()
  // One that began before today and is still on is there too; one you declined is not.
  const events = rowsOf(
    await rev0.call("db.query", {
      sql:
        "SELECT title, starts, ends, all_day, location, attendees, organizer FROM meeting " +
        "WHERE answer <> 'declined' AND starts < ?2 AND (ends > ?1 OR starts >= ?1) ORDER BY all_day DESC, starts",
      params: [from, to],
    }),
  ).map((e) => onDay(e, from, to))
  let text = plain(events, fr)
  if (events.length) {
    try {
      const answer = await rev0.call("ai.complete", {
        system:
          "You write a short morning briefing of the human's day from their calendar. Three to six plain " +
          "sentences: when the day starts and ends, the meetings that matter and who they are with, clashes " +
          "and gaps worth knowing. Invent nothing. Times as 9:30 with no leading zero. " +
          (fr ? "Write in French." : "Write in English."),
        prompt: JSON.stringify({ day: today, events }),
        max_tokens: 400,
      })
      if (answer && String(answer.text || "").trim()) text = String(answer.text).trim()
    } catch (e) {
      await rev0.call("log", { text: "The model could not write the briefing, so it is the plain list: " + ((e && e.message) || e) })
    }
  }
  await keep(rev0, "briefing", text)
  await keep(rev0, "briefing_day", today)
  await rev0.call("notify", {
    title: fr ? "Votre journée" : "Your day",
    body: Array.from(text).slice(0, 1000).join(""),
  })
  await rev0.call("log", { text: "Briefing of " + today + " sent, " + events.length + " events." })
  return { ok: true, day: today, events: events.length }
}
