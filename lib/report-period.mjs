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

// A proxy may strip custom headers. Acknowledge the applied filter types
// without reflecting any of the user's search text or dates.
export function reportFilterMode(title, from) {
  if (from) return title ? "title+period" : "period";
  return title ? "title" : "none";
}
