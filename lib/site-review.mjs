import { parseSite, validSiteId } from "./sites.mjs";

function exact(row, fields) {
  return !!row && typeof row === "object" && !Array.isArray(row) &&
    Object.keys(row).length === fields.length && fields.every(key => Object.hasOwn(row, key));
}

export function validSiteLookup(lookup) {
  if (exact(lookup, ["id"])) return validSiteId(lookup.id);
  return exact(lookup, ["name"]) && typeof lookup.name === "string" &&
    !lookup.name.includes("\0") && parseSite(lookup)?.name === lookup.name;
}

export function validSiteReview(data, lookup) {
  if (!validSiteLookup(lookup) || !exact(data, ["lookup", "site"]) ||
      !validSiteLookup(data.lookup) || lookup.id !== data.lookup.id || lookup.name !== data.lookup.name) return false;
  const row = data.site;
  if (row === null) return true;
  if (!exact(row, ["id", "name", "city", "active"]) || !validSiteId(row.id) ||
      typeof row.active !== "boolean" || typeof row.city !== "string") return false;
  const site = parseSite(row);
  if (!site || site.name !== row.name || site.city !== row.city) return false;
  return lookup.id ? row.id === lookup.id.toLowerCase() : row.name.toLowerCase() === lookup.name.toLowerCase();
}

// A valid, empty reply is an observation at read time. It cannot establish
// whether the original write failed or is still in flight.
export async function fetchSiteReview(lookup, signal, request = fetch) {
  if (signal.aborted || !validSiteLookup(lookup)) return null;
  const response = await request("/api/supervision/sites/review", {
    method: "POST", signal, credentials: "same-origin", mode: "same-origin",
    cache: "no-store", redirect: "error", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(lookup),
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 401 || response.status === 403) return { denied: true };
  if (response.status !== 200) return null;
  const data = await response.json();
  return !signal.aborted && validSiteReview(data, lookup) ? data : null;
}
