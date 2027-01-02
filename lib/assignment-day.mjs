import { MAX_SHIFT_HOURS } from "./assignments.mjs";
import { montrealMinute, validCalendarMinute } from "./montreal-clock.mjs";

export function validAssignmentDay(day) {
  return typeof day === "string" && validCalendarMinute(day + "T00:00");
}

function instant(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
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
