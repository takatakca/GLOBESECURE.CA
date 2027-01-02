import test from "node:test";
import assert from "node:assert/strict";
import { agentTimesheetPeriod, timesheetEntries } from "../lib/timesheets.mjs";

const now = Date.parse("2027-01-02T00:03:00Z");
const range = text => agentTimesheetPeriod(new URLSearchParams(text), now);

test("default history contains 30 UTC dates across the year boundary", () => {
  const period = range("");
  assert.equal(period.startDay, "2026-12-04");
  assert.equal(period.endDay, "2027-01-02");
  assert.equal((Date.parse(period.until) - Date.parse(period.start)) / 86400000, 30);
});

test("explicit dates remain bounded and unambiguous", () => {
  assert.ok(range("start=2026-10-02&end=2027-01-02"));
  assert.equal(range("start=2026-10-01&end=2027-01-02"), null);
  for (const query of ["start=", "end=", "start=2027-01-01&start=2027-01-01",
    "end=2027-01-02&end=2027-01-01", "start=2026-02-29", "end=2026-12-01&start=2026-12-02"])
    assert.equal(range(query), null);
});

test("agent history needs neither supervisor identity nor approval version", () => {
  const period = range("start=2026-12-31&end=2026-12-31");
  const shift = { id: "test", started_at: "2026-12-31T23:30:00Z", stopped_at: "2027-01-01T00:30:00Z",
    hours: 1, review_status: "revoked" };
  const payload = { period: { start: period.startDay, end: period.endDay }, entries: [shift] };
  assert.equal(timesheetEntries(payload, period, 500), payload.entries);
  assert.equal(timesheetEntries(payload, range(""), 500), null);
  const entries = Array.from({ length: 501 }, (_, i) => ({ ...shift, id: String(i) }));
  assert.equal(timesheetEntries({ ...payload, entries }, period, 500), null);
  assert.equal(timesheetEntries({ ...payload, entries: entries.slice(1) }, period, 500).length, 500);
});
