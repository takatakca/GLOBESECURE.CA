import { patrolReportPath } from "./patrol-period.mjs";
import { displayableReport, readPatrolJson } from "./patrol-read.mjs";
import { exportPatrolReport } from "./patrol-schedule.mjs";

// Compare the full validated records, not just the eight printable columns.
// Two different checkpoints or assignments can have identical labels.
function samePlan(left, right) {
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && left[key] === right[key]);
}

export async function preparePatrolCsv(report, signal, {
  request = fetch, clock = globalThis, minimumCheckedAt = null, onVerified, onDenied,
} = {}) {
  if (signal.aborted || !displayableReport(report, report?.period)) return null;
  const { period, plans, checked_at } = report;
  const { status, data } = await readPatrolJson(patrolReportPath(period), signal, request, clock, onDenied);
  if (signal.aborted) return null;
  if (status === 422) return { overflow: true };
  if (status !== 200 || !displayableReport(data, period, minimumCheckedAt) || data.checked_at < checked_at) return null;
  onVerified?.(data.checked_at);
  if (plans.length !== data.plans.length || plans.some((row, i) => !samePlan(row, data.plans[i]))) {
    return { changed: true };
  }
  // Serialize the exact read just compared. A second GET could select a
  // different set of rows. The UTC hour distinguishes the two autumn hours.
  const suffix = period?.hour ? period.hour.split(":")[0] + "Z"
    : period ? period.start + "-" + period.end : "planifiees";
  return { csv: exportPatrolReport(data.plans), filename: "globesecure-rondes-" + suffix + ".csv" };
}
