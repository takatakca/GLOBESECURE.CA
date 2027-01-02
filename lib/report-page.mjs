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

function publication(row, withBody) {
  const keys = withBody ? ["id", "title", "body", "published_at"] : ["id", "title", "published_at"];
  return hasOnly(row, keys) && isArchiveId(row.id) && publishedAt(row.published_at) &&
    validText(row.title, 5, 140) && (!withBody || validText(row.body, 40, 5000));
}

export function validReportTitle(row) {
  return publication(row, false);
}

export function matchesReportDocument(data, selected) {
  return validReportTitle(selected) && hasOnly(data, ["report"]) && publication(data.report, true) &&
    data.report.id === selected.id && data.report.title === selected.title &&
    data.report.published_at === selected.published_at;
}

export function validReportIndex(data, path) {
  return validPage(data, path, false);
}

export function validReportPage(data, path) {
  return validPage(data, path, true);
}

function reportBoundaries(path) {
  if (!Array.isArray(path) || path[0] !== null) return null;
  const seen = new Set();
  for (const cursor of path.slice(1)) {
    if (!isArchiveId(cursor) || seen.has(cursor.toLowerCase())) return null;
    seen.add(cursor.toLowerCase());
  }
  return seen;
}

export function validReportPath(path) {
  return reportBoundaries(path) !== null;
}

// Keep a malformed page out of state altogether. A cursor must advance
// beyond each previous boundary and point to the last row of a full page.
function validPage(data, path, withBody) {
  if (!hasOnly(data, ["reports", "next_after"]) || !Array.isArray(data.reports) ||
      data.reports.length > archivePageSize) return false;
  const seen = reportBoundaries(path);
  if (!seen) return false;
  for (const item of data.reports) {
    if (!publication(item, withBody) || seen.has(item.id.toLowerCase())) return false;
    seen.add(item.id.toLowerCase());
  }
  return data.next_after === null ||
    (data.reports.length === archivePageSize && data.next_after === data.reports.at(-1).id);
}
