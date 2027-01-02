import { validCheckpointVersion } from "./checkpoint-version.mjs";
import { validSiteId as validId } from "./sites.mjs";
import { withPatrolDeadline } from "./patrol-deadline.mjs";
import { validPatrolResponse } from "./patrol-response.mjs";

export const CHECKPOINT_PAGE_SIZE = 200;
const fields = ["id", "site_id", "site_name", "site_active", "label", "active", "created_at", "version"];

export function exact(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

export function validName(value, max) {
  return typeof value === "string" && value.length >= 3 && value.length <= max &&
    value.trim() === value && !/[\r\n\t]/.test(value);
}

function validScope(scope) {
  return validId(scope?.siteId) && validName(scope.siteName, 140) &&
    Array.isArray(scope.seenIds) && scope.seenIds.every(validId);
}

export function validInstant(value) {
  return typeof value === "string" && value.length === 24 && !value.startsWith("0000") &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

// Both point views omit visit data. The maintenance view also lists
// suspended sites and checkpoints so they can be identified correctly.
export function validCheckpointPage(data, seenIds, before) {
  if (!Array.isArray(seenIds) || !seenIds.every(validId) ||
      !exact(data, ["checkpoints", "visits", "next_after"]) ||
      !Array.isArray(data.visits) || data.visits.length !== 0 ||
      !Array.isArray(data.checkpoints) || data.checkpoints.length > CHECKPOINT_PAGE_SIZE ||
      (seenIds.length && !data.checkpoints.length)) return false;
  const seen = new Set(seenIds.map(id => id.toLowerCase()));
  if (seen.size !== seenIds.length) return false;
  let previous = before;
  if (previous !== undefined && !validInstant(previous)) return false;
  for (const point of data.checkpoints) {
    if (!exact(point, fields) || !validId(point.id) || seen.has(point.id.toLowerCase()) ||
        !validId(point.site_id) || !validName(point.site_name, 140) ||
        typeof point.site_active !== "boolean" || typeof point.active !== "boolean" || !validName(point.label, 120) ||
        !validCheckpointVersion(point.version) || !validInstant(point.created_at) ||
        (previous && point.created_at > previous)) return false;
    // PostgreSQL orders by microseconds. Two equal millisecond timestamps
    // in the JSON need not be in UUID order.
    previous = point.created_at;
    seen.add(point.id.toLowerCase());
  }
  return data.next_after === null || (data.checkpoints.length === CHECKPOINT_PAGE_SIZE &&
    data.checkpoints.at(-1).id === data.next_after);
}

export function validPatrolPointPage(data, scope) {
  return validScope(scope) && validCheckpointPage(data, scope.seenIds, scope.before) &&
    data.checkpoints.every(point => point.site_id === scope.siteId && point.site_name === scope.siteName &&
      point.active && point.site_active);
}

export function validPointSites(data) {
  if (!exact(data, ["sites"]) || !Array.isArray(data.sites) || data.sites.length > 500) return false;
  const seen = new Set();
  for (const site of data.sites) {
    if (!exact(site, ["id", "name", "city", "active", "created_at", "updated_at"]) ||
        !validId(site.id) || seen.has(site.id.toLowerCase()) || !validName(site.name, 140) ||
        typeof site.active !== "boolean" || typeof site.city !== "string" ||
        !validInstant(site.created_at) || !validInstant(site.updated_at)) return false;
    seen.add(site.id.toLowerCase());
  }
  return true;
}

export async function loadPatrolPoints(scope, signal, { request = fetch, clock = globalThis } = {}) {
  if (signal.aborted || !validScope(scope)) return null;
  const params = new URLSearchParams({ siteId: scope.siteId });
  if (scope.seenIds.length) params.set("after", scope.seenIds.at(-1));
  return withPatrolDeadline(signal, async child => {
    const response = await request("/api/supervision/patrol?" + params, {
      signal: child, cache: "no-store", mode: "same-origin",
      credentials: "same-origin", redirect: "error",
    });
    if (child.aborted || !validPatrolResponse(response)) return null;
    const data = await response.json();
    if (child.aborted || !validPatrolPointPage(data, scope)) return null;
    return {
      points: data.checkpoints.map(({ id, label, version }) => ({ id, label, version })),
      next: data.next_after,
      before: data.checkpoints.at(-1)?.created_at,
    };
  }, clock);
}
