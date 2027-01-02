import { MAX_SHIFT_HOURS, assignmentResponseTime as instant } from "./assignments.mjs";
import { montrealMinute, validCalendarMinute } from "./montreal-clock.mjs";

export function validAssignmentDay(day) {
  return typeof day === "string" && validCalendarMinute(day + "T00:00");
}

// Move the written date, not the instant of the read. Montréal days can
// span 23 or 25 hours. UTC here is only a calendar for those three fields.
function adjacentDay(day, direction) {
  const date = new Date(day + "T00:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + direction);
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null;
  return date.toISOString().slice(0, 10);
}

export function agendaDayChoices(checkedAt, day = null) {
  const checked = instant(checkedAt);
  if (!Number.isFinite(checked) || (day !== null && !validAssignmentDay(day))) return null;
  const today = montrealMinute(checked).slice(0, 10);
  // Intl without an era can translate 1 BCE into year 1.
  if (!validAssignmentDay(today) || today > checkedAt.slice(0, 10)) return null;
  const base = day ?? today;
  return { today, previous: adjacentDay(base, -1), next: adjacentDay(base, 1) };
}

export function agendaDayLinks(checkedAt, day = null) {
  const choices = agendaDayChoices(checkedAt, day);
  if (!choices) return [];
  const { today, previous, next } = choices;
  const links = [];
  if (previous) links.push({ date: previous, label: previous === today ? "Jour précédent · Aujourd’hui" : day ? "Jour précédent" : "Hier" });
  if (previous !== today && next !== today) links.push({ date: today, label: "Aujourd’hui" });
  if (next) links.push({ date: next, label: next === today ? "Jour suivant · Aujourd’hui" : day ? "Jour suivant" : "Demain" });
  return links;
}

// The last included millisecond belongs to the previous day when a
// shift ends at midnight. Compare calendar dates in Montréal, regardless
// of the viewer's time zone or a change of offset during the shift.
export function assignmentOverlapsDay(row, day) {
  if (!validAssignmentDay(day)) return false;
  const start = instant(row?.starts_at);
  const end = instant(row?.ends_at);
  return end > start && end - start <= MAX_SHIFT_HOURS * 3600000 &&
    montrealMinute(start).slice(0, 10) <= day && day <= montrealMinute(end - 1).slice(0, 10);
}

export function supervisorListUrl({ path, rosterPage, day }) {
  const params = new URLSearchParams({ rosterPage: String(rosterPage) });
  if (path.at(-1)) params.set("after", path.at(-1));
  if (day) params.set("day", day);
  return "/api/supervision/assignments?" + params;
}

export function matchesAssignmentDay(page, day) {
  if (!Array.isArray(page?.assignments)) return false;
  if (!day) return !Object.hasOwn(page, "day");
  return validAssignmentDay(day) && page.day === day &&
    page.assignments.every(row => assignmentOverlapsDay(row, day));
}
