import { categories } from "./incidents.mjs";
import { reportTimestamp, validReportId } from "./reports.mjs";

export const PAGE_SIZE = 30;

export function pendingCursor(params) {
  if (!params.size) return null;
  const value = params.get("cursor");
  return params.size === 1 && validReportId(value) ? value.toLowerCase() : false;
}

export function pendingPage(rows, cursor = null) {
  const incidents = rows.slice(0, PAGE_SIZE).map(({ id, category, created_at, summary }) =>
    ({ id, category, created_at, summary }));
  return { cursor: cursor?.toLowerCase() ?? null, incidents, nextCursor: rows.length > PAGE_SIZE ? incidents.at(-1).id : null };
}

export function validPendingPage(page, cursor) {
  if (cursor !== null && !validReportId(cursor)) return false;
  const expected = cursor?.toLowerCase() ?? null;
  const rows = page?.incidents;
  if (!Array.isArray(rows) || rows.length > PAGE_SIZE || page.cursor !== expected ||
      Array.isArray(page) || Object.keys(page).length !== 3) return false;
  const seen = new Set([expected]);
  let previous = null;
  for (const item of rows) {
    if (!validReportId(item?.id) || seen.has(item.id.toLowerCase()) || Object.keys(item).length !== 4 ||
        !categories.includes(item.category) || !reportTimestamp(item.created_at) ||
        typeof item.summary !== "string" || !item.summary.trim() || item.summary.length > 8000 ||
        /[\u0000\p{Cs}]/u.test(item.summary)) return false;
    const length = [...item.summary].length;
    if (length < 20 || length > 4000) return false;
    // The database orders by microseconds before UUID. Millisecond ties in
    // JSON must keep the database order, even if the UUIDs appear ascending.
    if (previous && item.created_at > previous) return false;
    previous = item.created_at;
    seen.add(item.id.toLowerCase());
  }
  return page.nextCursor === null || (rows.length === PAGE_SIZE && page.nextCursor === rows.at(-1).id);
}
