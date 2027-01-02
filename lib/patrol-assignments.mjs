import { MAX_SHIFT_HOURS, validAssignmentId as validId } from "./assignments.mjs";

export const PATROL_ASSIGNMENT_LIMIT = 200;
const fields = ["id", "agent_sub", "title", "site_id", "site_name", "starts_at", "ends_at", "revision"];
const text = value => typeof value === "string" && value.trim().length > 0;

// PostgreSQL count(*) is an int8. No conversion through a JS number.
export function validPatrolRevision(value) {
  return typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    (value.length < 19 || value <= "9223372036854775807");
}

function exact(obj, keys) {
  return !!obj && typeof obj === "object" && !Array.isArray(obj) &&
    Object.keys(obj).length === keys.length && keys.every(key => Object.hasOwn(obj, key));
}

function instant(raw) {
  if (typeof raw !== "string" || raw.length !== 24 || raw.startsWith("0000")) return NaN;
  const time = Date.parse(raw);
  return Number.isFinite(time) && new Date(time).toISOString() === raw ? time : NaN;
}

export function patrolAssignmentPage(rows, after) {
  const assignments = rows.slice(0, PATROL_ASSIGNMENT_LIMIT);
  const next_after = rows.length > PATROL_ASSIGNMENT_LIMIT ? assignments.at(-1).id : null;
  return { assignments, after, next_after };
}

export function validPatrolAssignments(data, path, now = Date.now()) {
  if (!Array.isArray(path) || !exact(data, ["assignments", "after", "next_after"]) ||
      data.after !== (path.at(-1) ?? null) || !Array.isArray(data.assignments) ||
      data.assignments.length > PATROL_ASSIGNMENT_LIMIT || (path.length && !data.assignments.length)) return false;
  const seen = new Set();
  for (const id of path) {
    if (!validId(id) || seen.has(id.toLowerCase())) return false;
    seen.add(id.toLowerCase());
  }
  let previous = -Infinity;
  for (const slot of data.assignments) {
    if (!exact(slot, fields) || !validPatrolRevision(slot.revision) ||
        !validId(slot.id) || seen.has(slot.id.toLowerCase()) ||
        !validId(slot.site_id) || ![slot.agent_sub, slot.title, slot.site_name].every(text)) return false;
    const start = instant(slot.starts_at);
    const end = instant(slot.ends_at);
    if (!(start >= previous && end > now && end > start && end - start <= MAX_SHIFT_HOURS * 3600000)) return false;
    previous = start;
    seen.add(slot.id.toLowerCase());
  }
  return data.next_after === null || (data.assignments.length === PATROL_ASSIGNMENT_LIMIT &&
    data.next_after === data.assignments.at(-1).id);
}
