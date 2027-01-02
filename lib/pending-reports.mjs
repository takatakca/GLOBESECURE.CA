import { categories } from "./incidents.mjs";
import { reportTimestamp, validReportId } from "./reports.mjs";

export const PAGE_SIZE = 30;

const montreal = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit"
});

function localDay(timestamp) {
  const values = Object.fromEntries(montreal.formatToParts(new Date(timestamp)).map(part => [part.type, part.value]));
  return [values.year.padStart(4, "0"), values.month, values.day].join("-");
}

function validDay(day) {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || day.startsWith("0000")) return false;
  return reportTimestamp(day + "T00:00:00.000Z");
}

export function pendingQuery(params) {
  for (const key of params.keys()) {
    if (!["cursor", "category", "day"].includes(key) || params.getAll(key).length !== 1) return null;
  }
  const cursor = params.get("cursor");
  const day = params.get("day");
  const category = params.get("category");
  if ((cursor !== null && !validReportId(cursor)) || (day !== null && !validDay(day)) ||
      (category !== null && !categories.includes(category))) return null;
  return { cursor: cursor?.toLowerCase() ?? null, day, category };
}

export function pendingPage(rows, cursor = null, { day = null, category = null } = {}) {
  const incidents = rows.slice(0, PAGE_SIZE).map(({ id, category, created_at, summary }) =>
    ({ id, category, created_at, summary }));
  return { cursor: cursor?.toLowerCase() ?? null, day, category, incidents,
    nextCursor: rows.length > PAGE_SIZE ? incidents.at(-1).id : null };
}

export function validPendingPage(page, cursor, { day = null, category = null } = {}) {
  if (cursor !== null && !validReportId(cursor)) return false;
  if ((day !== null && !validDay(day)) || (category !== null && !categories.includes(category))) return false;
  const expected = cursor?.toLowerCase() ?? null;
  const rows = page?.incidents;
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE || page.cursor !== expected ||
      page.day !== day || page.category !== category || Array.isArray(page) || Object.keys(page).length !== 5) return false;
  const seen = new Set([expected]);
  let previous = null;
  for (const item of rows) {
    if (!validReportId(item?.id) || seen.has(item.id.toLowerCase()) || Object.keys(item).length !== 4 ||
        !categories.includes(item.category) || !reportTimestamp(item.created_at) ||
        typeof item.summary !== "string" || !item.summary.trim() || item.summary.length > 8000 ||
        /[\u0000\p{Cs}]/u.test(item.summary)) return false;
    const length = [...item.summary].length;
    if (length < 20 || length > 4000) return false;
    if ((category && category !== item.category) || (day && localDay(item.created_at) !== day)) return false;
    // The database orders by microseconds before UUID. Millisecond ties in
    // JSON must keep the database order, even if the UUIDs appear ascending.
    if (previous && item.created_at > previous) return false;
    previous = item.created_at;
    seen.add(item.id.toLowerCase());
  }
  return page.nextCursor === null || (rows.length === PAGE_SIZE && page.nextCursor === rows.at(-1).id);
}
