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

export function validAssignmentVersion(token) {
  return typeof token === "string" && /^(0|[1-9]\d{0,18})$/.test(token) &&
    (token.length < 19 || token <= "9223372036854775807");
}

export const assignmentKey = item => item.id + ":" + item.assignment_version;

// The directory lists only current assignments. An inactive historical
// instruction must never be presented as part of a replacement shift.
export function validTaskScope(scope, filter) {
  if (typeof scope !== "string" || scope.length > 56 || !allowedTaskFilter(filter, true) || filter === "inactive") return false;
  const parts = scope.split(":");
  return parts.length === 2 && validId(parts[0]) && parts[0] === parts[0].toLowerCase() && validAssignmentVersion(parts[1]);
}

function prefix(filter, scope) {
  return (scope === undefined ? "" : scope + ":") + (filter === undefined ? "" : filter + ":");
}

// Page 1 has no cursor. Every subsequent page also fetches its predecessor
// in the same statement, after role, organization and visibility filtering.
function windowFor(key, cursor, filter, scope) {
  const size = sizes[key];
  if (cursor === null) return { number: 1, after: null, offset: 0, limit: size + 1 };
  const expected = prefix(filter, scope);
  if (typeof cursor !== "string" || !cursor.startsWith(expected)) return null;
  const parts = cursor.slice(expected.length).split(".");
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
    if ((key === viewKey || (supervisor && key === "assignment")) && params.getAll(key).length === 1) continue;
    if (!keys.includes(key) || params.getAll(key).length !== 1) return null;
  }
  const filter = params.get(viewKey) ?? undefined;
  const scope = params.get("assignment") ?? undefined;
  if (scope !== undefined && (!supervisor || !validTaskScope(scope, filter))) return null;
  if (!allowedTaskFilter(filter, supervisor)) return null;
  for (const key of keys) {
    pages[key] = key === "tasks" ? windowFor(key, params.get(key), filter, scope) : windowFor(key, params.get(key));
    if (!pages[key]) return null;
  }
  if (filter !== undefined) pages.tasks.filter = filter;
  if (scope !== undefined) pages.tasks.scope = scope;
  return pages;
}

// A total includes every matching row, but never counts a boundary twice.
// Compute the range from the requested page, including a short final page.
export function siteTaskRange(data, key) {
  const size = sizes[key];
  const number = data?.[key + "_page"];
  const total = data?.[key + "_total"];
  const rows = data?.[key];
  if (!Number.isSafeInteger(size) || !Number.isSafeInteger(number) || number < 1 ||
      !Number.isSafeInteger(total) || total < 0 || !Array.isArray(rows)) return null;
  const offset = (number - 1) * size;
  if (number > 1 && offset >= total) return null;
  const remaining = total - offset;
  if (rows.length !== Math.min(size, remaining) || data[key + "_truncated"] !== (remaining > size)) return null;
  return { first: total ? offset + 1 : 0, last: offset + rows.length, total, pages: Math.ceil(total / size) };
}

export function siteTaskSummary(data, key) {
  const range = siteTaskRange(data, key);
  if (!range) return "";
  const { first, last, total, pages } = range;
  const noun = key === "tasks" ? "tâche" : "affectation";
  const count = total.toLocaleString("fr-CA") + " " + noun + (total > 1 ? "s" : "");
  if (pages <= 1) return count;
  const from = first.toLocaleString("fr-CA");
  const interval = first === last ? from : from + " à " + last.toLocaleString("fr-CA");
  return interval + " sur " + count;
}

export function siteTaskPage(key, rows, page, total) {
  const size = sizes[key];
  if (page.after && (rows[0]?.id !== page.after || rows.length < 2)) return null;
  const start = page.after ? 1 : 0;
  if (rows.length > size + start + 1) return null;
  const items = rows.slice(start, start + size);
  const more = rows.length > start + size;
  const filter = key === "tasks" ? page.filter : undefined;
  const scope = key === "tasks" ? page.scope : undefined;
  const data = {
    ...(filter === undefined ? {} : { tasks_filter: filter }),
    ...(scope === undefined ? {} : { tasks_scope: scope }),
    [key]: items,
    [key + "_total"]: total,
    [key + "_page"]: page.number,
    [key + "_truncated"]: more,
    [key + "_next"]: more ? prefix(filter, scope) + (page.number + 1) + "." + items.at(-1).id : null,
  };
  return siteTaskRange(data, key) ? data : null;
}

export function validSiteTaskPage(data, key, path, filter, scope) {
  if (!Array.isArray(path)) return false;
  if (key === "tasks") {
    if (!validTaskFilter(data, filter)) return false;
    if (scope === undefined ? Object.hasOwn(data, "tasks_scope") :
      !validTaskScope(scope, filter) || !Object.hasOwn(data, "tasks_scope") || data.tasks_scope !== scope) return false;
  } else if (filter !== undefined || scope !== undefined) return false;
  const rows = data?.[key];
  const size = sizes[key];
  if (!siteTaskRange(data, key) || data[key + "_page"] !== path.length + 1) return false;
  const seen = new Set();
  for (const [index, cursor] of path.entries()) {
    const anchor = windowFor(key, cursor, filter, scope);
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
  return more === true && rows.length === size && next === prefix(filter, scope) + (path.length + 2) + "." + rows.at(-1).id;
}
