import test from "node:test";
import assert from "node:assert/strict";
import { timesheetPeriod } from "../lib/timesheets.mjs";
import { reviewEntries, reviewDecision } from "../lib/timesheet-review.mjs";

const range = { start: "2026-10-02", end: "2026-10-03" };
const period = timesheetPeriod(range.start, range.end, Date.parse("2026-10-03T12:00:00Z"));
const row = {
  id: "123e4567-e89b-42d3-a456-426614174000", agent_sub: "synthetic-supervisor-case",
  started_at: "2026-10-03T23:00:00Z", stopped_at: "2026-10-04T01:00:00Z",
  hours: 2, review_status: "approved", review_version: "1"
};
const report = { period: range, entries: [row] };

test("UTC start date controls the period even for shifts ending the next day", () => {
  assert.equal(reviewEntries(report, period), report.entries);
  assert.deepEqual(reviewEntries({ ...report, entries: [] }, period), []);
  assert.equal(reviewEntries({ ...report, period: { ...range, end: "2026-10-04" } }, period), null);
  assert.equal(reviewEntries({ ...report, entries: [row, row] }, period), null);
  for (const change of [{ started_at: period.until }, { stopped_at: period.start },
    { review_version: undefined }, { review_status: "invalid" }, { hours: null }, { id: null }])
    assert.equal(reviewEntries({ ...report, entries: [{ ...row, ...change }] }, period), null);
});

test("the decision uses the reviewed version and shift, never a row number", () => {
  assert.deepEqual(reviewDecision(row), {
    shiftId: row.id, action: "revoke", note: "", expectedVersion: "1", status: "revoked"
  });
  const again = reviewDecision({ ...row, review_status: "revoked", review_version: "2" });
  assert.equal(again.action, "approve");
  assert.equal(again.expectedVersion, "2");
});
