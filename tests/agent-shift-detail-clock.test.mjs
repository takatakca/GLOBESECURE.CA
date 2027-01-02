import test from "node:test";
import assert from "node:assert/strict";
import { agentShiftDetail } from "../lib/agent-history.mjs";

function checkShift(started_at, stopped_at, hours, localStart, localStop) {
  const row = {
    id: "123e4567-e89b-42d3-a456-426614174000",
    started_at, stopped_at, hours, review_status: "approved"
  };
  assert.deepEqual(agentShiftDetail(row), {
    reference: row.id,
    start: { utc: started_at, montreal: localStart },
    stop: { utc: stopped_at, montreal: localStop }
  });
}

test("the two Montréal occurrences of 01:30 retain distinct offsets and UTC instants", () => {
  checkShift("2024-11-03T05:30:00.007Z", "2024-11-03T06:30:00.007Z", 1,
    "2024-11-03 01:30:00.007 UTC-04:00", "2024-11-03 01:30:00.007 UTC-05:00");
});

test("a millisecond at the spring transition skips the missing Montréal hour", () => {
  checkShift("2024-03-10T06:59:59.999Z", "2024-03-10T07:00:00.000Z", 0,
    "2024-03-10 01:59:59.999 UTC-05:00", "2024-03-10 03:00:00.000 UTC-04:00");
});

test("a UTC New Year's shift crosses local midnight five hours later", () => {
  checkShift("2025-01-01T04:00:00.000Z", "2025-01-01T05:00:00.000Z", 1,
    "2024-12-31 23:00:00.000 UTC-05:00", "2025-01-01 00:00:00.000 UTC-05:00");
});

test("distinct milliseconds within one second survive rounding to zero hours", () => {
  checkShift("2024-07-01T16:21:30.123Z", "2024-07-01T16:21:30.124Z", 0,
    "2024-07-01 12:21:30.123 UTC-04:00", "2024-07-01 12:21:30.124 UTC-04:00");
});
