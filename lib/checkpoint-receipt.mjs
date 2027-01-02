import { validSiteId as validId } from "./sites.mjs";
import { validCheckpointVersion } from "./checkpoint-version.mjs";
import { exact, validName } from "./patrol-point-page.mjs";
import { withPatrolDeadline } from "./patrol-deadline.mjs";
import { validPatrolResponse } from "./patrol-response.mjs";

const pointKeys = ["id", "label", "site_id", "site_name", "site_active", "active", "version"];

// Only the small action body crosses the wire. The selected site or the
// existing directory row provides a separate local reference for the reply.
function operation(change) {
  const { method, body, previous } = change ?? {};
  if (method === "POST") {
    if (!exact(body, ["siteId", "label"]) || !validId(body.siteId) ||
        typeof body.label !== "string" || !validName(body.label.trim(), 120) ||
        !validName(change.siteName, 140)) return null;
    return "create";
  }
  if (method !== "PATCH" || !previous || !validId(previous.id) ||
      !validId(previous.site_id) || !validName(previous.site_name, 140) ||
      !validName(previous.label, 120) || typeof previous.active !== "boolean" ||
      typeof previous.site_active !== "boolean" || !validCheckpointVersion(previous.version) ||
      body?.id !== previous.id || body.version !== previous.version ||
      body.siteActive !== previous.site_active) return null;
  const editKeys = ["id", "version", "siteActive"];
  if (exact(body, [...editKeys, "action"]) && body.action === "rotate" && previous.active) return "rotate";
  if (exact(body, [...editKeys, "active"]) && body.active === !previous.active) return "toggle";
  return null;
}

export function checkpointReceipt(change, status, data) {
  const action = operation(change);
  if (!action) return null;
  const creating = action === "create";
  const issuing = action !== "toggle";
  if (status !== (creating ? 201 : 200) ||
      !exact(data, issuing ? ["checkpoint", "code", "notice"] : ["checkpoint"])) return null;
  const point = data.checkpoint;
  if (!exact(point, creating ? [...pointKeys, "created_at"] : pointKeys) ||
      !validId(point.id) || !validCheckpointVersion(point.version)) return null;
  const { body, previous } = change;
  if (creating) {
    if (point.site_id !== body.siteId || point.label !== body.label.trim() ||
        point.site_name !== change.siteName || point.site_active !== true ||
        point.created_at !== point.version.slice(0, 23) + "Z") return null;
  } else if (point.id !== previous.id || point.version <= previous.version ||
      point.site_id !== previous.site_id || point.label !== previous.label ||
      point.site_name !== previous.site_name || point.site_active !== previous.site_active) return null;
  if (!issuing) return point.active === body.active ? { kind: "updated" } : null;
  if (point.active !== true || typeof data.code !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(data.code) ||
      typeof data.notice !== "string" || !data.notice.trim()) return null;
  const { id, label, version, site_id, site_name, site_active } = point;
  return { kind: "issued", receipt: { id, label, version, site_id, site_name, site_active, code: data.code } };
}

export async function requestCheckpointChange(change, signal, { request = fetch, clock = globalThis } = {}) {
  if (!operation(change)) return { kind: "invalid" };
  const result = await withPatrolDeadline(signal, async child => {
    const response = await request("/api/supervision/patrol", {
      method: change.method, signal: child, cache: "no-store", mode: "same-origin",
      credentials: "same-origin", redirect: "error", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(change.body),
    });
    if (child.aborted || response.redirected) return null;
    if ([401, 403].includes(response.status)) return { kind: "denied" };
    if ([404, 409].includes(response.status)) return { kind: "stale" };
    if ([400, 413, 422].includes(response.status)) return { kind: "invalid" };
    if (!validPatrolResponse(response, change.method === "POST" ? 201 : 200)) return null;
    const data = await response.json();
    return child.aborted ? null : checkpointReceipt(change, response.status, data);
  }, clock);
  return result ?? { kind: "uncertain" };
}
