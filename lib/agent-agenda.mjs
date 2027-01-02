import { assignmentInstant, validAssignmentId, MAX_SHIFT_HOURS } from "./assignments.mjs";
import { matchesAssignmentDay, validAssignmentDay } from "./assignment-day.mjs";

const fields = ["id", "title", "site_label", "starts_at", "ends_at", "status"];
const noticeFields = [...fields, "kind", "updated_at"];
const envelope = ["assignments", "after", "next_after", "checked_at", "updates", "has_more_updates"];

function exactKeys(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function instant(value) {
  const time = assignmentInstant(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

function validShift(row, keys, cutoff) {
  if (!exactKeys(row, keys) || !validAssignmentId(row.id) ||
      !["scheduled", "cancelled"].includes(row.status) ||
      ![row.title, row.site_label].every(field => typeof field === "string" && field.trim())) return false;
  const start = instant(row.starts_at);
  const duration = instant(row.ends_at) - start;
  return start >= cutoff && duration > 0 && duration <= MAX_SHIFT_HOURS * 3600000;
}

function cursorIds(path) {
  if (!Array.isArray(path) || path[0] !== null) return null;
  const ids = new Set();
  for (const id of path.slice(1)) {
    if (!validAssignmentId(id) || ids.has(id.toLowerCase())) return null;
    ids.add(id.toLowerCase());
  }
  return ids;
}

export function agendaPath(path, day = null) {
  if (!cursorIds(path) || (day !== null && !validAssignmentDay(day))) return null;
  const params = new URLSearchParams({ view: "updates" });
  if (path.at(-1)) params.set("after", path.at(-1).toLowerCase());
  if (day) params.set("day", day);
  return "/api/agent/assignments?" + params;
}

export function validAgentAgenda(data, path, day = null) {
  const cursors = cursorIds(path);
  if (!cursors || (day !== null && !validAssignmentDay(day)) ||
      !exactKeys(data, day ? [...envelope, "day"] : envelope) || !Array.isArray(data.assignments) ||
      !Array.isArray(data.updates) || data.assignments.length > 100 || data.updates.length > 10 ||
      typeof data.has_more_updates !== "boolean" || (data.has_more_updates && data.updates.length !== 10)) return false;
  if (data.after !== (path.at(-1)?.toLowerCase() ?? null) || !matchesAssignmentDay(data, day)) return false;
  const checked = instant(data.checked_at);
  if (!Number.isFinite(checked)) return false;
  const cutoff = checked - 168 * 3600000;
  const visible = new Map();
  let lastStart = cutoff;
  for (const row of data.assignments) {
    if (!validShift(row, fields, cutoff) || instant(row.starts_at) < lastStart) return false;
    const id = row.id.toLowerCase();
    if (visible.has(id) || cursors.has(id)) return false;
    visible.set(id, row);
    lastStart = instant(row.starts_at);
  }
  if (data.next_after !== null && (visible.size !== 100 || data.next_after !== data.assignments.at(-1).id)) return false;

  let latest = checked;
  const seen = new Set();
  for (const row of data.updates) {
    if (!validShift(row, noticeFields, cutoff)) return false;
    const id = row.id.toLowerCase();
    if (seen.has(id)) return false;
    const when = instant(row.updated_at);
    if (!(when >= cutoff && when <= latest)) return false;
    if (row.status === "cancelled" ? row.kind !== "cancelled" : !["changed", "created"].includes(row.kind)) return false;
    const same = visible.get(id);
    if (same && !fields.every(key => same[key] === row[key])) return false;
    latest = when;
    seen.add(id);
  }
  return true;
}
