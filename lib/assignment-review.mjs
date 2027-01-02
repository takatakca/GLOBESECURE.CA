import { MAX_SHIFT_HOURS, validAssignmentId } from "./assignments.mjs";
import { validAssignmentRevision } from "./reschedule.mjs";
import { validSiteId } from "./sites.mjs";

const fields = ["id", "agent_sub", "title", "site_id", "site_label", "starts_at", "ends_at", "status", "revision"];

export function reviewId(params) {
  const id = params.get("review");
  return params.size === 1 && validAssignmentId(id) ? id : null;
}

function exact(value, keys) {
  return value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function instant(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

function text(value, min, max) {
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
}

export function validAssignmentReview(data, id, minimumRevision) {
  if (!validAssignmentId(id) || !validAssignmentRevision(minimumRevision) ||
      !exact(data, ["assignment"]) || !exact(data.assignment, fields)) return false;
  const row = data.assignment;
  const duration = instant(row.ends_at) - instant(row.starts_at);
  return row.id === id.toLowerCase() && validAssignmentRevision(row.revision) &&
    BigInt(row.revision) >= BigInt(minimumRevision) &&
    (row.site_id === null || validSiteId(row.site_id)) && text(row.site_label, 3, 180) &&
    text(row.agent_sub, 1, 200) && text(row.title, 5, 140) &&
    ["scheduled", "cancelled"].includes(row.status) &&
    duration > 0 && duration <= MAX_SHIFT_HOURS * 3600000;
}

export async function fetchAssignmentReview(original, signal, request = fetch) {
  if (signal.aborted || !validAssignmentId(original?.id) || !validAssignmentRevision(original.revision)) return null;
  const params = new URLSearchParams({ review: original.id });
  const response = await request("/api/supervision/assignments?" + params, {
    signal, mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 404) return { missing: true };
  if (response.status !== 200) return null;
  const data = await response.json();
  if (signal.aborted || !validAssignmentReview(data, original.id, original.revision)) return null;
  return data;
}
