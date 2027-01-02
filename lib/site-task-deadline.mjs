import { montrealInstants, montrealMinute, resolveMontrealTime, formatMontrealTime } from "./montreal-clock.mjs";
import { validTaskTime } from "./site-task-history.mjs";

const precise = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  timeZoneName: "longOffset", hourCycle: "h23",
});

export function formatTaskTime(value) {
  if (!validTaskTime(value)) return "Heure indisponible";
  const time = Date.parse(value);
  const fraction = value.match(/\.(\d+)/)?.[1];
  if (fraction && /[1-9]/.test(fraction.slice(3))) {
    // Retain the journal's extra precision, even at a whole local minute.
    return precise.formatToParts(time).map(part =>
      part.type === "fractionalSecond" ? fraction.padEnd(6, "0") : part.value).join("");
  }
  return time % 60000 === 0 ? formatMontrealTime(value) : precise.format(time);
}

function minuteStart(time) {
  return new Date(Math.floor(time / 60000) * 60000).toISOString();
}

export function deadlineMinute(saved) {
  if (!validTaskTime(saved)) return { initialMinute: "", initialOccurrence: "" };
  const time = Date.parse(saved);
  const initialMinute = montrealMinute(time);
  return { initialMinute, initialOccurrence: montrealInstants(initialMinute).length === 2 ? minuteStart(time) : "" };
}

// Compare real instants. At the autumn clock change a shift can start at
// 01:50 and end at the second 01:10, making local input min/max misleading.
export function taskDeadline(fields, assignment, now = Date.now()) {
  if (!fields || typeof fields !== "object" || Array.isArray(fields) || !Number.isFinite(now) ||
      !validTaskTime(assignment?.starts_at) || !validTaskTime(assignment.ends_at)) return null;
  const start = Date.parse(assignment.starts_at);
  const end = Date.parse(assignment.ends_at);
  if (start >= end) return null;
  let due;
  if (fields.atEnd === true) {
    if (Object.keys(fields).length !== 1) return null;
    due = end;
  } else {
    if (Object.keys(fields).some(key => !["dueAt", "dueAtOccurrence"].includes(key))) return null;
    const chosen = resolveMontrealTime(fields.dueAt, fields.dueAtOccurrence);
    if (!chosen) return null;
    due = Date.parse(chosen);
    if (assignment.due_at !== undefined) {
      if (!validTaskTime(assignment.due_at)) return null;
      const saved = Date.parse(assignment.due_at);
      if (minuteStart(saved) === chosen) due = saved;
    }
  }
  return due > now && due >= start && due <= end ? new Date(due).toISOString() : null;
}
