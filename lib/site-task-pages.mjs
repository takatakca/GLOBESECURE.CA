import { validAssignmentId as validId } from "./assignments.mjs";

const sizes = { tasks: 100, assignments: 200 };
const supervisorFilters = ["open", "overdue", "completed", "inactive"];
const agentFilters = ["pending", "acknowledged", "late", "done"];

export function allowedTaskFilter(filter, supervisor) {
  return filter === undefined || (supervisor ? supervisorFilters : agentFilters).includes(filter);
}

export function validTaskFilter(data, filter) {
  if (!data || typeof data !== "object") return false;
  if (filter === undefined) return !Object.hasOwn(data, "tasks_filter");
  return (agentFilters.includes(filter) || supervisorFilters.includes(filter)) &&
    Object.hasOwn(data, "tasks_filter") && data.tasks_filter === filter;
}

function prefix(filter) {
  return filter === undefined ? "" : filter + ":";
}

// Page 1 has no cursor. Every subsequent page also fetches its predecessor
// in the same statement, after role, organization and visibility filtering.
function windowFor(key, cursor, filter) {
  const size = sizes[key];
  if (cursor === null) return { number: 1, after: null, offset: 0, limit: size + 1 };
  const scope = prefix(filter);
  if (typeof cursor !== "string" || !cursor.startsWith(scope)) return null;
  const parts = cursor.slice(scope.length).split(".");
  if (parts.length !== 2 || !/^[1-9]\d*$/.test(parts[0]) || !validId(parts[1])) return null;
  const number = Number(parts[0]);
  const offset = (number - 1) * size - 1;
  if (number < 2 || !Number.isSafeInteger(offset)) return null;
  return { number, after: parts[1].toLowerCase(), offset, limit: size + 2 };
}

export function parseSiteTaskPages(params, supervisor) {
  const pages = {};
  const keys = supervisor ? ["tasks", "assignments"] : ["tasks"];
  const viewKey = supervisor ? "filter" : "work";
  for (const key of params.keys()) {
    if (key === viewKey && params.getAll(key).length === 1) continue;
    if (!keys.includes(key) || params.getAll(key).length !== 1) return null;
  }
  const filter = params.get(viewKey) ?? undefined;
  if (!allowedTaskFilter(filter, supervisor)) return null;
  for (const key of keys) {
    pages[key] = windowFor(key, params.get(key), key === "tasks" ? filter : undefined);
    if (!pages[key]) return null;
  }
  if (filter !== undefined) pages.tasks.filter = filter;
  return pages;
}

export function siteTaskPage(key, rows, page) {
  const size = sizes[key];
  if (page.after && (rows[0]?.id !== page.after || rows.length < 2)) return null;
  const start = page.after ? 1 : 0;
  const items = rows.slice(start, start + size);
  const more = rows.length > start + size;
  const filter = key === "tasks" ? page.filter : undefined;
  return {
    ...(filter === undefined ? {} : { tasks_filter: filter }),
    [key]: items,
    [key + "_page"]: page.number,
    [key + "_truncated"]: more,
    [key + "_next"]: more ? prefix(filter) + (page.number + 1) + "." + items.at(-1).id : null,
  };
}

export function validSiteTaskPage(data, key, path, filter) {
  if (!Array.isArray(path) || (key === "tasks" ? !validTaskFilter(data, filter) : filter !== undefined)) return false;
  const rows = data?.[key];
  const size = sizes[key];
  if (!Array.isArray(rows) || rows.length > size || (path.length && !rows.length) ||
      data[key + "_page"] !== path.length + 1) return false;
  const seen = new Set();
  for (const [index, cursor] of path.entries()) {
    const anchor = windowFor(key, cursor, filter);
    if (anchor?.number !== index + 2 || seen.has(anchor.after)) return false;
    seen.add(anchor.after);
  }
  for (const row of rows) {
    if (!validId(row?.id) || seen.has(row.id.toLowerCase())) return false;
    seen.add(row.id.toLowerCase());
  }
  const more = data[key + "_truncated"];
  const next = data[key + "_next"];
  if (more === false) return next === null;
  return more === true && rows.length === size && next === prefix(filter) + (path.length + 2) + "." + rows.at(-1).id;
}
