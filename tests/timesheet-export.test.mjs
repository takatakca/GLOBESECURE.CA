import test from "node:test";
import assert from "node:assert/strict";
import { timesheetJson } from "./fixtures/timesheet-response.mjs";
import { prepareTimesheetCsv } from "../lib/timesheet-export.mjs";
import { exportTimesheets, timesheetPeriod } from "../lib/timesheets.mjs";

const range = { start: "2024-02-28", end: "2024-02-29" };
const period = timesheetPeriod(range.start, range.end, Date.parse("2024-03-01T12:00:00.000Z"));
const shift = n => ({
  id: "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0"),
  agent_sub: "agent-" + n, started_at: "2024-02-29T23:00:00.000Z", stopped_at: "2024-03-01T01:00:00.000Z",
  hours: 2, review_status: "approved", review_version: "9007199254740993",
});
const entries = Array.from({ length: 51 }, (_, i) => shift(51 - i));
entries[0].agent_sub = '=SUM("A",1)';
// At the rounding boundary both 2 and 2.01 hours can be valid after serialization.
entries[50].stopped_at = "2024-03-01T01:00:18.000Z";
const report = { period, entries };
const payload = { period: range, entries, limit: 2000 };
const prepare = response => prepareTimesheetCsv(report, { request: async () => response });

test("export rechecks the entire supervisor report in one private JSON read", async () => {
  const calls = [];
  const result = await prepareTimesheetCsv(report, {
    request: async (url, options) => {
      calls.push({ url, ...options });
      return timesheetJson(payload);
    },
  });
  assert.equal(calls.length, 1);
  const [read] = calls;
  assert.equal(read.url, "/api/supervision/timesheets?start=2024-02-28&end=2024-02-29");
  assert.equal(read.method, "GET");
  assert.equal(read.mode, "same-origin");
  assert.equal(read.credentials, "same-origin");
  assert.equal(read.cache, "no-store");
  assert.equal(read.redirect, "error");
  assert.deepEqual(result, { csv: exportTimesheets(entries) });
  const lines = result.csv.split("\r\n");
  assert.equal(lines[0], "\uFEFFagent_sub,started_at,stopped_at,hours,review_status");
  assert.equal(lines[1], '"\'=SUM(""A"",1)","2024-02-29T23:00:00.000Z","2024-03-01T01:00:00.000Z","2","approved"');
  assert.equal(lines[51], '"agent-1","2024-02-29T23:00:00.000Z","2024-03-01T01:00:18.000Z","2","approved"');
  assert.equal(lines.length, 53);
  assert.equal(lines.at(-1), "");
  assert.ok(!result.csv.includes(entries[0].id));
  assert.ok(!result.csv.includes(entries[0].review_version));
});

test("changes on another page require review, even when only the version differs", async () => {
  for (const change of [
    { id: shift(99).id }, { agent_sub: "replacement" }, { review_status: "revoked" },
    { review_version: "9007199254740995" }, { started_at: "2024-02-29T22:59:59.999Z" },
    { stopped_at: "2024-03-01T01:00:17.999Z" }, { hours: 2.01 },
  ]) {
    const fresh = [...entries.slice(0, 50), { ...entries[50], ...change }];
    assert.deepEqual(await prepare(timesheetJson({ ...payload, entries: fresh })), { changed: true }, JSON.stringify(change));
  }
});

test("additions, removals and reordered tied shifts prevent a download", async () => {
  for (const fresh of [
    [shift(52), ...entries], entries.slice(0, 50), [], [entries[1], entries[0], ...entries.slice(2)],
  ]) assert.deepEqual(await prepare(timesheetJson({ ...payload, entries: fresh })), { changed: true });
});

test("an empty period produces only the header and the full limit includes all 2,000 rows", async () => {
  for (const size of [0, 2000]) {
    const rows = Array.from({ length: size }, (_, i) => shift(size - i));
    const result = await prepareTimesheetCsv({ period, entries: rows }, {
      request: () => timesheetJson({ ...payload, entries: rows }),
    });
    assert.deepEqual(result, { csv: exportTimesheets(rows) });
    assert.equal(result.csv.split("\r\n").length, size + 2);
  }
});

test("an invalid prior review or an already abandoned export starts no request", async () => {
  let calls = 0;
  const request = async () => { calls++; return timesheetJson(payload); };
  for (const invalid of [
    null, { ...report, period: { ...period, until: period.start } },
    { ...report, entries: [shift(1), shift(1)] }, { ...report, entries: [{ ...shift(1), hours: -1 }] },
  ]) assert.equal(await prepareTimesheetCsv(invalid, { request }), null);
  assert.equal(await prepareTimesheetCsv(report, { request, signal: AbortSignal.abort() }), null);
  assert.equal(calls, 0);
});

test("only the explicit overflow response recommends splitting the period", async () => {
  assert.deepEqual(await prepare(new Response(null, { status: 422 })), { overflow: true });
  for (const bad of [
    { ...payload, limit: 500 }, { ...payload, period: { ...range, end: "2024-03-01" } },
    { ...payload, entries: [shift(1), shift(1)] }, { ...payload, entries: [{ ...shift(1), hours: 4 }] },
    { ...payload, entries: [...entries.slice(0, 50), { ...entries[50], review_version: "01" }] },
  ]) assert.equal(await prepare(timesheetJson(bad)), null);
  assert.deepEqual(await prepare(new Response(null, { status: 403 })), { denied: true });
  for (const response of [new Response(null, { status: 503 }),
    new Response(JSON.stringify(payload), { headers: { "Cache-Control": "no-store" } }),
    new Response("{", { headers: { "Cache-Control": "no-store", "Content-Type": "application/json" } })]) {
    assert.equal(await prepare(response), null);
  }
});

for (const stage of ["headers", "body"]) {
  test("late " + stage + " cannot produce a CSV after timeout or caller abort", async () => {
    for (const cancel of [false, true]) {
      const owner = new AbortController();
      const entered = Promise.withResolvers();
      const late = Promise.withResolvers();
      const timers = new Map();
      const clock = {
        setTimeout(fn, delay) { timers.set(0, { fn, delay }); return 0; },
        clearTimeout(id) { timers.delete(id); },
      };
      let calls = 0, reads = 0, child;
      const response = {
        status: 200, headers: new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" }),
        json() { reads++; entered.resolve(); return late.promise; },
      };
      const pending = prepareTimesheetCsv(report, {
        clock, signal: owner.signal, request(_, { signal }) {
          calls++;
          child = signal;
          if (stage === "body") return response;
          entered.resolve();
          return late.promise;
        },
      });
      await entered.promise;
      assert.equal(timers.get(0).delay, 15000);
      if (cancel) owner.abort();
      else timers.get(0).fn();
      assert.equal(await pending, null);
      assert.equal(child.aborted, true);
      assert.equal(timers.size, 0);
      late.resolve(stage === "body" ? payload : response);
      await late.promise;
      assert.equal(await pending, null);
      assert.equal(reads, stage === "body" ? 1 : 0);
      assert.equal(calls, 1);
    }
  });
}
