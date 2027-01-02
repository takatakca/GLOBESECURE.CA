import test from "node:test";
import assert from "node:assert/strict";
import { timesheetJson } from "./fixtures/timesheet-response.mjs";
import { setImmediate as settle } from "node:timers/promises";
import { watchAgentPeriod, watchSupervisorPeriod } from "../lib/visible-timesheet.mjs";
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

function trackedFixture() {
  const f = fixture();
  const events = [];
  return {
    ...f, events,
    flush(callback) {
      events.push("flush");
      callback();
      events.push("end");
    },
    publish(value) {
      events.push(value === null ? "clear" : value.denied ? "deny" : "result");
      value?.signal?.addEventListener("abort", () => events.push("abort"), { once: true });
      f.publish(value);
    }
  };
}

for (const operation of ["decision", "export"]) {
  test("a pending " + operation + " expires with its review, only the period is read on return", async () => {
    const f = fixture();
    const stop = watchSupervisorPeriod(period, f.publish, f);
    await settle();
    f.calls[0].resolve(timesheetJson(report));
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
    f.calls[2].resolve(timesheetJson({ ...report, entries: [] }));
    await settle();
    f.calls[1].resolve(timesheetJson(operation === "decision"
      ? { ok: true, shiftId: row.id, reviewVersion: "1", status: "approved" } : report));
    await settle();
    assert.deepEqual(f.results.at(-1).entries, []);
    assert.equal(f.results.length, 3);
    assert.equal(f.calls.length, 3);
    stop();
  });
}

test("an edited period is inactive and a restored read cannot reuse prior rows on overflow or access loss", async () => {
  const f = trackedFixture();
  watchSupervisorPeriod(null, f.publish, f);
  await settle();
  assert.equal(f.calls.length, 0);
  const stop = watchSupervisorPeriod(period, f.publish, f);
  await settle();
  f.calls[0].resolve(timesheetJson(report));
  await settle();
  for (const [status, expected] of [[422, { overflow: true }], [503, { unavailable: true }], [403, { denied: true }]]) {
    f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    assert.equal(f.results.at(-1), null);
    await settle();
    f.events.length = 0;
    f.calls.at(-1).resolve(new Response(null, { status }));
    await settle();
    assert.deepEqual(f.results.at(-1), expected);
    assert.deepEqual(f.events, status === 403 ? ["flush", "deny", "end"] : ["result"]);
  }
  stop();
});

test("the returning agent only sees a new, independently validated history", async () => {
  const f = fixture();
  const stop = watchAgentPeriod(period, f.publish, f);
  await settle();
  f.calls[0].resolve(timesheetJson({ period: dates, entries: [entry] }));
  await settle();
  assert.deepEqual(f.results[0].value.entries, [entry]);
  f.hide(true);
  assert.equal(f.results.at(-1), null);
  f.hide(false);
  await settle();
  assert.equal(f.calls[1].url, "/api/agent/timesheets?start=2025-01-02&end=2025-01-03");
  f.calls[1].resolve(timesheetJson({ period: dates, entries: [row] }));
  await settle();
  assert.ok(f.results.at(-1).value.error);
  assert.equal(f.results.at(-1).value.entries, undefined);
  stop();
});

for (const [role, watch, data] of [
  ["agent", watchAgentPeriod, { period: dates, entries: [entry] }],
  ["supervisor", watchSupervisorPeriod, report],
]) {
  test(role + " aborts the prior view before synchronously clearing it on departure or cached restore", async () => {
    for (const trigger of ["hidden", "pagehide", "pageshow"]) {
      const f = trackedFixture();
      const stop = watch(period, f.publish, f);
      await settle();
      f.calls[0].resolve(timesheetJson(data));
      await settle();
      assert.deepEqual(f.events, ["result"]);
      if (trigger === "hidden") f.hide(true);
      else f.win.dispatchEvent(Object.assign(new Event(trigger), { persisted: true }));
      assert.deepEqual(f.events, ["result", "abort", "flush", "clear", "end"], trigger);
      if (trigger === "hidden") f.hide(false);
      if (trigger === "pagehide") f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      await settle();
      assert.equal(f.calls.length, 2);
      f.calls[1].resolve(timesheetJson(data));
      await settle();
      assert.deepEqual(f.events, ["result", "abort", "flush", "clear", "end", "result"]);
      stop();
    }
  });

  test(role + " ignores late refusals from a replaced or stopped read", async () => {
    const f = trackedFixture();
    const stop = watch(period, f.publish, f);
    await settle();
    f.hide(true);
    assert.equal(f.calls[0].signal.aborted, true);
    f.win.dispatchEvent(new Event("pagehide"));
    f.hide(false);
    f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await settle();
    assert.equal(f.calls.length, 2);
    f.calls[0].resolve(new Response(null, { status: 403 }));
    await settle();
    assert.equal(f.calls[1].signal.aborted, false);
    stop();
    assert.equal(f.calls[1].signal.aborted, true);
    f.calls[1].resolve(new Response(null, { status: 401 }));
    f.hide(true);
    f.hide(false);
    f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await settle();
    assert.deepEqual(f.events, ["flush", "clear", "end"]);
    assert.equal(f.calls.length, 2);
  });

  test(role + " stops refreshing after a direct refusal until a new period request", async () => {
    for (const status of [401, 403]) {
      const f = trackedFixture();
      const stop = watch(period, f.publish, f);
      await settle();
      f.calls[0].resolve(new Response(null, { status }));
      await settle();
      f.hide(true);
      f.hide(false);
      f.win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
      await settle();
      assert.deepEqual(f.results, [{ denied: true }]);
      assert.deepEqual(f.events, ["flush", "deny", "end"]);
      assert.equal(f.calls.length, 1);
      stop();
      const retry = watch(period, f.publish, f);
      await settle();
      assert.deepEqual(f.calls.map(call => call.method), ["GET", "GET"]);
      f.calls[1].resolve(timesheetJson(data));
      await settle();
      assert.equal(f.results.at(-1).signal.aborted, false);
      retry();
    }
  });
}

test("a refusal from a review action can only retire the exact visible period that started it", async () => {
  const f = trackedFixture();
  const stop = watchSupervisorPeriod(period, f.publish, f);
  await settle();
  f.calls[0].resolve(timesheetJson(report));
  await settle();
  const previous = f.results[0];
  f.hide(true);
  f.hide(false);
  await settle();
  f.calls[1].resolve(timesheetJson(report));
  await settle();
  const current = f.results.at(-1);
  previous.denyAccess();
  assert.equal(f.results.at(-1), current);
  assert.equal(current.signal.aborted, false);
  assert.deepEqual(f.events, ["result", "abort", "flush", "clear", "end", "result"]);
  f.events.length = 0;
  current.denyAccess();
  assert.deepEqual(f.events, ["abort", "flush", "deny", "end"]);
  current.denyAccess();
  assert.equal(current.signal.aborted, true);
  f.hide(true);
  f.hide(false);
  await settle();
  assert.deepEqual(f.results.slice(3), [{ denied: true }]);
  assert.deepEqual(f.events, ["abort", "flush", "deny", "end"]);
  assert.equal(f.calls.length, 2);
  stop();
});
