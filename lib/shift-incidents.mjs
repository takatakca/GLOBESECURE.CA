import { validIncident, validIncidentReference } from "./incidents.mjs";

export const incidentPageSize = 20;

export function incidentParams(params) {
  if (!params.size) return { legacy: true };
  for (const name of params.keys()) {
    if (!["shiftId", "after"].includes(name) || params.getAll(name).length !== 1) return null;
  }
  const shiftId = params.get("shiftId");
  const after = params.get("after");
  if (!validIncidentReference(shiftId) || (after !== null && !validIncidentReference(after))) return null;
  return { shiftId, after };
}

export function shiftJournalUrl(shiftId, path) {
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

export function confirmedIncident(result) {
  return result?.ok === true && validIncidentReference(result.incident?.id) &&
    typeof result.incident.created_at === "string" && Number.isFinite(Date.parse(result.incident.created_at));
}

export function validShiftJournal(page, path) {
  if (!Array.isArray(page?.incidents) || page.incidents.length > incidentPageSize) return false;
  const seen = new Set(path);
  for (const item of page.incidents) {
    if (!validIncidentReference(item?.id) || seen.has(item.id) || !validIncident(item) ||
        typeof item.created_at !== "string" || !Number.isFinite(Date.parse(item.created_at))) return false;
    seen.add(item.id);
  }
  return page.next_after === null ||
    (page.incidents.length === incidentPageSize && page.next_after === page.incidents.at(-1).id);
}
