import { DEFAULT_JSON_BYTES } from "./read-json.mjs";

export const INCIDENT_SIZE_CODE = "INCIDENT_PAYLOAD_TOO_LARGE";
export const categories = ["access", "safety", "property", "medical", "other"];
const shiftIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validIncidentReference = value => typeof value === "string" && shiftIdPattern.test(value);

// PostgreSQL char_length counts Unicode code points. Retain the existing
// 4,000 UTF-16 unit ceiling as well as the database minimum. A lone
// surrogate would change on encoding and NUL cannot be stored in text.
export function incidentSummary(value) {
  const summary = typeof value === "string" ? value.trim() : "";
  if (summary.length > 4000) return { error: "long" };
  if (/[\u0000\uD800-\uDFFF]/u.test(summary)) return { error: "encoding" };
  const count = [...summary].length;
  return { summary, count, error: count < 20 ? "short" : null };
}

export function fitsIncidentRequest({ category, summary, shiftId, attemptId }) {
  // The future UUID has the same byte length as the verified shift UUID.
  // Measure the full JSON including escapes before allocating a new key.
  const json = JSON.stringify({ category, summary, shiftId, attemptId: attemptId ?? shiftId });
  return new TextEncoder().encode(json).byteLength <= DEFAULT_JSON_BYTES;
}

export function validIncident(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const category = typeof raw.category === "string" ? raw.category : "";
  const { summary, error } = incidentSummary(raw.summary);
  if (!categories.includes(category) || error) return null;
  // Only older callers may omit the reference. A broken reference must
  // never turn into a request for whichever shift happens to be active.
  const keyed = Object.hasOwn(raw, "attemptId");
  if (!Object.hasOwn(raw, "shiftId")) return keyed ? null : { category, summary };
  if (!validIncidentReference(raw.shiftId)) return null;
  const draft = { category, summary, shiftId: raw.shiftId };
  if (!keyed) return draft;
  if (!validIncidentReference(raw.attemptId) || raw.attemptId[14] !== "4") return null;
  return { ...draft, attemptId: raw.attemptId.toLowerCase() };
}
