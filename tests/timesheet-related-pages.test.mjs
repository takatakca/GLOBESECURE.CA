import assert from "node:assert/strict";
import test from "node:test";
import { overlapPage, reviewDetails } from "../lib/timesheet-detail.mjs";
import { timesheetTotals } from "../lib/timesheet-review.mjs";

function shift(i) {
  return Object.freeze({
    id: "123e4567-e89b-42d3-a456-" + String(i).padStart(12, "0"), agent_sub: "fixture",
    started_at: "2026-12-31T23:30:00.000Z", stopped_at: "2027-01-01T00:30:00.000Z",
    review_status: "unreviewed", review_version: "0", hours: 1
  });
}

test("the 2,000 row ceiling yields at most 1,999 related shifts and never shifts the decision", () => {
  const entries = Object.freeze(Array.from({ length: 2000 }, (_, i) => shift(i)));
  const row = entries[5];
  const before = timesheetTotals(entries);
  const first = overlapPage(entries, row);
  const next = overlapPage(entries, row, 2);
  const last = overlapPage(entries, row, 400);
  assert.equal(first.total, 1999);
  assert.equal(first.pages, 400);
  for (const [page, expected] of [[first, entries.slice(0, 5)], [next, entries.slice(6, 11)], [last, entries.slice(-4)]]) {
    assert.deepEqual(page.items.map(item => item.reference), expected.map(item => "Quart " + item.id));
    assert.ok(page.items.every(item => !("decision" in item) && !("action" in item)));
  }
  assert.equal(overlapPage(entries, row, 401), null);
  assert.equal(overlapPage([...entries, shift(2000)], row), null);
  assert.deepEqual(timesheetTotals(entries), before);
  assert.deepEqual(reviewDetails(row, entries[0]).decision, reviewDetails(row).decision);
});

test("pages cannot be opened for a replacement row or an incomplete set of comparisons", () => {
  const row = shift(0);
  assert.deepEqual(overlapPage([row], row), { items: [], total: 0, pages: 1, page: 1 });
  const entries = [row, ...Array.from({ length: 5 }, (_, i) => shift(i + 1))];
  assert.equal(overlapPage(entries, { ...row }), null);
  for (const page of [0, -1, 1.5, "1", 2, Infinity, null]) assert.equal(overlapPage(entries, row, page), null);
  for (const extra of [null, row, entries[2], { ...shift(6), note: "private" }, { ...shift(7), hours: 2 }]) {
    assert.equal(overlapPage([...entries, extra], row), null);
  }
});
