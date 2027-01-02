import { reviewEntries } from "./timesheet-review.mjs";
import { loadTimesheet } from "./timesheet-transport.mjs";
import { exportTimesheets, timesheetPeriod } from "./timesheets.mjs";

const fields = ["id", "agent_sub", "started_at", "stopped_at", "hours", "review_status", "review_version"];

// The five CSV columns cannot distinguish shifts with equal times or an
// approval that was withdrawn and granted again. Compare the full JSON
// before projecting it, including entries outside the visible page.
export async function prepareTimesheetCsv(report, options = {}) {
  const { startDay, endDay } = report?.period ?? {};
  if (!startDay || !endDay || options.signal?.aborted) return null;
  const period = timesheetPeriod(startDay, endDay);
  if (!period || period.start !== report.period.start || period.until !== report.period.until) return null;
  const previous = reviewEntries({
    period: { start: startDay, end: endDay }, entries: report.entries, limit: 2000
  }, period);
  if (!previous) return null;
  const result = await loadTimesheet("supervision", period, options);
  if (!result || options.signal?.aborted) return null;
  if (result.status === 422) return { overflow: true };
  if (result.status !== 200) return null;
  const current = reviewEntries(result.payload, period);
  if (!current) return null;
  if (current.length !== previous.length ||
      current.some((row, i) => fields.some(key => row[key] !== previous[i][key]))) {
    return { changed: true };
  }
  // Serialize exactly this read. A second CSV request would reopen the race.
  return { csv: exportTimesheets(current) };
}
