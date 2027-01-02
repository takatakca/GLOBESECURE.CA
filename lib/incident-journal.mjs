import { validAssignmentId as validUuid } from "./assignments.mjs";
import { categories, validIncident } from "./incidents.mjs";

export const journalPageSize = 30;

export function journalParams(params) {
  for (const key of params.keys()) {
    if (!["category", "after"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const category = params.get("category");
  const after = params.get("after");
  if (category !== null && !categories.includes(category)) return null;
  if (after !== null && !validUuid(after)) return null;
  return { category, after };
}

export function journalPath({ category, path }) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (path.length) params.set("after", path.at(-1));
  return "/api/supervision/incidents" + (params.size ? "?" + params : "");
}

export function validJournalPage(page, { category, path }) {
  if (!Array.isArray(page?.incidents) || page.incidents.length > journalPageSize) return false;
  const seen = new Set(path);
  let last = Infinity;
  for (const incident of page.incidents) {
    if (!validUuid(incident?.id) || seen.has(incident.id) || !validIncident(incident) ||
        (category && category !== incident.category) || typeof incident.created_at !== "string") return false;
    const time = Date.parse(incident.created_at);
    if (!Number.isFinite(time) || time > last) return false;
    last = time;
    seen.add(incident.id);
  }
  return page.next_after === null ||
    (page.incidents.length === journalPageSize && page.next_after === page.incidents.at(-1).id);
}
