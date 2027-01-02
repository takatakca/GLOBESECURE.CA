import { assignmentResponseTime, MAX_SHIFT_HOURS } from "./assignments.mjs";
import { validAssignmentDay } from "./assignment-day.mjs";
import { noticeDays } from "./agent-notice.mjs";
import { montrealMinute } from "./montreal-clock.mjs";

// A shift of at most 16 hours spans at most two Montréal dates. Find
// the first millisecond on the second date within the shift itself.
// No 24-hour assumption, rounded endpoints or viewer timezone involved.
function secondDayStart(start, end, secondDay) {
  let low = start;
  let high = end - 1;
  while (high - low > 1) {
    const middle = low + Math.floor((high - low) / 2);
    if (montrealMinute(middle).slice(0, 10) === secondDay) high = middle;
    else low = middle;
  }
  return high;
}

export function plannedAssignment(row, checkedAt, day = null) {
  if (!["scheduled", "cancelled"].includes(row?.status)) return null;
  const start = assignmentResponseTime(row.starts_at);
  const end = assignmentResponseTime(row.ends_at);
  const checked = assignmentResponseTime(checkedAt);
  const totalMs = end - start;
  if (!Number.isFinite(checked) || !(totalMs > 0 && totalMs <= MAX_SHIFT_HOURS * 3600000)) return null;
  let dayMs = null;
  if (day !== null) {
    if (!validAssignmentDay(day)) return null;
    const dates = noticeDays(row);
    if (!dates.includes(day)) return null;
    dayMs = totalMs;
    if (dates.length === 2) {
      const boundary = secondDayStart(start, end, dates[1]);
      dayMs = day === dates[0] ? boundary - start : end - boundary;
    }
  }
  if (row.status === "cancelled") return { phase: "cancelled", totalMs: null, dayMs: null };
  const phase = checked < start ? "upcoming" : checked < end ? "current" : "past";
  return { phase, totalMs, dayMs };
}

// The agenda reader validates the signed-in agent's page in start order.
// Compute both card labels and keyboard targets from that same observation.
// Global notices can refer to other days or pages and are never targets.
export function planAgendaPage(page, day = null) {
  const none = { planned: [], currentIndex: -1, nextIndex: -1 };
  if (!Array.isArray(page?.assignments) || (page.day ?? null) !== day) return none;
  const planned = page.assignments.map(item => plannedAssignment(item, page.checked_at, day));
  if (planned.includes(null)) return none;
  return {
    planned,
    currentIndex: planned.findIndex(plan => plan.phase === "current"),
    nextIndex: planned.findIndex(plan => plan.phase === "upcoming"),
  };
}

const seconds = new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 3 });

export function formatPlannedDuration(ms) {
  if (!Number.isInteger(ms) || ms <= 0 || ms > MAX_SHIFT_HOURS * 3600000) return "Durée indisponible";
  const parts = [];
  const hours = Math.floor(ms / 3600000);
  const minutes = Math.floor(ms / 60000) % 60;
  if (hours) parts.push(hours + " h");
  if (minutes) parts.push(minutes + " min");
  if (ms % 60000) parts.push(seconds.format((ms % 60000) / 1000) + " s");
  return parts.join(" ");
}
