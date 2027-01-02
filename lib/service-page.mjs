import { requestId, requestService } from "./client-requests.mjs";
import { serviceDay, validServiceDay } from "./service-day.mjs";
import { exact, instant, jsonResponse, wholeResponse, withServiceDeadline } from "./service-transport.mjs";

const client = "/api/client/requests";
const supervisor = "/api/supervision/requests";
const statuses = new Set(["submitted", "acknowledged", "closed"]);
const fields = ["id", "service", "title", "description", "status", "created_at", "updated_at",
  "acknowledged_at", "closed_at"];
const supervisorFields = [...fields, "author_sub"];

// Imported text is limited in PostgreSQL characters, not JS code units.
function bounded(value, min, max) {
  if (typeof value !== "string" || value.length > max * 2) return false;
  return Array.from(value).length <= max && Array.from(value.trim()).length >= min;
}

function validQuery(endpoint, query) {
  if (endpoint !== client && endpoint !== supervisor) return false;
  if (query?.status !== "" && !statuses.has(query?.status)) return false;
  if (query.service !== undefined && query.service !== "" && !requestService(query.service)) return false;
  if (query.day !== undefined && query.day !== "" && !validServiceDay(query.day)) return false;
  const path = query.path;
  if (!Array.isArray(path) || path[0] !== null) return false;
  const seen = new Set();
  for (const id of path.slice(1)) {
    if (!requestId(id) || seen.has(id.toLowerCase())) return false;
    seen.add(id.toLowerCase());
  }
  return true;
}

// Match the projection of serviceQueueResponse(timeline=1) before rendering
// anything. A stale or malformed page cannot supply a cursor or an action.
export function validServicePage(page, endpoint, query) {
  if (!validQuery(endpoint, query) || !exact(page, ["requests", "next_after"])) return false;
  const reviewing = endpoint === supervisor;
  const limit = reviewing ? 200 : 100;
  const rows = page.requests;
  if (!Array.isArray(rows) || rows.length > limit) return false;
  const seen = new Set(query.path.slice(1).map(id => id.toLowerCase()));
  let previous = null;
  for (const row of rows) {
    if (!exact(row, reviewing ? supervisorFields : fields) ||
        (reviewing && (typeof row.author_sub !== "string" || !row.author_sub.trim())) ||
        !requestId(row.id) || seen.has(row.id.toLowerCase()) || !requestService(row.service) ||
        (query.service && row.service !== query.service) ||
        !bounded(row.title, 5, 140) || !bounded(row.description, 30, 3000) ||
        !statuses.has(row.status) || (query.status && row.status !== query.status) ||
        !instant(row.created_at) || !instant(row.updated_at) ||
        (query.day && serviceDay(row.created_at) !== query.day) ||
        (previous && row.created_at > previous)) return false;
    // Historical transitions may have no recorded date.
    if (row.acknowledged_at !== null && (row.status === "submitted" || !instant(row.acknowledged_at))) return false;
    if (row.closed_at !== null && (row.status !== "closed" || !instant(row.closed_at))) return false;
    seen.add(row.id.toLowerCase());
    previous = row.created_at;
  }
  return page.next_after === null || (rows.length === limit && page.next_after === rows.at(-1).id);
}

export function canActOnServicePage(query, current) {
  return !!current?.page && !current.error && current.query === query && !current.signal?.aborted;
}

export function canPrepareAnother(query, current) {
  return canActOnServicePage(query, current) && query.status === "" &&
    (query.service === undefined || query.service === "") &&
    (query.day === undefined || query.day === "") && query.path.length === 1;
}

const unavailable = () => ({ error: "Impossible de charger les demandes. Actualisez la liste." });

async function readPage(endpoint, query, request, signal) {
  const params = new URLSearchParams({ timeline: "1" });
  if (query.status) params.set("status", query.status);
  if (query.service) params.set("service", query.service);
  if (query.day) params.set("day", query.day);
  const after = query.path.at(-1);
  if (after) params.set("after", after);
  const response = await request(endpoint + "?" + params, {
    method: "GET", credentials: "same-origin", mode: "same-origin", redirect: "error", cache: "no-store", signal
  });
  if (signal.aborted) return null;
  if (response.redirected) return unavailable();
  if (response.status === 404 && after && wholeResponse(response)) {
    return { expired: true, error: "Cette page n’est plus disponible. Revenez à la première page." };
  }
  if (response.status === 401 || response.status === 403) return { denied: true, error: "Accès aux demandes refusé." };
  if (response.status !== 200 || !jsonResponse(response)) return unavailable();
  const page = await response.json();
  if (signal.aborted) return null;
  return validServicePage(page, endpoint, query) ? { page } : unavailable();
}

// Null means the caller switched pages or unmounted. A deadline is visible
// and recoverable even if the transport ignores abort during body parsing.
export async function loadServicePage(endpoint, query, { request = fetch, clock = globalThis, signal } = {}) {
  if (signal?.aborted) return null;
  if (!validQuery(endpoint, query)) return unavailable();
  try {
    return await withServiceDeadline(active => readPage(endpoint, query, request, active), 30000,
      { signal, clock }, { error: "La liste tarde à répondre. Actualisez-la avant de réessayer." });
  } catch {
    return unavailable();
  }
}
