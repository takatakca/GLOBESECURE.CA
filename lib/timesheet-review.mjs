import { parseApproval } from "./approval.mjs";
import { timesheetEntries } from "./timesheets.mjs";

export function reviewEntries(payload, period) {
  const entries = timesheetEntries(payload, period, 2000);
  return entries?.every(row => typeof row.agent_sub === "string" && row.agent_sub && reviewDecision(row))
    ? entries : null;
}

export function reviewDecision(row) {
  return parseApproval({
    shiftId: row.id, expectedVersion: row.review_version,
    action: row.review_status === "approved" ? "revoke" : "approve"
  });
}
