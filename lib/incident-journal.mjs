import { validAssignmentId as validUuid } from "./assignments.mjs";
import { categories } from "./incidents.mjs";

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

function validSummary(text) {
  // Match PostgreSQL char_length, including characters outside the BMP.
  if (typeof text !== "string" || text.length > 8000 || text !== text.trim() ||
      text.includes("\0") || /[\uD800-\uDFFF]/u.test(text)) return false;
  const size = Array.from(text).length;
  return size >= 20 && size <= 4000;
}

function utcTime(value) {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN;
  const canonical = value.length === 20 ? value.slice(0, -1) + ".000Z" : value;
  const time = Date.parse(canonical);
  return Number.isFinite(time) && new Date(time).toISOString() === canonical ? time : NaN;
}

// Both supervisor views use the same four-field projection. Refuse the
// entire result before retaining any of it if the response shape changes.
export function validIncidentRows(incidents, { category = "", path = [] } = {}) {
  if (!Array.isArray(incidents) || incidents.length > journalPageSize ||
      (category !== "" && !categories.includes(category)) || !Array.isArray(path)) return false;
  const seen = new Set();
  for (const id of path) {
    if (!validUuid(id) || seen.has(id.toLowerCase())) return false;
    seen.add(id.toLowerCase());
  }
  let last = Infinity;
  for (const incident of incidents) {
    if (!validUuid(incident?.id) || seen.has(incident.id.toLowerCase()) ||
        Object.keys(incident).length !== 4 || !categories.includes(incident.category) ||
        (category && category !== incident.category) || !validSummary(incident.summary)) return false;
    const time = utcTime(incident.created_at);
    if (!Number.isFinite(time) || time > last) return false;
    last = time;
    seen.add(incident.id.toLowerCase());
  }
  return true;
}

export function validJournalPage(page, query) {
  if (!validIncidentRows(page?.incidents, query) || Object.keys(page).length !== 2) return false;
  return page.next_after === null ||
    (page.incidents.length === journalPageSize && page.next_after === page.incidents.at(-1).id);
}
