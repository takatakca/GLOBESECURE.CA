import { assignmentInstant, MAX_SHIFT_HOURS } from "./assignments.mjs";
import { formatMontrealTime, montrealInstants, montrealMinute, resolveMontrealTime } from "./montreal-clock.mjs";

const exact = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", timeZoneName: "longOffset", hourCycle: "h23",
  year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  second: "2-digit", fractionalSecondDigits: 3,
});

export function formatAssignmentTime(value) {
  const time = assignmentInstant(value);
  if (!Number.isFinite(time)) return "Heure indisponible";
  return time % 60000 === 0 ? formatMontrealTime(value) : exact.format(time);
}

function minuteStart(time) {
  return new Date(Math.floor(time / 60000) * 60000).toISOString();
}

export function assignmentMinute(value) {
  const time = assignmentInstant(value);
  if (!Number.isFinite(time)) return { initialMinute: "", initialOccurrence: "" };
  const initialMinute = montrealMinute(time);
  const choices = montrealInstants(initialMinute);
  return { initialMinute, initialOccurrence: choices.length === 2 ? minuteStart(time) : "" };
}

function boundary(minute, occurrence, saved) {
  const resolved = resolveMontrealTime(minute, occurrence);
  if (!resolved || saved === undefined) return resolved;
  const time = assignmentInstant(saved);
  if (!Number.isFinite(time)) return null;
  // Editing another field must not round away seconds. Compare in UTC so
  // choosing the other 01:30 actually changes the instant.
  return resolved === minuteStart(time) ? new Date(time).toISOString() : resolved;
}

export function assignmentTimes(fields, editing = null) {
  if (!fields || (editing !== null && (!editing?.starts_at || !editing?.ends_at))) return null;
  const startsAt = boundary(fields.startsAt, fields.startsAtOccurrence, editing?.starts_at);
  const endsAt = boundary(fields.endsAt, fields.endsAtOccurrence, editing?.ends_at);
  if (!startsAt || !endsAt) return null;
  const elapsed = Date.parse(endsAt) - Date.parse(startsAt);
  return elapsed > 0 && elapsed <= MAX_SHIFT_HOURS * 3600000 ? { startsAt, endsAt } : null;
}
