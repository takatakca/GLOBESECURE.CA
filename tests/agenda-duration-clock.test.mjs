import test from "node:test";
import assert from "node:assert/strict";
import { plannedAssignment } from "../lib/agenda-duration.mjs";

const hour = 3_600_000;
const shift = (starts_at, ends_at) => ({ starts_at, ends_at, status: "scheduled" });
const move = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString();

// Both shifts run from 22:00 to 04:00 Montréal time across the clock change.
for (const [previous, day, next, start, end, midnight, hours] of [
  ["2026-03-07", "2026-03-08", "2026-03-09", "2026-03-08T03:00:00.000Z",
    "2026-03-08T08:00:00.000Z", "2026-03-09T04:00:00.000Z", 5],
  ["2026-10-31", "2026-11-01", "2026-11-02", "2026-11-01T02:00:00.000Z",
    "2026-11-01T09:00:00.000Z", "2026-11-02T05:00:00.000Z", 7]
]) {
  test(day + " splits the overnight shift by actual elapsed time across the Montréal clock change", () => {
    const row = shift(start, end);
    const checkedAt = move(start, 3 * hour);
    const totalMs = hours * hour;
    assert.deepEqual(plannedAssignment(row, checkedAt), { phase: "current", totalMs, dayMs: null });
    assert.deepEqual(plannedAssignment(row, checkedAt, previous), { phase: "current", totalMs, dayMs: 2 * hour });
    assert.deepEqual(plannedAssignment(row, checkedAt, day), { phase: "current", totalMs, dayMs: (hours - 2) * hour });
    assert.equal(plannedAssignment(row, checkedAt, next), null);
  });

  test(day + " ends at local midnight with no duplicate millisecond on the following day", () => {
    const before = move(midnight, -1);
    const ending = shift(move(midnight, -hour), midnight);
    assert.deepEqual(plannedAssignment(ending, before, day), { phase: "current", totalMs: hour, dayMs: hour });
    assert.equal(plannedAssignment(ending, before, next), null);
    assert.equal(plannedAssignment(shift(midnight, move(midnight, hour)), before, day), null);
    const across = shift(before, move(midnight, 2));
    assert.deepEqual(plannedAssignment(across, midnight, day), { phase: "current", totalMs: 3, dayMs: 1 });
    assert.deepEqual(plannedAssignment(across, midnight, next), { phase: "current", totalMs: 3, dayMs: 2 });
  });
}

test("01:50 to the second 01:10 is twenty minutes, with phase determined by the UTC instant", () => {
  const row = shift("2026-11-01T05:50:00.125Z", "2026-11-01T06:10:00.125Z");
  for (const [checkedAt, phase] of [
    [move(row.starts_at, -1), "upcoming"], [row.starts_at, "current"],
    [move(row.ends_at, -1), "current"], [row.ends_at, "past"]
  ]) {
    assert.deepEqual(plannedAssignment(row, checkedAt, "2026-11-01"), {
      phase, totalMs: 1_200_000, dayMs: 1_200_000
    });
  }
});
