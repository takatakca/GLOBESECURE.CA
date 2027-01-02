import test from "node:test";
import assert from "node:assert/strict";
import { agentTimesheetResponse, supervisorTimesheetResponse } from "../lib/timesheet-response.mjs";
import { exportTimesheets, timesheetPeriod } from "../lib/timesheets.mjs";

const range = { start: "2024-02-28", end: "2024-02-29" };
const period = timesheetPeriod(range.start, range.end, Date.parse("2024-03-01T12:00:00Z"));
const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const shift = {
  id: id(2), started_at: "2024-02-29T23:00:00.123Z", stopped_at: "2024-03-01T01:00:00.123Z",
  hours: 2, review_status: "approved"
};
const reviewed = { ...shift, agent_sub: '=SUM("A",1)', review_version: "9007199254740993" };
const direct = { ...reviewed, review_version: null };
const agent = rows => agentTimesheetResponse(rows, period);
const supervisor = rows => supervisorTimesheetResponse(rows, period, "json");
const csv = rows => supervisorTimesheetResponse(rows, period, "csv");
const pg = row => Object.freeze({
  ...row, started_at: new Date(row.started_at), stopped_at: new Date(row.stopped_at)
});

test("empty periods still require the exact requested UTC bounds", () => {
  assert.deepEqual(agent([]), { period: range, entries: [] });
  assert.deepEqual(supervisor([]), { period: range, entries: [], limit: 2000 });
  assert.deepEqual(csv([]), { csv: exportTimesheets([]) });
  for (const invalid of [null, {}, { ...period, start: period.until }, { ...period, endDay: range.start }]) {
    assert.equal(agentTimesheetResponse([], invalid), null);
    assert.equal(supervisorTimesheetResponse([], invalid, "json"), null);
    assert.equal(supervisorTimesheetResponse([], invalid, "csv"), null);
  }
});

test("PostgreSQL dates and canonical strings yield the same role-specific UTC response", () => {
  for (const source of [pg, row => row]) {
    assert.deepEqual(agent([source(shift)]), { period: range, entries: [shift] });
    assert.deepEqual(supervisor([source(reviewed)]), { period: range, entries: [reviewed], limit: 2000 });
    assert.deepEqual(csv([source(direct)]), { csv: exportTimesheets([direct]) });
  }
  assert.deepEqual(csv([pg(direct)]), {
    csv: "\uFEFFagent_sub,started_at,stopped_at,hours,review_status\r\n" +
      '"\'=SUM(""A"",1)","2024-02-29T23:00:00.123Z","2024-03-01T01:00:00.123Z","2","approved"\r\n'
  });
});

test("agent data cannot include supervisor fields or cross the JSON and CSV version contracts", () => {
  for (const extra of [{ agent_sub: reviewed.agent_sub }, { review_version: "1" }, { reviewer_sub: "private" }]) {
    assert.equal(agent([{ ...shift, ...extra }]), null);
  }
  for (const format of [undefined, null, "", "CSV", "xml", ["json"]]) {
    assert.equal(supervisorTimesheetResponse([reviewed], period, format), null);
  }
  for (const review_version of [null, undefined, 1, "01", "-1", "9223372036854775808"]) {
    assert.equal(supervisor([{ ...reviewed, review_version }]), null);
  }
  for (const review_version of ["0", "1", 0, undefined]) {
    assert.equal(csv([{ ...direct, review_version }]), null);
  }
});

for (const [name, project, row, limit] of [
  ["agent", agent, shift, 500], ["supervisor", supervisor, reviewed, 2000], ["CSV", csv, direct, 2000]
]) {
  test(name + " rejects any invalid shift before exposing a partial response", () => {
    const first = { ...row, id: id(1), started_at: period.start, stopped_at: "2024-02-28T02:00:00.000Z" };
    assert.ok(project([pg(row), first]));
    assert.equal(project([first, row]), null);
    assert.equal(project([row, { ...first, id: row.id }]), null);
    for (const change of [
      { hours: 1 }, { review_status: "pending" }, { id: "invalid" }, { note: "private" },
      { started_at: new Date(NaN) }, { stopped_at: null }, { started_at: "2024-02-28T00:00:00Z" },
      { started_at: "2024-02-28T00:00:00.000+00:00" }, { stopped_at: "2024-02-28T01:59:60.000Z" }
    ]) assert.equal(project([row, { ...first, ...change }]), null);
    for (const key of Object.keys(row)) {
      const partial = { ...first };
      delete partial[key];
      assert.equal(project([row, partial]), null, key);
    }
    for (const started_at of ["2024-02-27T23:59:59.999Z", period.until]) {
      assert.equal(project([{ ...row, started_at, stopped_at: started_at, hours: 0 }]), null);
    }
  });

  test(name + " validates the final row at the limit and refuses the overflow sentinel", () => {
    const rows = Array.from({ length: limit }, (_, i) => ({ ...row, id: id(limit - i) }));
    const result = project(rows);
    if (project === csv) assert.deepEqual(result, { csv: exportTimesheets(rows) });
    else assert.deepEqual(result.entries, rows);
    assert.equal(project([...rows, { ...row, id: id(0) }]), null);
    assert.equal(project([...rows.slice(0, -1), { ...rows.at(-1), hours: 3 }]), null);
  });
}
