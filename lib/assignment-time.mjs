import { assignmentInstant, MAX_SHIFT_HOURS } from "./assignments.mjs";
import { formatMontrealTime, montrealInstants, montrealMinute, resolveMontrealTime, validCalendarMinute } from "./montreal-clock.mjs";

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

function unresolved(minute, occurrence) {
  if (minute === "" || minute === undefined) return { kind: "incomplete" };
  if (!validCalendarMinute(minute)) return { kind: "invalid" };
  const choices = montrealInstants(minute);
  if (!choices.length) return { kind: "gap" };
  if (choices.length === 2 && !choices.includes(occurrence)) return { kind: "occurrence" };
  return { kind: "invalid" };
}

export function assignmentTimePreview(fields, editing = null) {
  if (!fields || (editing !== null && (!editing?.starts_at || !editing?.ends_at))) return { kind: "invalid" };
  const startsAt = boundary(fields.startsAt, fields.startsAtOccurrence, editing?.starts_at);
  if (!startsAt) return unresolved(fields.startsAt, fields.startsAtOccurrence);
  const endsAt = boundary(fields.endsAt, fields.endsAtOccurrence, editing?.ends_at);
  if (!endsAt) return unresolved(fields.endsAt, fields.endsAtOccurrence);
  const elapsedMs = Date.parse(endsAt) - Date.parse(startsAt);
  if (!Number.isFinite(elapsedMs)) return { kind: "invalid" };
  if (elapsedMs <= 0) return { kind: "order" };
  if (elapsedMs > MAX_SHIFT_HOURS * 3600000) return { kind: "long" };
  return { kind: "ready", times: { startsAt, endsAt }, elapsedMs };
}

export function assignmentTimes(fields, editing = null) {
  return assignmentTimePreview(fields, editing).times ?? null;
}
