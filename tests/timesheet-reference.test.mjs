import test from "node:test";
import assert from "node:assert/strict";
import { findShiftPage, reviewPage, timesheetTotals } from "../lib/timesheet-review.mjs";

const shift = {
  id: "123e4567-e89b-42d3-a456-426614174001", hours: 1, review_status: "unreviewed",
  started_at: "2026-11-01T05:30:00.123Z", stopped_at: "2026-11-01T06:30:00.123Z"
};

test("only one full UUID can locate a shift, with no substring or pasted URL matching", () => {
  for (const value of [
    "", null, [shift.id], {}, 1, shift.id.slice(0, -1), shift.id + "0", shift.id.replace("-", " "),
    "Quart " + shift.id, "https://fixture.invalid/" + shift.id, shift.id + "\n" + shift.id,
    "00000000-0000-0000-0000-000000000000"
  ]) assert.deepEqual(findShiftPage([shift], "all", value), { kind: "invalid" });
  assert.deepEqual(findShiftPage([shift], "all", "  " + shift.id + "  "),
    { kind: "found", page: 1, index: 0, row: shift });
  assert.deepEqual(findShiftPage([], "all", shift.id), { kind: "missing" });
});

test("ambiguous or incomplete selections provide no position or shift data", () => {
  for (const entries of [null, [shift, shift], [shift, null], [shift, {}], Array(2001).fill(shift)]) {
    assert.deepEqual(findShiftPage(entries, "all", shift.id), { kind: "unavailable" });
  }
  assert.deepEqual(findShiftPage([shift], "constructor", shift.id), { kind: "unavailable" });
});

test("searching the personal limit changes neither rows, hours nor validation states", () => {
  const entries = Object.freeze(Array.from({ length: 500 }, (_, n) => Object.freeze({
    ...shift, id: shift.id.slice(0, -3) + String(n).padStart(3, "0")
  })));
  const before = timesheetTotals(entries);
  const result = findShiftPage(entries, "unreviewed", entries[499].id);
  assert.deepEqual(result, { kind: "found", page: 10, index: 49, row: entries[499] });
  assert.equal(reviewPage(entries, "unreviewed", result.page).entries[result.index], result.row);
  assert.deepEqual(timesheetTotals(entries), before);
  assert.deepEqual(findShiftPage(entries, "approved", entries[499].id), { kind: "missing" });
});
