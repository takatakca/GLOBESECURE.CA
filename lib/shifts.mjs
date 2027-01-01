export const CONSENT_VERSION = "2026-10-14";
const shiftIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Existing clients and a recovery STOP may omit the reference. An explicit
// null or invalid value must never silently target the current shift.
export function validShiftReference(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  return !Object.hasOwn(payload, "shiftId") ||
    (typeof payload.shiftId === "string" && shiftIdPattern.test(payload.shiftId));
}

export function positionInput(raw) {
  if (!raw || typeof raw !== "object") return null;
  const lat = raw.latitude, lng = raw.longitude, accuracy = raw.accuracy;
  if (![lat, lng, accuracy].every((value) => typeof value === "number" && Number.isFinite(value))) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180 || accuracy < 0 || accuracy > 10000) return null;
  return { latitude: lat, longitude: lng, accuracy };
}
export function startInput(payload) {
  return !!(payload && payload.action === "start" && payload.consent === true && payload.consentVersion === CONSENT_VERSION && positionInput(payload.position));
}
export function stopInput(payload) {
  return !!(validShiftReference(payload) && payload.action === "stop" && (!payload.position || positionInput(payload.position)));
}
