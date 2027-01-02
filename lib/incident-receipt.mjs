import { categories, validIncident, validIncidentReference } from "./incidents.mjs";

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

// Equal descriptions or timestamps alone do not establish which journal
// entry was confirmed, even within a single shift.
export function matchesConfirmedIncident(receipt, shiftId, row) {
  return exact(receipt, ["id", "created_at", "shiftId", "category"]) &&
    validIncidentReference(shiftId) && receipt.shiftId === shiftId &&
    validIncidentReference(receipt.id) && receipt.id[14] === "8" && receipt.id === row?.id &&
    incidentTime(receipt.created_at) && receipt.created_at === row.created_at &&
    categories.includes(receipt.category) && receipt.category === row.category;
}

const montreal = new Intl.DateTimeFormat("fr-CA", {
  timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit", fractionalSecondDigits: 3,
  timeZoneName: "longOffset", hourCycle: "h23"
});

export function formatIncidentTime(value) {
  return incidentTime(value) ? montreal.format(Date.parse(value)) : "Heure indisponible";
}
