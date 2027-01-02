const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validSiteId(id) {
  return typeof id === "string" && ID.test(id);
}
export function parseSite(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const name=typeof input.name==="string"?input.name.trim():"";
  const city=typeof input.city==="string"?input.city.trim():"";
  if(name.length<3||name.length>140||city.length>120) return null;
  if(/[\r\n\t]/.test(name)||/[\r\n\t]/.test(city)) return null;
  return {name,city};
}
// Validate the calendar with milliseconds but keep all six fractional
// digits for the PostgreSQL comparison. Never round-trip the token via Date.
export function validSiteVersion(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value) ||
      value.startsWith("0000")) return false;
  const canonical = value.slice(0, 23) + "Z";
  const instant = Date.parse(canonical);
  return Number.isFinite(instant) && new Date(instant).toISOString() === canonical;
}

export function parseSiteChange(input) {
  if (!input || !validSiteId(input.id) || input.action!=="setActive" || typeof input.active!=="boolean") return null;
  const change = { id: input.id, active: input.active };
  // The historical API did not send a version. A malformed version must
  // never be treated as an unversioned request.
  if (!Object.hasOwn(input, "expectedVersion")) return change;
  if (!validSiteVersion(input.expectedVersion)) return null;
  return { ...change, expectedVersion: input.expectedVersion };
}
