import { validVisit } from "./patrol-entry.mjs";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validId = id => typeof id === "string" && uuid.test(id);
export const VISIT_LIMIT = 50;

export function visitHistoryParams(params) {
  if (!params.size) return { legacy: true };
  for (const key of params.keys()) {
    if (!["shiftId", "after"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const shiftId = params.get("shiftId");
  const after = params.get("after");
  if (!validId(shiftId) || (after !== null && !validId(after))) return null;
  return { shiftId, after };
}

export function visitHistoryUrl(shiftId, after) {
  const path = "/api/agent/patrol";
  if (shiftId === null && after === null) return path;
  if (!validId(shiftId) || (after !== null && !validId(after))) return null;
  const params = new URLSearchParams({ shiftId });
  if (after !== null) params.set("after", after);
  return path + "?" + params;
}

// A legacy response cannot serve as proof of a visit on the selected shift.
export function validVisitPage(data, shiftId, after, path = [after]) {
  const legacy = shiftId === null;
  const keys = legacy ? ["visits"] : ["shiftId", "after", "visits", "next_after"];
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.keys(data).length !== keys.length || !keys.every(key => Object.hasOwn(data, key)) ||
      !Array.isArray(data.visits) || data.visits.length > VISIT_LIMIT) return false;
  if (legacy && after !== null) return false;
  if (!legacy && (!validId(shiftId) || data.shiftId !== shiftId || data.after !== after ||
      (after !== null && !validId(after)))) return false;
  if (!Array.isArray(path) || path.at(-1) !== after || (legacy && path.length !== 1)) return false;
  const seen = new Set();
  for (const [index, cursor] of path.entries()) {
    if (cursor === null && index === 0) continue;
    if (!validId(cursor) || seen.has(cursor.toLowerCase())) return false;
    seen.add(cursor.toLowerCase());
  }
  // Distinct PostgreSQL microseconds can serialize to the same millisecond.
  // Only the database can break those ties using the original timestamp.
  let previous;
  for (const item of data.visits) {
    if (!validVisit(item) || seen.has(item.id.toLowerCase()) ||
        (previous && item.visited_at > previous)) return false;
    seen.add(item.id.toLowerCase());
    previous = item.visited_at;
  }
  return legacy || data.next_after === null ||
    (data.visits.length === VISIT_LIMIT && data.next_after === data.visits.at(-1).id);
}
