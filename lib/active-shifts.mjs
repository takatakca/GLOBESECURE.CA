import { validAssignmentId as validUuid } from "./assignments.mjs";
import { visibleReading } from "./supervision-reading.mjs";
import { validIncidentRows } from "./incident-journal.mjs";

export const activeShiftPageSize = 200;

export function activeShiftParams(params) {
  for (const key of params.keys()) {
    if (key !== "after" || params.getAll(key).length !== 1) return null;
  }
  const after = params.get("after");
  return after === null || validUuid(after) ? { after } : null;
}

// Discard a malformed page as a whole. The browser only retains the
// display representation of a reading, never the raw coordinates.
export function activeShiftSnapshot(body, path) {
  if (!Array.isArray(body?.shifts) || body.shifts.length > activeShiftPageSize ||
      Object.keys(body).length !== 4 || !validIncidentRows(body.incidents) ||
      typeof body.checkedAt !== "string" || !Number.isFinite(Date.parse(body.checkedAt))) return null;
  if (body.next_after !== null &&
      (body.shifts.length !== activeShiftPageSize || body.next_after !== body.shifts.at(-1)?.id)) return null;
  const seen = new Set(path);
  const shifts = [];
  let previous = Infinity;
  for (const row of body.shifts) {
    if (!validUuid(row?.id) || seen.has(row.id) || typeof row.agent_sub !== "string" || !row.agent_sub ||
        typeof row.started_at !== "string") return null;
    const time = Date.parse(row.started_at);
    if (!Number.isFinite(time) || time > previous) return null;
    previous = time;
    seen.add(row.id);
    shifts.push({
      id: row.id, agent: row.agent_sub.slice(0, 12), started: row.started_at,
      reading: visibleReading(row, body.checkedAt)
    });
  }
  return { shifts, incidents: body.incidents, checkedAt: body.checkedAt, next: body.next_after };
}
