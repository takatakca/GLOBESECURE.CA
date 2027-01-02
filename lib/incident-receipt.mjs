import { validIncident, validIncidentReference } from "./incidents.mjs";

export const exact = (value, keys) => !!value && typeof value === "object" && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

export function receiptScope(headers) {
  const shiftId = headers.get("X-Incident-Shift");
  const attemptId = headers.get("X-Incident-Attempt");
  if (!validIncidentReference(shiftId) || !validIncidentReference(attemptId) || attemptId[14] !== "4") return null;
  return { shiftId: shiftId.toLowerCase(), attemptId: attemptId.toLowerCase() };
}

export function incidentTime(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

export function validReceiptItem(item, withText = false) {
  const keys = withText ? ["id", "created_at", "category", "summary"] : ["id", "created_at"];
  if (!exact(item, keys)) return false;
  const { id, created_at } = item;
  // Identified incidents use the server's name-based UUIDv8.
  if (!validIncidentReference(id) || id[14] !== "8" || !incidentTime(created_at)) return false;
  if (!withText) return true;
  const draft = validIncident(item);
  return !!draft && draft.summary === item.summary;
}
