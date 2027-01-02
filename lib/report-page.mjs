export const archivePageSize = 100;

export function isArchiveId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function publishedAt(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

// Match char_length in migration 004, including supplementary characters.
function validText(value, min, max) {
  if (typeof value !== "string" || value.length > 2 * max || /[\u0000\p{Cs}]/u.test(value)) return false;
  const length = [...value].length;
  return length >= min && length <= max;
}

function hasOnly(value, keys) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

// Keep a malformed page out of state altogether. A cursor must advance
// beyond each previous boundary and point to the last row of a full page.
export function validReportPage(data, path) {
  if (!hasOnly(data, ["reports", "next_after"]) || !Array.isArray(data.reports) ||
      data.reports.length > archivePageSize || !Array.isArray(path) || path[0] !== null) return false;
  const seen = new Set();
  for (const cursor of path.slice(1)) {
    if (!isArchiveId(cursor) || seen.has(cursor.toLowerCase())) return false;
    seen.add(cursor.toLowerCase());
  }
  for (const item of data.reports) {
    if (!hasOnly(item, ["id", "title", "body", "published_at"]) ||
        !isArchiveId(item.id) || seen.has(item.id.toLowerCase()) ||
        !publishedAt(item.published_at) || !validText(item.title, 5, 140) ||
        !validText(item.body, 40, 5000)) return false;
    seen.add(item.id.toLowerCase());
  }
  return data.next_after === null ||
    (data.reports.length === archivePageSize && data.next_after === data.reports.at(-1).id);
}
