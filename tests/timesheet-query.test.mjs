import assert from "node:assert/strict";
import test from "node:test";
import { agentTimesheetPeriod, supervisorTimesheetQuery, timesheetPeriod } from "../lib/timesheets.mjs";

const now = Date.parse("2027-01-01T00:03:00Z");
const supervisor = query => supervisorTimesheetQuery(new URLSearchParams(query), now);
const agent = query => agentTimesheetPeriod(new URLSearchParams(query), now);

test("default and one-sided intervals preserve their original UTC boundaries", () => {
  const full = timesheetPeriod("2026-12-02", "2027-01-01", now);
  const mine = timesheetPeriod("2026-12-03", "2027-01-01", now);
  assert.deepEqual(supervisor(""), { period: full, format: "json" });
  assert.deepEqual(supervisor("format=csv"), { period: full, format: "csv" });
  assert.deepEqual(agent("format=json"), mine);
  for (const query of ["start=2026-12-02", "end=2027-01-01"]) {
    assert.deepEqual(supervisor(query).period, full);
    assert.deepEqual(agent(query), full);
  }
});

test("both formats use the same explicit inclusive dates and only supervision allows export", () => {
  for (const [start, end] of [["2024-02-29", "2024-02-29"], ["2026-10-01", "2027-01-01"]]) {
    const query = "end=" + end + "&start=" + start;
    const period = timesheetPeriod(start, end, now);
    assert.ok(period);
    assert.deepEqual(supervisor(query + "&format=json"), { period, format: "json" });
    assert.deepEqual(supervisor("format=csv&" + query), { period, format: "csv" });
    assert.deepEqual(agent(query), period);
    assert.equal(agent(query + "&format=csv"), null);
  }
  assert.equal(supervisor("start=2026-09-30&end=2027-01-01&format=csv"), null);
});

test("neither endpoint ignores invalid, repeated or unsupported parameters", () => {
  for (const query of [
    "start=", "end=", "format=", "format=JSON", "format=%20", "limit=1", "status=approved",
    "agent_sub=other", "tenant_id=other", "unexpected=", "from=2026-12-12", "start[]=2026-12-01",
    "format=json&format=csv", "format=json&%66ormat=json", "start=2026-12-02&%73tart=2026-12-02",
    "end=2026-12-31&end=2027-01-01", "start=0000-01-01&end=0000-01-02",
    "start=2026-12-32", "start=2026-02-29&end=2026-03-01", "start=2026-12-01&end=2026-11-30"
  ]) {
    assert.equal(agent(query), null, query);
    assert.equal(supervisor(query), null, query);
  }
  assert.equal(timesheetPeriod(["2026-12-02"], "2027-01-01", now), null);
  assert.equal(timesheetPeriod("", "2027-01-01", now), null);
});
