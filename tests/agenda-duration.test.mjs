import assert from "node:assert/strict";
import test from "node:test";
import { formatPlannedDuration, plannedAssignment } from "../lib/agenda-duration.mjs";

const row = {
  status: "scheduled",
  starts_at: "2027-01-02T05:00:00.000Z",
  ends_at: "2027-01-02T21:00:00.000Z"
};
const day = "2027-01-02";
const maxMs = 16 * 3600000;

test("a cancelled assignment has no planned duration, even within the original hours", () => {
  for (const instant of ["2027-01-02T04:59:59.999Z", row.starts_at, row.ends_at]) {
    assert.deepEqual(plannedAssignment({ ...row, status: "cancelled" }, instant, day),
      { phase: "cancelled", totalMs: null, dayMs: null });
  }
});

test("the server check, canonical endpoints and 16 elapsed hours bound the plan", () => {
  assert.deepEqual(plannedAssignment(row, row.starts_at, day), { phase: "current", totalMs: maxMs, dayMs: maxMs });
  for (const changes of [
    { status: "completed" }, { starts_at: row.ends_at }, { ends_at: "2027-01-02T21:00:00.001Z" },
    { ends_at: "2027-01-02T04:59:59.999Z" }, { starts_at: "2027-01-02T00:00:00-05:00" }
  ]) assert.equal(plannedAssignment({ ...row, ...changes }, row.starts_at), null);
  for (const checked of [undefined, null, "2027-02-29T00:00:00.000Z"]) {
    assert.equal(plannedAssignment(row, checked), null);
  }
  for (const outside of ["2027-01-01", "2027-01-03", "2027-02-29", ""]) {
    assert.equal(plannedAssignment(row, row.starts_at, outside), null);
  }
});

test("duration labels preserve fractional seconds without rounding up a shift", () => {
  for (const [value, label] of [
    [1, "0,001 s"], [59999, "59,999 s"], [60000, "1 min"], [3600000, "1 h"],
    [3900125, "1 h 5 min 0,125 s"], [maxMs, "16 h"]
  ]) assert.equal(formatPlannedDuration(value), label);
  for (const invalid of [0, null, NaN, -1, 0.5, maxMs + 1]) {
    assert.equal(formatPlannedDuration(invalid), "Durée indisponible");
  }
});
