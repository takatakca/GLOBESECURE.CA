import { parseSite, validSiteId, validSiteVersion } from "./sites.mjs";
import { assignmentResponseTime } from "./assignments.mjs";

const updated = ["id", "name", "city", "active", "updated_at"];
const created = [...updated, "created_at"];

function exact(row, keys) {
  return row !== null && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === keys.length && keys.every(key => Object.hasOwn(row, key));
}

function expectedSite(method, input) {
  const site = parseSite(input);
  if (!site || (input.city !== undefined && typeof input.city !== "string")) return null;
  if (method === "POST") return { ...site, active: true };
  if (method !== "PATCH" || !validSiteId(input.id) || !validSiteVersion(input.version) || typeof input.active !== "boolean" ||
      site.name !== input.name || site.city !== input.city) return null;
  return { ...site, id: input.id, active: !input.active, version: input.version };
}

function confirmed(expected, status, data) {
  const creating = !expected.id;
  if (status !== (creating ? 201 : 200) || !exact(data, ["site"]) ||
      !exact(data.site, creating ? created : updated)) return false;
  const row = data.site;
  return validSiteId(row.id) && row.name === expected.name && row.city === expected.city &&
    row.active === expected.active && Number.isFinite(assignmentResponseTime(row.updated_at)) &&
    // Creation sets both defaults with now() in the same transaction.
    (creating ? row.created_at === row.updated_at : row.id === expected.id);
}

export function matchesSiteReceipt(method, input, status, data) {
  const expected = expectedSite(method, input);
  return !!expected && confirmed(expected, status, data);
}

export async function saveSite(method, input, signal, { request = fetch, clock = globalThis } = {}) {
  if (signal.aborted) return "aborted";
  const expected = expectedSite(method, input);
  if (!expected) return "invalid";
  const body = method === "POST" ? { name: expected.name, city: expected.city }
    : { id: expected.id, action: "setActive", active: expected.active, expectedVersion: expected.version };
  const controller = new AbortController();
  const stop = () => controller.abort();
  const interrupted = new Promise(resolve => {
    controller.signal.addEventListener("abort", () => resolve("uncertain"), { once: true });
  });
  signal.addEventListener("abort", stop, { once: true });
  const timer = clock.setTimeout(stop, 15000);
  async function send() {
    const response = await request("/api/supervision/sites", {
      method, body: JSON.stringify(body), signal: controller.signal,
      headers: { "Content-Type": "application/json" }, credentials: "same-origin",
      mode: "same-origin", redirect: "error", cache: "no-store",
    });
    if (controller.signal.aborted || response.redirected) return "uncertain";
    if ([400, 413, 422].includes(response.status)) return "invalid";
    if ([401, 403].includes(response.status)) return "denied";
    if (response.status === 409 && method === "POST") return "duplicate";
    if (response.status === 409 && method === "PATCH") {
      const conflict = await response.json();
      return conflict?.code === "STALE_SITE" ? "stale" : "uncertain";
    }
    if (response.status === 404 && method === "PATCH") return "missing";
    if (response.status !== (method === "POST" ? 201 : 200)) return "uncertain";
    return confirmed(expected, response.status, await response.json()) ? "saved" : "uncertain";
  }
  try {
    const result = await Promise.race([interrupted, send()]);
    if (signal.aborted) return "aborted";
    return controller.signal.aborted ? "uncertain" : result;
  } catch {
    return signal.aborted ? "aborted" : "uncertain";
  } finally {
    clock.clearTimeout(timer);
    signal.removeEventListener("abort", stop);
    stop();
  }
}
