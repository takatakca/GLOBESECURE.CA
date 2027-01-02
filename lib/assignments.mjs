import { validSiteId } from "./sites.mjs";
import { validCalendarMinute } from "./montreal-clock.mjs";
export const MAX_SHIFT_HOURS = 16;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
export function assignmentInstant(value) {
  if (typeof value !== "string" || !iso.test(value) || !validCalendarMinute(value.slice(0, 16))) return NaN;
  return Date.parse(value);
}

// Responses are serialized by the server, unlike the flexible offset
// syntax accepted for user input. Reject normalized non-calendar dates.
export function assignmentResponseTime(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

export function parseAssignment(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const agentSub = typeof input.agentSub === "string" ? input.agentSub.trim() : "";
  const title = typeof input.title === "string" ? input.title.trim() : "";
  const siteLabel = typeof input.siteLabel === "string" ? input.siteLabel.trim() : "";
  const siteId = input.siteId === undefined || input.siteId === null || input.siteId === "" ? null : input.siteId;
  if (siteId !== null && !validSiteId(siteId)) return null;
  if (!agentSub || agentSub.length > 200 || title.length < 5 || title.length > 140 || (!siteId && siteLabel.length < 3) || siteLabel.length > 180) return null;
  const starts = assignmentInstant(input.startsAt), ends = assignmentInstant(input.endsAt);
  if (!Number.isFinite(starts) || !Number.isFinite(ends)) return null;
  if (starts < now - 5 * 60_000 || starts > now + 120 * 86400_000 || ends <= starts || ends - starts > MAX_SHIFT_HOURS * 3600_000) return null;
  return { agentSub, title, siteLabel, siteId, startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString() };
}
export function validAssignmentId(input) {
  return typeof input === "string" && uuid.test(input);
}
