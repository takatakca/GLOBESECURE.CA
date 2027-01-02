import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { watchSupervisorPeriod } from "../lib/visible-timesheet.mjs";
import { watchVisibleRead } from "../lib/visible-read.mjs";
import { loadAgentHistory } from "../lib/agent-history.mjs";
import { submitReview } from "../lib/timesheet-transport.mjs";
import { reviewDecision } from "../lib/timesheet-review.mjs";
import { prepareTimesheetCsv } from "../lib/timesheet-export.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const period = timesheetPeriod("2025-01-02", "2025-01-03");
const dates = { start: period.startDay, end: period.endDay };
const entry = {
  id: "123e4567-e89b-42d3-a456-426614174000", started_at: "2025-01-02T10:00:00.000Z",
  stopped_at: "2025-01-02T11:00:00.000Z", hours: 1, review_status: "unreviewed"
};
const row = { ...entry, agent_sub: "synthetic", review_version: "0" };
const report = { period: dates, entries: [row], limit: 2000 };

function fixture() {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const win = new EventTarget();
  const calls = [], results = [];
  function request(url, { method, signal }) {
    const deferred = Promise.withResolvers();
    calls.push({ method, url, signal, resolve: deferred.resolve });
    return deferred.promise;
  }
  return {
    doc, win, calls, results, request, publish: value => results.push(value),
    hide(hidden) { doc.hidden = hidden; doc.dispatchEvent(new Event("visibilitychange")); }
  };
}

for (const operation of ["decision", "export"]) {
  test("a pending " + operation + " expires with its review, only the period is read on return", async () => {
    const f = fixture();
    const stop = watchSupervisorPeriod(period, f.publish, f);
    await settle();
    f.calls[0].resolve(Response.json(report));
    await settle();
    const view = f.results[0];
    const options = { signal: view.signal, request: f.request };
    const action = operation === "decision"
      ? submitReview(reviewDecision(view.entries[0]), options) : prepareTimesheetCsv(view, options);
    assert.equal(f.calls.length, 2);
    f.hide(true);
    assert.equal(view.signal.aborted, true);
    assert.equal(f.calls[1].signal.aborted, true);
    assert.equal(f.results.at(-1), null);
    assert.equal(await action, null);
    f.hide(false);
    await settle();
    assert.deepEqual(f.calls.map(c => c.method), ["GET", operation === "decision" ? "POST" : "GET", "GET"]);
    assert.equal(f.calls[2].url, "/api/supervision/timesheets?start=2025-01-02&end=2025-01-03");
    f.calls[2].resolve(Response.json({ ...report, entries: [] }));
    await settle();
    f.calls[1].resolve(Response.json(operation === "decision"
      ? { ok: true, shiftId: row.id, reviewVersion: "1", status: "approved" } : report));
    await settle();
    assert.deepEqual(f.results.at(-1).entries, []);
    assert.equal(f.results.length, 3);
    assert.equal(f.calls.length, 3);
    stop();
  });
}

test("an edited period is inactive and a restored read cannot reuse prior rows on overflow or access loss", async () => {
  const f = fixture();
  watchSupervisorPeriod(null, f.publish, f);
  await settle();
  assert.equal(f.calls.length, 0);
  const stop = watchSupervisorPeriod(period, f.publish, f);
  await settle();
  f.calls[0].resolve(Response.json(report));
  await settle();
  for (const [status, expected] of [[422, { overflow: true }], [403, { unavailable: true }]]) {
    f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    assert.equal(f.results.at(-1), null);
    await settle();
    f.calls.at(-1).resolve(new Response(null, { status }));
    await settle();
    assert.deepEqual(f.results.at(-1), expected);
  }
  stop();
});

test("the returning agent only sees a new, independently validated history", async () => {
  const f = fixture();
  const stop = watchVisibleRead(signal => loadAgentHistory(period, { signal, request: f.request }), f.publish, f);
  await settle();
  f.calls[0].resolve(Response.json({ period: dates, entries: [entry] }));
  await settle();
  assert.deepEqual(f.results[0].value.entries, [entry]);
  f.hide(true);
  assert.equal(f.results.at(-1), null);
  f.hide(false);
  await settle();
  assert.equal(f.calls[1].url, "/api/agent/timesheets?start=2025-01-02&end=2025-01-03");
  f.calls[1].resolve(Response.json({ period: dates, entries: [row] }));
  await settle();
  assert.ok(f.results.at(-1).value.error);
  assert.equal(f.results.at(-1).value.entries, undefined);
  stop();
});
