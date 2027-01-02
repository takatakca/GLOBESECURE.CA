import { assignmentResponseTime, MAX_SHIFT_HOURS } from "./assignments.mjs";
import { montrealMinute } from "./montreal-clock.mjs";

// Even a short shift can cross midnight. A shift ending at exactly
// midnight does not belong to the next day's schedule.
export function noticeDays(row) {
  const start = assignmentResponseTime(row?.starts_at);
  const end = assignmentResponseTime(row?.ends_at);
  if (!(start < end) || end - start > MAX_SHIFT_HOURS * 3600000) return [];
  const first = montrealMinute(start).slice(0, 10);
  const last = montrealMinute(end - 1).slice(0, 10);
  return first === last ? [first] : [first, last];
}

// Only the current, validated response can identify a card. Disappearance
// from the ten most recent changes does not imply cancellation.
export function noticePosition(page, selection) {
  const notice = page.updates.find(row => row.id === selection.id);
  if (!notice) return "missing";
  if (notice.updated_at !== selection.updated_at || !noticeDays(notice).includes(page.day)) {
    return "changed";
  }
  return page.assignments.some(row => row.id === selection.id) ? "here" : "other";
}
