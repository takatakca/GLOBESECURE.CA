import { categories, validIncident, validIncidentReference } from "./incidents.mjs";
import { exact, incidentTime } from "./incident-receipt.mjs";

export const incidentPageSize = 20;

export function incidentParams(params, category) {
  if (!params.size) return category === undefined ? { legacy: true } : null;
  if (category !== undefined && !categories.includes(category)) return null;
  for (const name of params.keys()) {
    if (!["shiftId", "after"].includes(name) || params.getAll(name).length !== 1) return null;
  }
  const shiftId = params.get("shiftId");
  const after = params.get("after");
  if (!validIncidentReference(shiftId) || (after !== null && !validIncidentReference(after))) return null;
  return category === undefined ? { shiftId, after } : { shiftId, after, category };
}

function anchors(shiftId, path) {
  if (!validIncidentReference(shiftId) || !Array.isArray(path)) return null;
  const seen = new Set();
  for (const id of path) {
    if (!validIncidentReference(id) || seen.has(id.toLowerCase())) return null;
    seen.add(id.toLowerCase());
  }
  return seen;
}

export function shiftJournalUrl(shiftId, path) {
  if (!anchors(shiftId, path)) return null;
  const params = new URLSearchParams({ shiftId });
  if (path.length) params.set("after", path.at(-1));
  return "/api/agent/incidents?" + params;
}

export function journalMatches(incident, draft) {
  return !!draft && incident.category === draft.category && incident.summary === draft.summary;
}

// Keep an attempt only for the same normalized draft on the same shift.
// Losing the browser tab deliberately drops this in-memory reference.
export function prepareIncident(draft, previous, makeId = () => crypto.randomUUID()) {
  if (previous?.attemptId && previous.shiftId === draft.shiftId && journalMatches(draft, previous)) return previous;
  return validIncident({ ...draft, attemptId: makeId() });
}

export function validShiftJournal(page, shiftId, path, category) {
  const seen = anchors(shiftId, path);
  const keys = ["shiftId", "after", "incidents", "next_after"];
  if (category !== undefined) {
    if (!categories.includes(category) || page?.category !== category) return false;
    keys.push("category");
  }
  if (!seen || !exact(page, keys) ||
      page.shiftId !== shiftId || page.after !== (path.at(-1) ?? null) ||
      !Array.isArray(page.incidents) || page.incidents.length > incidentPageSize) return false;
  let previous;
  for (const item of page.incidents) {
    if (!exact(item, ["id", "category", "summary", "created_at"]) || !validIncidentReference(item.id) ||
        seen.has(item.id.toLowerCase()) || !incidentTime(item.created_at)) return false;
    const draft = validIncident(item);
    // PostgreSQL can distinguish instants within the same JS millisecond.
    if (!draft || draft.summary !== item.summary || (category !== undefined && item.category !== category) ||
        (previous && item.created_at > previous)) return false;
    seen.add(item.id.toLowerCase());
    previous = item.created_at;
  }
  return page.next_after === null ||
    (page.incidents.length === incidentPageSize && page.next_after === page.incidents.at(-1).id);
}
