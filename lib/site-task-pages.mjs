import { validAssignmentId as validId } from "./assignments.mjs";

const sizes = { tasks: 100, assignments: 200 };

// Page 1 has no cursor. Every subsequent page also fetches its predecessor
// in the same statement, after role, organization and visibility filtering.
function windowFor(key, cursor) {
  const size = sizes[key];
  if (cursor === null) return { number: 1, after: null, offset: 0, limit: size + 1 };
  const parts = cursor.split(".");
  if (parts.length !== 2 || !/^[1-9]\d*$/.test(parts[0]) || !validId(parts[1])) return null;
  const number = Number(parts[0]);
  const offset = (number - 1) * size - 1;
  if (number < 2 || !Number.isSafeInteger(offset)) return null;
  return { number, after: parts[1].toLowerCase(), offset, limit: size + 2 };
}

export function parseSiteTaskPages(params, supervisor) {
  const pages = {};
  const keys = supervisor ? ["tasks", "assignments"] : ["tasks"];
  for (const key of params.keys()) {
    if (!keys.includes(key) || params.getAll(key).length !== 1) return null;
  }
  for (const key of keys) {
    pages[key] = windowFor(key, params.get(key));
    if (!pages[key]) return null;
  }
  return pages;
}

export function siteTaskPage(key, rows, page) {
  const size = sizes[key];
  if (page.after && (rows[0]?.id !== page.after || rows.length < 2)) return null;
  const start = page.after ? 1 : 0;
  const items = rows.slice(start, start + size);
  const more = rows.length > start + size;
  return {
    [key]: items,
    [key + "_page"]: page.number,
    [key + "_truncated"]: more,
    [key + "_next"]: more ? (page.number + 1) + "." + items.at(-1).id : null,
  };
}

export function validSiteTaskPage(data, key, path) {
  const rows = data?.[key];
  const size = sizes[key];
  if (!Array.isArray(rows) || rows.length > size || (path.length && !rows.length) ||
      data[key + "_page"] !== path.length + 1) return false;
  const seen = new Set(path.map(cursor => cursor.split(".")[1]));
  for (const row of rows) {
    if (!validId(row?.id) || seen.has(row.id)) return false;
    seen.add(row.id);
  }
  const more = data[key + "_truncated"];
  const next = data[key + "_next"];
  if (more === false) return next === null;
  return more === true && rows.length === size && next === (path.length + 2) + "." + rows.at(-1).id;
}
