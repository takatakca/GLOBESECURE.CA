import test from "node:test";
import assert from "node:assert/strict";
import { noticeDays, noticePosition } from "../lib/agent-notice.mjs";

const days = (starts_at, ends_at) => noticeDays({ starts_at, ends_at });

test("only occupied Montréal dates appear, including one millisecond after midnight", () => {
  const start = "2027-01-01T03:00:00.000Z";
  assert.deepEqual(days(start, "2027-01-01T05:00:00.000Z"), ["2026-12-31"]);
  assert.deepEqual(days(start, "2027-01-01T05:00:00.001Z"), ["2026-12-31", "2027-01-01"]);
  assert.deepEqual(days("2027-07-01T03:30:00.000Z", "2027-07-01T04:00:00.000Z"), ["2027-06-30"]);
  assert.deepEqual(days("2027-07-01T04:00:00.000Z", "2027-07-01T04:00:00.001Z"), ["2027-07-01"]);
});

test("the 16-hour limit uses elapsed time through the spring gap and repeated autumn hour", () => {
  const spring = "2026-03-08T04:30:00.000Z";
  assert.deepEqual(days(spring, "2026-03-08T20:30:00.000Z"), ["2026-03-07", "2026-03-08"]);
  assert.deepEqual(days(spring, "2026-03-08T20:30:00.001Z"), []);
  assert.deepEqual(days("2026-11-01T05:50:00.000Z", "2026-11-01T06:10:00.000Z"), ["2026-11-01"]);
  assert.deepEqual(days("2026-11-01T03:30:00.000Z", "2026-11-01T20:00:00.000Z"), []);
});

test("invalid periods and noncanonical timestamps offer no date", () => {
  const start = "2027-03-01T04:00:00.000Z", end = "2027-03-01T05:00:00.000Z";
  assert.deepEqual(days(start, start), []);
  assert.deepEqual(days(end, start), []);
  for (const value of [null, undefined, "2027-02-29T04:30:00.000Z", "2027-03-01T04:30:00Z",
    "2027-03-01T04:30:00.000+00:00", ["2027-03-01T04:30:00.000Z"]]) {
    assert.deepEqual(days(start, value), []);
    assert.deepEqual(days(value, end), []);
  }
});

const shift = {
  id: "de3259ab-129f-4610-8301-000000000001", title: "Quart de nuit", site_label: "Site test",
  starts_at: "2026-11-01T03:30:00.000Z", ends_at: "2026-11-01T07:30:00.000Z", status: "scheduled"
};
const other = { ...shift, id: "de3259ab-129f-4610-8301-000000000002" };
const selection = { id: shift.id, updated_at: "2026-10-31T18:00:00.000Z" };
const notice = { ...shift, kind: "changed", updated_at: selection.updated_at };
const page = { day: "2026-11-01", assignments: [shift], updates: [notice] };

test("an exact notice locates the shift on either occupied day, independent of the title", () => {
  assert.equal(noticePosition(page, selection), "here");
  assert.equal(noticePosition({ ...page, day: "2026-10-31" }, selection), "here");
  assert.equal(noticePosition({ ...page, assignments: [other] }, selection), "other");
  assert.equal(noticePosition({ ...page, assignments: [] }, selection), "other");
});

test("missing or superseded notices take precedence over a matching assignment", () => {
  assert.equal(noticePosition({ ...page, updates: [] }, selection), "missing");
  assert.equal(noticePosition({ ...page, updates: [{ ...notice, id: other.id }] }, selection), "missing");
  assert.equal(noticePosition(page, { ...selection, id: selection.id.toUpperCase() }), "missing");
  const newer = { ...notice, updated_at: "2026-10-31T18:00:00.001Z" };
  assert.equal(noticePosition({ ...page, updates: [newer] }, selection), "changed");
  const moved = { ...notice, ends_at: "2026-11-01T04:00:00.000Z" };
  assert.equal(noticePosition({ ...page, assignments: [], updates: [moved] }, selection), "changed");
});
