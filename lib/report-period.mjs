function calendarDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-")) return false;
  // Round-trip in UTC only to check that the calendar day exists.
  // PostgreSQL applies the Montréal zone to the actual publication times.
  const instant = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === value;
}

export function validReportPeriod(from, to) {
  return calendarDay(from) && calendarDay(to) && from <= to;
}

const calendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit"
});

function publicationDay(instant) {
  const parts = Object.fromEntries(calendar.formatToParts(new Date(instant)).map(p => [p.type, p.value]));
  return [parts.year.padStart(4, "0"), parts.month, parts.day].join("-");
}

// X-Report-Filters acknowledges which filters reached the route. Verify
// each returned title against the selection as well, including after resume.
export function matchesReportSelection(reports, { term, from, to }) {
  const needle = term.toLowerCase();
  let previous = null;
  for (const row of reports) {
    if (previous && row.published_at > previous) return false;
    previous = row.published_at;
    if (needle && !row.title.normalize("NFC").toLowerCase().includes(needle)) return false;
    if (from) {
      const day = publicationDay(row.published_at);
      if (day < from || day > to) return false;
    }
  }
  return true;
}

// A proxy may strip custom headers. Acknowledge the applied filter types
// without reflecting any of the user's search text or dates.
export function reportFilterMode(title, from) {
  if (from) return title ? "title+period" : "period";
  return title ? "title" : "none";
}
