import { assignmentResponseTime, MAX_SHIFT_HOURS, validAssignmentId } from "./assignments.mjs";
import { validAssignmentRevision } from "./reschedule.mjs";
import { validSiteId } from "./sites.mjs";

export const historyPageSize = 100;

export async function fetchAssignmentHistory(id, query, signal, request = fetch) {
  if (signal.aborted || !validAssignmentId(id) || !validHistoryQuery(query)) return null;
  const params = new URLSearchParams({ id, page: String(query.page) });
  if (query.revision !== null) params.set("revision", query.revision);
  const response = await request("/api/supervision/assignments/history?" + params, {
    signal, cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error",
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 401 || response.status === 403) return { denied: true };
  if (response.status === 404) return { missing: true };
  if (response.status === 409) return { stale: true };
  if (response.status !== 200) return null;
  const data = await response.json();
  return !signal.aborted && validHistoryPage(data, { ...query, id }) ? { data } : null;
}

function validHistoryQuery(query) {
  if (!query || !Number.isSafeInteger(query.page) || query.page < 1 ||
      !Number.isSafeInteger(query.page * historyPageSize)) return false;
  if (query.minimumRevision !== undefined && !validAssignmentRevision(query.minimumRevision)) return false;
  return query.revision === null ? query.page === 1 : validAssignmentRevision(query.revision);
}

export function historyParams(params) {
  for (const name of params.keys()) {
    if (!["id", "page", "revision"].includes(name) || params.getAll(name).length !== 1) return null;
  }
  const id = params.get("id");
  const raw = params.get("page");
  const revision = params.get("revision");
  if (!validAssignmentId(id)) return null;
  if (raw === null) return revision === null ? { id, page: 1, revision, legacy: true } : null;
  const query = { id, page: Number(raw), revision, legacy: false };
  return /^[1-9][0-9]*$/.test(raw) && validHistoryQuery(query) ? query : null;
}

function exact(row, keys) {
  return row !== null && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
}

function historyInstant(value) {
  // Older snapshots can omit the zero millisecond part.
  if (typeof value === "string" && value.length === 20 && value.endsWith("Z")) {
    return assignmentResponseTime(value.slice(0, -1) + ".000Z");
  }
  return assignmentResponseTime(value);
}

function text(value, min, max) {
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
}

const snapshotKeys = ["title", "agentSub", "siteLabel", "startsAt", "endsAt"];

function validSnapshot(value) {
  if (!value) return false;
  const linked = Object.hasOwn(value, "siteId");
  if (!exact(value, linked ? [...snapshotKeys, "siteId"] : snapshotKeys) ||
      (linked && value.siteId !== null && !validSiteId(value.siteId)) ||
      !text(value.title, 5, 140) || !text(value.agentSub, 1, 200) || !text(value.siteLabel, 3, 180)) return false;
  const duration = historyInstant(value.endsAt) - historyInstant(value.startsAt);
  return duration > 0 && duration <= MAX_SHIFT_HOURS * 3600000;
}

export function validHistoryPage(data, query) {
  if (!validHistoryQuery(query) || !validAssignmentId(query.id) ||
      !exact(data, ["assignment_id", "page", "revision", "events", "has_more"]) ||
      data.assignment_id !== query.id.toLowerCase() || data.page !== query.page ||
      !validAssignmentRevision(data.revision) || BigInt(data.revision) < BigInt(query.minimumRevision ?? "0") ||
      (query.revision !== null && data.revision !== query.revision) ||
      !Array.isArray(data.events) || data.events.length > historyPageSize) return false;
  const remaining = BigInt(data.revision) - BigInt((query.page - 1) * historyPageSize);
  if (query.page > 1 && remaining <= 0n) return false;
  const expected = remaining > historyPageSize ? historyPageSize : Number(remaining);
  if (data.events.length !== expected || data.has_more !== (remaining > historyPageSize)) return false;
  let previous = Infinity;
  for (const event of data.events) {
    if (!exact(event, ["actor_sub", "changed_at", "previous_values", "current_values"]) ||
        !text(event.actor_sub, 1, 200) ||
        !validSnapshot(event.previous_values) || !validSnapshot(event.current_values)) return false;
    const time = historyInstant(event.changed_at);
    // SQL breaks ties with the private sequence, including sub-ms ties.
    if (!Number.isFinite(time) || time > previous) return false;
    previous = time;
  }
  return true;
}
