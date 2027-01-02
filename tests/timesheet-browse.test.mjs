import test from "node:test";
import assert from "node:assert/strict";
import { reviewPage, splitReviewPeriod } from "../lib/timesheet-review.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const now = Date.parse("2024-12-31T12:00:00Z");
const period = (start, end) => timesheetPeriod(start, end, now);

test("UTC splits keep the earlier half shorter on odd ranges and span leap and DST days", () => {
  for (const [start, leftEnd, rightStart, end] of [
    ["2024-02-28", "2024-02-28", "2024-02-29", "2024-03-01"],
    ["2024-03-09", "2024-03-10", "2024-03-11", "2024-03-12"],
    ["2024-11-02", "2024-11-02", "2024-11-03", "2024-11-03"],
    ["2024-01-01", "2024-02-15", "2024-02-16", "2024-04-02"]
  ]) {
    const range = period(start, end);
    const halves = splitReviewPeriod(range, now);
    assert.deepEqual(halves, [period(start, leftEnd), period(rightStart, end)]);
    assert.equal(halves[0].until, halves[1].start);
  }
});

test("repeated splits cover every UTC day of a 93-day period exactly once", () => {
  const range = period("2024-01-01", "2024-04-02");
  function days(part) {
    const halves = splitReviewPeriod(part, now);
    if (part.startDay === part.endDay) {
      assert.deepEqual(halves, []);
      return [part.start];
    }
    assert.equal(halves.length, 2);
    assert.equal(halves[0].start, part.start);
    assert.equal(halves[1].until, part.until);
    assert.ok(part.start < halves[0].until && halves[0].until < part.until);
    assert.equal(halves[0].until, halves[1].start);
    return halves.flatMap(days);
  }
  assert.deepEqual(days(range), Array.from({ length: 93 }, (_, i) =>
    new Date(Date.parse(range.start) + i * 86_400_000).toISOString()));
});

test("invalid and single-day ranges have no smaller review periods", () => {
  const valid = period("2024-01-01", "2024-01-02");
  for (const value of [null, {}, period("2024-02-29", "2024-02-29"),
    { ...valid, startDay: "2024-02-30" }, { ...valid, endDay: "2023-12-31" },
    { ...valid, until: valid.start }, { ...valid, start: valid.until },
    { ...valid, endDay: "2024-04-03" }, timesheetPeriod("2025-01-03", "2025-01-04", now + 7 * 86_400_000)]) {
    assert.deepEqual(splitReviewPeriod(value, now), []);
  }
});

const statuses = ["unreviewed", "approved", "revoked"];
const rows = Array.from({ length: 2001 }, (_, i) => Object.freeze({
  id: "123e4567-e89b-42d3-a456-" + String(i).padStart(12, "0"),
  agent_sub: "agent-" + i, started_at: "2024-03-10T06:00:00Z", stopped_at: "2024-03-10T08:00:00Z",
  hours: 2, review_status: statuses[i % 3], review_version: String(i % 3)
}));

test("counts cover the full list while pages preserve each filtered shift and version", () => {
  const entries = Object.freeze(rows.slice(0, 153));
  const counts = { all: 153, unreviewed: 51, approved: 51, revoked: 51 };
  assert.deepEqual(reviewPage(entries), { entries: entries.slice(0, 50), counts, page: 1, pages: 4, total: 153 });
  for (const filter of statuses) {
    const matching = entries.filter(row => row.review_status === filter);
    const first = reviewPage(entries, filter);
    const last = reviewPage(entries, filter, 99);
    assert.deepEqual(first, { entries: matching.slice(0, 50), counts, page: 1, pages: 2, total: 51 });
    assert.deepEqual(last, { entries: matching.slice(50), counts, page: 2, pages: 2, total: 51 });
    [...first.entries, ...last.entries].forEach((row, i) => assert.equal(row, matching[i]));
  }
});

test("empty results and complete pages clamp without an extra blank page", () => {
  const counts = { all: 0, unreviewed: 0, approved: 0, revoked: 0 };
  const empty = { entries: [], counts, page: 1, pages: 1, total: 0 };
  assert.deepEqual(reviewPage([]), empty);
  assert.deepEqual(reviewPage([rows[0]], "approved", 3), {
    ...empty, counts: { ...counts, all: 1, unreviewed: 1 }
  });
  const last = reviewPage(rows.slice(0, 2000), "all", 41);
  assert.deepEqual(last, {
    entries: rows.slice(1950, 2000), page: 40, pages: 40, total: 2000,
    counts: { all: 2000, unreviewed: 667, approved: 667, revoked: 666 }
  });
  assert.equal(last.entries.at(-1), rows[1999]);
});

test("invalid rows anywhere, unsupported filters and invalid page numbers are rejected", () => {
  for (const input of [null, {}, "rows", rows, [null], [{}]]) assert.equal(reviewPage(input), null);
  for (const invalid of ["all", "other", "constructor", null]) {
    const entries = [...rows.slice(0, 100), { ...rows[100], review_status: invalid }];
    assert.equal(reviewPage(entries, "approved"), null);
  }
  for (const filter of ["", "other", "constructor", null]) assert.equal(reviewPage([], filter), null);
  for (const page of [0, -1, 1.5, NaN, Infinity, "2", null]) assert.equal(reviewPage([], "all", page), null);
});
