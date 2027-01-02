import { MAX_SHIFT_HOURS, validAssignmentId as validId } from "./assignments.mjs";
import { matchesPatrolReport } from "./patrol-period.mjs";
import { patrolDueStatus } from "./patrol-schedule.mjs";

const fields = [
  "id", "assignment_id", "checkpoint_id", "due_at", "grace_minutes", "status", "created_at",
  "agent_sub", "assignment_title", "starts_at", "ends_at", "assignment_status", "checkpoint_label",
  "checkpoint_active", "site_name", "site_active", "visit_at", "display_status",
];
const withMatch = [...fields, "assignment_matches"];
const states = ["scheduled", "cancelled"];
const text = value => typeof value === "string" && value.trim().length > 0;

function exact(value, keys) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function instant(value) {
  if (typeof value !== "string" || value.length !== 24 || value.startsWith("0000")) return NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : NaN;
}

function statusFor(plan, checked) {
  if (plan.assignment_matches !== false) return patrolDueStatus(plan, checked);
  return plan.status === "cancelled" || plan.assignment_status === "cancelled" ? "cancelled" : "reschedule";
}

function validPlan(plan, checked) {
  const flagged = plan != null && Object.hasOwn(plan, "assignment_matches");
  if (!exact(plan, flagged ? withMatch : fields) ||
      ![plan.id, plan.assignment_id, plan.checkpoint_id].every(validId) ||
      ![plan.checkpoint_label, plan.site_name, plan.assignment_title].every(text) ||
      !states.includes(plan.status) || !states.includes(plan.assignment_status) ||
      typeof plan.checkpoint_active !== "boolean" || typeof plan.site_active !== "boolean" ||
      !Number.isInteger(plan.grace_minutes) || plan.grace_minutes < 5 || plan.grace_minutes > 120) return false;
  const created = instant(plan.created_at);
  const start = instant(plan.starts_at);
  const end = instant(plan.ends_at);
  const due = instant(plan.due_at);
  if (![created, start, end, due].every(Number.isFinite) ||
      end <= start || end - start > MAX_SHIFT_HOURS * 3600000) return false;

  // A moved checkpoint must carry neither the new assignee nor an old
  // attestation. Cancellation still takes precedence over rescheduling.
  if (plan.assignment_matches === false) {
    return plan.agent_sub === null && plan.visit_at === null &&
      plan.display_status === statusFor(plan, checked);
  }
  if (!text(plan.agent_sub) || (flagged && (plan.assignment_matches !== true || due < start || due >= end))) {
    return false;
  }
  if (plan.visit_at !== null) {
    const visit = instant(plan.visit_at);
    if (!(visit >= created && visit <= checked && visit >= start - 600000 && visit < end &&
          visit >= due - 600000 && visit <= due + plan.grace_minutes * 60000)) return false;
  }
  return plan.display_status === statusFor(plan, checked);
}

// Check the same serialized columns on both sides of the HTTP boundary.
// One bad row closes the whole report, including its CSV, without truncation.
export function displayableReport(data, period, minimumCheckedAt = null) {
  if (!exact(data, ["checked_at", "period", "plans"]) || !Array.isArray(data.plans) ||
      data.plans.length > 200) return false;
  if (data.period !== null && !exact(data.period, period?.hour ? ["start", "end", "hour"] : ["start", "end"])) {
    return false;
  }
  const checked = instant(data.checked_at);
  if (!Number.isFinite(checked) ||
      (minimumCheckedAt !== null && !(checked >= instant(minimumCheckedAt)))) return false;
  const seen = new Set();
  for (const plan of data.plans) {
    if (!validPlan(plan, checked) || seen.has(plan.id.toLowerCase())) return false;
    seen.add(plan.id.toLowerCase());
  }
  return matchesPatrolReport(data, period);
}

export function preparePatrolReport(rows, period, checked) {
  if (!Array.isArray(rows) || rows.length > 200 || !Number.isFinite(checked)) return null;
  const plans = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row) || Object.hasOwn(row, "display_status")) return null;
    const plan = { ...row };
    for (const key of ["due_at", "starts_at", "ends_at", "created_at", "visit_at"]) {
      if (plan[key] instanceof Date) {
        if (!Number.isFinite(plan[key].getTime())) return null;
        plan[key] = plan[key].toISOString();
      }
    }
    plan.display_status = statusFor(plan, checked);
    plans.push(plan);
  }
  const data = { checked_at: new Date(checked).toISOString(), period, plans };
  return displayableReport(data, period) ? data : null;
}
