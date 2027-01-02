import test from "node:test";
import assert from "node:assert/strict";
import { timesheetTotals } from "../lib/timesheet-review.mjs";

const shift = (id, hours, review_status = "unreviewed") => ({ id, hours, review_status });

test("decimal hours add up in integer hundredths across all review states", () => {
  const zero = { all: 0, approved: 0, revoked: 0, unreviewed: 0 };
  assert.deepEqual(timesheetTotals([]), zero);
  assert.deepEqual(timesheetTotals([shift("zero", 0)]), zero);
  const rows = [
    shift("a", 0.29, "approved"), shift("b", 0.07, "approved"),
    shift("c", 1.15), shift("d", 2.01, "revoked"),
  ];
  const expected = { all: 352, approved: 36, revoked: 201, unreviewed: 115 };
  assert.deepEqual(timesheetTotals(rows), expected);
  assert.deepEqual(timesheetTotals([...rows].reverse()), expected);
});

test("totals include shifts beyond the first page through both report limits", () => {
  for (const count of [51, 500, 2000]) {
    const rows = Array.from({ length: count - 1 }, (_, i) => shift("row-" + i, 0.01));
    rows.push(shift("last", 7.25, "approved"));
    assert.deepEqual(timesheetTotals(rows), {
      all: count - 1 + 725, approved: 725, revoked: 0, unreviewed: count - 1,
    });
    if (count === 2000) assert.equal(timesheetTotals([...rows, shift("extra", 0)]), null);
  }
});

test("a changed decision moves only its hours and exposes no identities, versions or notes", () => {
  const reviewed = Object.freeze({
    ...shift("first", 1.25, "approved"), agent_sub: "fixture-agent", review_version: "1",
    reviewer_sub: "fixture-reviewer", internal_note: "private",
  });
  const other = Object.freeze({ ...shift("second", 2), agent_sub: reviewed.agent_sub });
  const original = Object.freeze([reviewed, other]);
  const revised = Object.freeze([Object.freeze({ ...reviewed, review_status: "revoked", review_version: "2" }), other]);
  const initial = { all: 325, approved: 125, revoked: 0, unreviewed: 200 };
  assert.deepEqual(timesheetTotals(original), initial);
  assert.deepEqual(timesheetTotals(revised), { all: 325, approved: 0, revoked: 125, unreviewed: 200 });
  assert.deepEqual(timesheetTotals(original), initial);
});

test("invalid entries and duplicate shifts invalidate the whole report", () => {
  const good = shift("first", 1);
  for (const invalid of [null, {}, "rows", [null], [good, shift("first", 2, "approved")]]) {
    assert.equal(timesheetTotals(invalid), null);
  }
  for (const change of [
    { id: "" }, { id: "  " }, { id: 2 }, { id: null }, { review_status: "all" }, { review_status: "constructor" },
    { review_status: undefined }, { hours: null }, { hours: "1" }, { hours: -0.01 }, { hours: NaN },
    { hours: Infinity }, { hours: 0.001 }, { hours: 1.005 }, { hours: Number.MAX_SAFE_INTEGER },
  ]) assert.equal(timesheetTotals([good, { ...shift("second", 1), ...change }]), null);
});

test("individually safe hundredths cannot overflow either a subtotal or the combined total", () => {
  const hours = 50_000_000_000_000;
  const first = shift("a", hours, "approved");
  assert.equal(timesheetTotals([first]).all, 5_000_000_000_000_000);
  assert.equal(timesheetTotals([first, shift("b", hours, "approved")]), null);
  assert.equal(timesheetTotals([first, shift("b", hours, "revoked")]), null);
});
