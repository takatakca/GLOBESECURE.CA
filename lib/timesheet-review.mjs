import { nextReviewVersion, parseApproval } from "./approval.mjs";
import { consistentShiftHours, timesheetEntries, timesheetPeriod } from "./timesheets.mjs";

const reviewLimit = 2000;
const pageSize = 50;
const day = 86400_000;
const statuses = ["unreviewed", "approved", "revoked"];

export function reviewEntries(payload, period) {
  if (payload?.limit !== reviewLimit) return null;
  const entries = timesheetEntries(payload, period, reviewLimit);
  if (!entries) return null;
  let previous = Infinity;
  for (const row of entries) {
    if (typeof row.agent_sub !== "string" || !row.agent_sub.trim() ||
        row.id !== row.id.toLowerCase() || !reviewDecision(row) || !nextReviewVersion(row.review_version) ||
        !consistentShiftHours(row) || Date.parse(row.started_at) > previous) return null;
    previous = Date.parse(row.started_at);
  }
  return entries;
}

// Always split at midnight UTC. Each smaller period still goes through
// the existing server limits, and neither is requested automatically.
export function splitReviewPeriod(period, now = Date.now()) {
  if (typeof period?.startDay !== "string" || !period.startDay ||
      typeof period.endDay !== "string" || !period.endDay) return [];
  const range = timesheetPeriod(period.startDay, period.endDay, now);
  if (!range || range.start !== period.start || range.until !== period.until) return [];
  const first = Date.parse(range.start);
  const days = (Date.parse(range.until) - first) / day;
  if (days < 2) return [];
  const boundary = first + Math.floor(days / 2) * day;
  const date = time => new Date(time).toISOString().slice(0, 10);
  return [
    timesheetPeriod(range.startDay, date(boundary - day), now),
    timesheetPeriod(date(boundary), range.endDay, now)
  ];
}

// Page only a complete, validated report. Keep the original row objects
// so a decision can be checked against the currently displayed page.
export function reviewPage(entries, filter = "all", requested = 1) {
  if (!Array.isArray(entries) || entries.length > reviewLimit ||
      (filter !== "all" && !statuses.includes(filter)) ||
      !Number.isSafeInteger(requested) || requested < 1) return null;
  const counts = { all: entries.length, unreviewed: 0, approved: 0, revoked: 0 };
  const matching = [];
  for (const row of entries) {
    if (!statuses.includes(row?.review_status)) return null;
    counts[row.review_status]++;
    if (filter === "all" || row.review_status === filter) matching.push(row);
  }
  const total = matching.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requested, pages);
  const offset = (page - 1) * pageSize;
  return { entries: matching.slice(offset, offset + pageSize), counts, page, pages, total };
}

export function reviewDecision(row) {
  return parseApproval({
    shiftId: row.id, expectedVersion: row.review_version,
    action: row.review_status === "approved" ? "revoke" : "approve"
  });
}
