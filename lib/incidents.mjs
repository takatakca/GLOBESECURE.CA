export const categories = ["access", "safety", "property", "medical", "other"];
const shiftIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validIncidentReference = value => typeof value === "string" && shiftIdPattern.test(value);

export function validIncident(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const category = typeof raw.category === "string" ? raw.category : "";
  const summary = typeof raw.summary === "string" ? raw.summary.trim() : "";
  if (!categories.includes(category) || summary.length < 20 || summary.length > 4000) return null;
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
