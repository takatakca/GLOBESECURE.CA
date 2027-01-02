import { agentHistoryEntries } from "./agent-history.mjs";
import { directCsvEntries, reviewEntries, reviewLimit } from "./timesheet-review.mjs";
import { exportTimesheets, timesheetPeriod } from "./timesheets.mjs";

// pg supplies Date objects. Never coerce a null, numeric or invalid value
// into a different timestamp. The report validators require canonical UTC.
function timestamp(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : null;
  return typeof value === "string" ? value : null;
}

function reportRows(rows, period, limit) {
  if (!period?.startDay || !period.endDay || !Array.isArray(rows) || rows.length > limit) return null;
  const range = timesheetPeriod(period.startDay, period.endDay);
  if (!range || range.start !== period.start || range.until !== period.until) return null;
  const entries = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        !Object.hasOwn(row, "started_at") || !Object.hasOwn(row, "stopped_at")) return null;
    // Retain every column for the exact shape check. An accidental addition
    // to the query must fail the report before any bytes leave the server.
    entries.push({ ...row, started_at: timestamp(row.started_at), stopped_at: timestamp(row.stopped_at) });
  }
  return { period: { start: period.startDay, end: period.endDay }, entries };
}

export function agentTimesheetResponse(rows, period) {
  const report = reportRows(rows, period, 500);
  return report && agentHistoryEntries(report, period) ? report : null;
}

export function supervisorTimesheetResponse(rows, period, format) {
  if (format !== "json" && format !== "csv") return null;
  const report = reportRows(rows, period, reviewLimit);
  if (!report) return null;
  report.limit = reviewLimit;
  if (format === "json") return reviewEntries(report, period) ? report : null;
  const entries = directCsvEntries(report, period);
  return entries ? { csv: exportTimesheets(entries) } : null;
}
