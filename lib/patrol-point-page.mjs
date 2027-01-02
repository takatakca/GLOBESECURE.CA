import { validCheckpointVersion } from "./checkpoint-version.mjs";
import { validSiteId as validId } from "./sites.mjs";

export const CHECKPOINT_PAGE_SIZE = 200;
const fields = ["id", "site_id", "site_name", "site_active", "label", "active", "created_at", "version"];

function exact(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function validName(value, max) {
  return typeof value === "string" && value.length >= 3 && value.length <= max &&
    value.trim() === value && !/[\r\n\t]/.test(value);
}

function validScope(scope) {
  return validId(scope?.siteId) && validName(scope.siteName, 140) &&
    Array.isArray(scope.seenIds) && scope.seenIds.every(validId);
}

function validInstant(value) {
  return typeof value === "string" && value.length === 24 && !value.startsWith("0000") &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

// Only the scheduling picker requires an active site and an empty visit list.
// The historical directory intentionally contains suspended points as well.
export function validPatrolPointPage(data, scope) {
  if (!validScope(scope) || !exact(data, ["checkpoints", "visits", "next_after"]) ||
      !Array.isArray(data.visits) || data.visits.length !== 0 ||
      !Array.isArray(data.checkpoints) || data.checkpoints.length > CHECKPOINT_PAGE_SIZE ||
      (scope.seenIds.length && !data.checkpoints.length)) return false;
  const seen = new Set(scope.seenIds.map(id => id.toLowerCase()));
  if (seen.size !== scope.seenIds.length) return false;
  let previous = scope.before;
  if (previous !== undefined && !validInstant(previous)) return false;
  for (const point of data.checkpoints) {
    if (!exact(point, fields) || !validId(point.id) || seen.has(point.id.toLowerCase()) ||
        point.site_id !== scope.siteId || point.site_name !== scope.siteName ||
        point.site_active !== true || point.active !== true || !validName(point.label, 120) ||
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

// One deadline includes body consumption. Even a transport which ignores
// abort must release the UI, and can never publish its late result.
export async function loadPatrolPoints(scope, signal, { request = fetch, clock = globalThis } = {}) {
  if (signal.aborted || !validScope(scope)) return null;
  const params = new URLSearchParams({ siteId: scope.siteId });
  if (scope.seenIds.length) params.set("after", scope.seenIds.at(-1));
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal.addEventListener("abort", abort, { once: true });
  const stopped = new Promise(resolve => {
    controller.signal.addEventListener("abort", () => resolve(null), { once: true });
  });
  const timer = clock.setTimeout(abort, 15000);
  async function read() {
    const response = await request("/api/supervision/patrol?" + params, {
      signal: controller.signal, cache: "no-store", mode: "same-origin",
      credentials: "same-origin", redirect: "error",
    });
    if (controller.signal.aborted || response.status !== 200 || response.redirected) return null;
    const data = await response.json();
    if (controller.signal.aborted || !validPatrolPointPage(data, scope)) return null;
    return {
      points: data.checkpoints.map(({ id, label, version }) => ({ id, label, version })),
      next: data.next_after,
      before: data.checkpoints.at(-1)?.created_at,
    };
  }
  try {
    const page = await Promise.race([stopped, read()]);
    return controller.signal.aborted ? null : page;
  } catch {
    return null;
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", abort);
    controller.abort();
  }
}
