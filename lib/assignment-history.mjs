import { validAssignmentId } from "./assignments.mjs";
import { validAssignmentRevision } from "./reschedule.mjs";

export const historyPageSize = 100;

export async function fetchAssignmentHistory(id, query, signal, request = fetch) {
  if (signal.aborted) return null;
  const params = new URLSearchParams({ id, page: String(query.page) });
  if (query.revision !== null) params.set("revision", query.revision);
  if (!historyParams(params)) return null;
  const response = await request("/api/supervision/assignments/history?" + params, {
    signal, cache: "no-store", mode: "same-origin", credentials: "same-origin", redirect: "error",
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 401 || response.status === 403) return { denied: true };
  if (response.status === 404) return { missing: true };
  if (response.status === 409) return { stale: true };
  if (response.status !== 200) return null;
  const data = await response.json();
  return !signal.aborted && validHistoryPage(data, query) ? { data } : null;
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
  if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(Number(raw) * historyPageSize)) return null;
  if (revision !== null && !validAssignmentRevision(revision)) return null;
  if (Number(raw) > 1 && revision === null) return null;
  return { id, page: Number(raw), revision, legacy: false };
}

export function validHistoryPage(data, query) {
  if (data?.page !== query.page || !validAssignmentRevision(data?.revision) ||
      (query.revision !== null && data.revision !== query.revision) ||
      !Array.isArray(data.events) || data.events.length > historyPageSize) return false;
  const remaining = BigInt(data.revision) - BigInt((query.page - 1) * historyPageSize);
  const expected = remaining > historyPageSize ? historyPageSize : Math.max(0, Number(remaining));
  return data.events.length === expected && data.has_more === (remaining > historyPageSize) &&
    data.events.every(event => typeof event?.actor_sub === "string" &&
      typeof event.changed_at === "string" && Number.isFinite(Date.parse(event.changed_at)) &&
      [event.previous_values, event.current_values].every(value =>
        ["title", "agentSub", "siteLabel"].every(key => typeof value?.[key] === "string") &&
        ["startsAt", "endsAt"].every(key => typeof value[key] === "string" && Number.isFinite(Date.parse(value[key])))));
}
