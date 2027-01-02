import test from "node:test";
import assert from "node:assert/strict";
import { timesheetPeriod } from "../lib/timesheets.mjs";
import { reviewEntries, reviewDecision } from "../lib/timesheet-review.mjs";

const range = { start: "2026-10-02", end: "2026-10-03" };
const period = timesheetPeriod(range.start, range.end, Date.parse("2026-10-03T12:00:00Z"));
const row = {
  id: "123e4567-e89b-42d3-a456-426614174000", agent_sub: "synthetic-supervisor-case",
  started_at: "2026-10-03T23:00:00.000Z", stopped_at: "2026-10-04T01:00:00.000Z",
  hours: 2, review_status: "approved", review_version: "1"
};
const report = { period: range, entries: [row], limit: 2000 };

test("UTC start date controls the period even for shifts ending the next day", () => {
  assert.equal(reviewEntries(report, period), report.entries);
  assert.deepEqual(reviewEntries({ ...report, entries: [] }, period), []);
  assert.equal(reviewEntries({ ...report, period: { ...range, end: "2026-10-04" } }, period), null);
  assert.equal(reviewEntries({ ...report, entries: [row, row] }, period), null);
  assert.equal(reviewEntries({ ...report, limit: 500 }, period), null);
  for (const change of [{ started_at: period.until }, { stopped_at: period.start },
    { hours: 2.01 }, { hours: 2.001 }, { hours: 0 }, { agent_sub: " " }, { id: row.id.toUpperCase() },
    { review_version: "9223372036854775807" }, { stopped_at: "2026-10-04T01:00:00.000+00:00" },
    { review_version: undefined }, { review_status: "invalid" }, { hours: null }, { id: null }])
    assert.equal(reviewEntries({ ...report, entries: [{ ...row, ...change }] }, period), null);
});

test("one inconsistent shift on another page invalidates the entire supervisor view", () => {
  const entries = Array.from({ length: 51 }, (_, i) => ({ ...row,
    id: "123e4567-e89b-42d3-a456-" + String(51 - i).padStart(12, "0")
  }));
  assert.equal(reviewEntries({ ...report, entries }, period), entries);
  entries[50].hours = 4;
  assert.equal(reviewEntries({ ...report, entries }, period), null);
  entries[50].hours = 2;
  entries[0].started_at = "2026-10-03T22:00:00.000Z";
  entries[0].hours = 3;
  assert.equal(reviewEntries({ ...report, entries }, period), null);
});

test("the decision uses the reviewed version and shift, never a row number", () => {
  assert.deepEqual(reviewDecision(row), {
    shiftId: row.id, action: "revoke", note: "", expectedVersion: "1", status: "revoked"
  });
  const again = reviewDecision({ ...row, review_status: "revoked", review_version: "2" });
  assert.equal(again.action, "approve");
  assert.equal(again.expectedVersion, "2");
});
