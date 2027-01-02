import { parseApproval, validReviewVersion } from "./approval.mjs";

export function reviewEntries(payload, period) {
  if (!period || payload?.period?.start !== period.startDay || payload?.period?.end !== period.endDay ||
      !Array.isArray(payload.entries) || payload.entries.length > 2000) return null;
  const ids = new Set();
  for (const row of payload.entries) {
    if (!row || !validReviewVersion(row.review_version) || ids.has(row.id) ||
        !["unreviewed", "approved", "revoked"].includes(row.review_status) ||
        typeof row.agent_sub !== "string" || !row.agent_sub || !Number.isFinite(row.hours) || row.hours < 0 ||
        typeof row.started_at !== "string" || typeof row.stopped_at !== "string") return null;
    const start = Date.parse(row.started_at);
    const stop = Date.parse(row.stopped_at);
    if (!Number.isFinite(start) || !Number.isFinite(stop) || stop < start ||
        start < Date.parse(period.start) || start >= Date.parse(period.until) ||
        !reviewDecision(row)) return null;
    ids.add(row.id);
  }
  return payload.entries;
}

export function reviewDecision(row) {
  return parseApproval({
    shiftId: row.id, expectedVersion: row.review_version,
    action: row.review_status === "approved" ? "revoke" : "approve"
  });
}
