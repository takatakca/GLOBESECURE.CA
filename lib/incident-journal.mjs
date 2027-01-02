import { validAssignmentId as validUuid } from "./assignments.mjs";
import { categories } from "./incidents.mjs";

export const journalPageSize = 30;

const timeZone = "America/Toronto";
const calendar = new Intl.DateTimeFormat("fr-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit"
});
const timestamp = new Intl.DateTimeFormat("fr-CA", {
  timeZone, year: "numeric", month: "short", day: "numeric", hour: "2-digit",
  minute: "2-digit", second: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset"
});

export function validJournalDay(day) {
  return typeof day === "string" && /^(?!0000-)\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(utcTime(day + "T00:00:00Z"));
}

function localDay(time) {
  const parts = Object.fromEntries(calendar.formatToParts(time).map(part => [part.type, part.value]));
  return [parts.year.padStart(4, "0"), parts.month, parts.day].join("-");
}

export function journalTime(instant) {
  return timestamp.format(new Date(instant));
}

export function journalParams(params) {
  for (const key of params.keys()) {
    if (!["category", "day", "after"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const category = params.get("category");
  const day = params.get("day");
  const after = params.get("after");
  if (day !== null && !validJournalDay(day)) return null;
  if (category !== null && !categories.includes(category)) return null;
  if (after !== null && !validUuid(after)) return null;
  return { category, day, after };
}

export function journalPath({ category, day, path }) {
  const params = new URLSearchParams();
  if (category) params.set("category", category);
  if (day) params.set("day", day);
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
export function validIncidentRows(incidents, { category = "", day = "", path = [] } = {}) {
  if (!Array.isArray(incidents) || incidents.length > journalPageSize ||
      (day !== "" && !validJournalDay(day)) ||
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
    if (!Number.isFinite(time) || time > last || (day && localDay(time) !== day)) return false;
    last = time;
    seen.add(incident.id.toLowerCase());
  }
  return true;
}

export function validJournalPage(page, query) {
  if (!validIncidentRows(page?.incidents, query)) return false;
  // Require the selected date even on empty pages. Keep the original
  // response shape for readers that have not requested a particular day.
  if (Object.keys(page).length !== (query.day ? 3 : 2) ||
      (query.day && page.day !== query.day)) return false;
  return page.next_after === null ||
    (page.incidents.length === journalPageSize && page.next_after === page.incidents.at(-1).id);
}
