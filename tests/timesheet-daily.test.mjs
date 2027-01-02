import test from "node:test";
import assert from "node:assert/strict";
import { dailyTimesheetTotals, supervisorShiftView, timesheetTotals } from "../lib/timesheet-review.mjs";

function shift(n, started_at, hours, review_status = "unreviewed") {
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"),
    started_at, stopped_at: new Date(Date.parse(started_at) + Math.round(hours * 3600000)).toISOString(),
    hours, review_status
  });
}

test("whole shifts belong to their UTC start day in descending order, including overnight and zero hours", () => {
  const rows = Object.freeze([
    shift(1, "2024-02-29T23:30:00.000Z", 2.01, "revoked"),
    shift(2, "2024-03-01T00:00:00.000Z", 0.29),
    shift(3, "2024-03-02T12:00:00.000Z", 0),
    shift(4, "2024-03-01T23:59:59.999Z", 0.07)
  ]);
  assert.deepEqual(dailyTimesheetTotals(rows), {
    count: 4, units: 237, days: [
      { day: "2024-03-02", count: 1, units: 0 },
      { day: "2024-03-01", count: 2, units: 36 },
      { day: "2024-02-29", count: 1, units: 201 }
    ]
  });
  assert.deepEqual(dailyTimesheetTotals(rows, "approved"), { count: 0, units: 0, days: [] });
  assert.deepEqual(dailyTimesheetTotals([]), { count: 0, units: 0, days: [] });
});

test("daily sums intersect the overlap and status filters without exposing identities or changing full totals", () => {
  const rows = Object.freeze([
    shift(1, "2024-04-01T15:00:00.000Z", 3, "approved"),
    shift(2, "2024-04-01T09:00:00.000Z", 1, "revoked"),
    shift(3, "2024-04-01T08:00:00.000Z", 2, "approved")
  ].map(row => Object.freeze({ ...row, agent_sub: "fixture", review_version: row.review_status === "approved" ? "1" : "2" })));
  const view = supervisorShiftView(rows, "fixture", true);
  assert.deepEqual(dailyTimesheetTotals(view.rows, "approved"), {
    count: 1, units: 200, days: [{ day: "2024-04-01", count: 1, units: 200 }]
  });
  assert.deepEqual(dailyTimesheetTotals(view.rows), {
    count: 2, units: 300, days: [{ day: "2024-04-01", count: 2, units: 300 }]
  });
  assert.deepEqual(timesheetTotals(view.entries), { all: 600, approved: 500, revoked: 100, unreviewed: 0 });
});

test("the 51st shift and the last of 2,000 count across a full 93-day period", () => {
  for (const count of [51, 2000]) {
    const rows = Array.from({ length: count - 1 }, (_, i) => shift(i, "2024-04-02T23:59:59.999Z", 0.01));
    rows.push(shift(count, "2024-01-01T00:00:00.000Z", 1.15, "approved"));
    assert.deepEqual(dailyTimesheetTotals(Object.freeze(rows)), {
      count, units: count - 1 + 115, days: [
        { day: "2024-04-02", count: count - 1, units: count - 1 },
        { day: "2024-01-01", count: 1, units: 115 }
      ]
    });
    if (count === 2000) {
      assert.equal(dailyTimesheetTotals([...rows, shift(2001, "2024-01-02T00:00:00.000Z", 1)], "approved"), null);
    }
  }
});

test("a filter cannot conceal duplicate shifts, invalid UTC dates, excessive spans or unsafe sums", () => {
  const visible = shift(1, "2024-01-01T00:00:00.000Z", 1, "approved");
  const hidden = shift(2, "2024-01-02T00:00:00.000Z", 1);
  for (const filter of ["", "pending", "constructor", null, ["approved"]]) {
    assert.equal(dailyTimesheetTotals([visible], filter), null);
  }
  for (const change of [
    { id: visible.id }, { review_status: "unknown" }, { hours: -1 }, { hours: 0.001 },
    { hours: Infinity }, { hours: "2" }, { hours: Number.MAX_SAFE_INTEGER },
    ...[null, "2024-01-02T00:00:00Z", "2024-01-02T00:00:00.000+00:00", "2024-02-30T00:00:00.000Z",
      "2024-04-03T00:00:00.000Z"].map(started_at => ({ started_at }))
  ]) {
    assert.equal(dailyTimesheetTotals([{ ...hidden, ...change }, visible], "approved"), null);
  }
  const hours = 50_000_000_000_000;
  assert.equal(dailyTimesheetTotals([{ ...hidden, hours }, { ...visible, hours }], "approved"), null);
});
