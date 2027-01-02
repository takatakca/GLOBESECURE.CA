import { MAX_SHIFT_HOURS, validAssignmentId, assignmentResponseTime as instant } from "./assignments.mjs";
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

// Compare values only. Even an exact match can come from another writer.
// Never use this comparison to authorize a retry or advance a revision.
export function compareRequestedEdit(opened, latest, requested) {
  if (!opened || requested?.status !== "scheduled" || !validSiteId(requested.site_id) ||
      requested.revision !== opened.revision ||
      !validAssignmentReview({ assignment: requested }, opened.id, opened.revision) ||
      !validAssignmentReview({ assignment: latest }, opened.id, opened.revision)) return null;
  return ["title", "agent_sub", "site_label", "starts_at", "ends_at", "status"].filter(key =>
    requested[key] !== latest[key] || (key === "site_label" && requested.site_id !== latest.site_id));
}

// Keep local inputs tied to their original revision. Only an explicit
// reopen can start a fresh edit with different server values.
export function reviewAction(opened, latest, stale, now = Date.now()) {
  if (stale === "started" || !opened || !validAssignmentReview({ assignment: latest }, opened.id, opened.revision) ||
      latest.status !== "scheduled" || instant(latest.starts_at) <= now) return "unavailable";
  if (latest.revision !== opened.revision) return "reopen";
  if (stale || !fields.every(key => latest[key] === opened[key])) return "refresh";
  return "resume";
}

export async function fetchAssignmentReview(original, signal, request = fetch) {
  if (signal.aborted || !validAssignmentId(original?.id) || !validAssignmentRevision(original.revision)) return null;
  const params = new URLSearchParams({ review: original.id });
  const response = await request("/api/supervision/assignments?" + params, {
    signal, mode: "same-origin", credentials: "same-origin", redirect: "error", cache: "no-store",
  });
  if (signal.aborted || response.redirected) return null;
  if (response.status === 401 || response.status === 403) return { denied: true };
  if (response.status === 404) return { missing: true };
  if (response.status !== 200) return null;
  const data = await response.json();
  if (signal.aborted || !validAssignmentReview(data, original.id, original.revision)) return null;
  return data;
}
