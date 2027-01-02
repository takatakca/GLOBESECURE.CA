import test from "node:test";
import assert from "node:assert/strict";
import { timesheetJson } from "./fixtures/timesheet-response.mjs";
import { loadAgentHistory, shorterPeriods } from "../lib/agent-history.mjs";
import { timesheetPeriod } from "../lib/timesheets.mjs";

const now = Date.parse("2027-01-02T00:00:00Z");
const range = (start, end) => timesheetPeriod(start, end, now);
const period = range("2026-12-29", "2027-01-02");
const data = { period: { start: period.startDay, end: period.endDay }, entries: [] };

test("repeated overflow preserves siblings and never loads another period automatically", async () => {
  const calls = [];
  let reads = 0;
  const request = url => {
    calls.push(url);
    return { status: 422, json() { reads++; throw Error("untrusted text"); } };
  };
  const first = await loadAgentHistory(period, { request });
  assert.equal(first.split, true);
  assert.equal(first.entries, undefined);
  assert.deepEqual(calls, ["/api/agent/timesheets?start=2026-12-29&end=2027-01-02"]);
  const parts = shorterPeriods([], period, now);
  const left = range("2026-12-29", "2026-12-30");
  const right = range("2026-12-31", "2027-01-02");
  assert.deepEqual(parts, [left, right]);
  assert.equal((await loadAgentHistory(right, { request })).split, true);
  const more = shorterPeriods(parts, right, now);
  assert.deepEqual(more, [left, range("2026-12-31", "2026-12-31"), range("2027-01-01", "2027-01-02")]);
  const single = await loadAgentHistory(more[1], { request });
  assert.equal(single.split, false);
  assert.match(single.error, /journée/);
  assert.equal(shorterPeriods(more, more[1], now), more);
  assert.equal(calls.length, 3);
  assert.equal(reads, 0);
});

test("only a complete personal JSON response becomes browsable", async () => {
  let options;
  const loaded = await loadAgentHistory(period, {
    request: (_, init) => { options = init; return timesheetJson(data); }
  });
  assert.deepEqual(loaded, { entries: [] });
  assert.equal(options.method, "GET");
  assert.equal(options.mode, "same-origin");
  assert.equal(options.redirect, "error");
  assert.equal(options.cache, "no-store");
  for (const request of [
    () => new Response(JSON.stringify(data), { headers: { "Cache-Control": "no-store" } }), () => timesheetJson(data, { status: 206 }),
    () => timesheetJson({ ...data, internal: "private-value" }),
    () => new Response("private-value", { status: 503 }), () => { throw Error("private-value"); }
  ]) {
    const denied = await loadAgentHistory(period, { request });
    assert.equal(denied.entries, undefined);
    assert.doesNotMatch(denied.error, /private-value/);
  }
  assert.deepEqual(await loadAgentHistory(period, {
    request: () => new Response("private-value", { status: 403 })
  }), { denied: true });
});

for (const stage of ["headers", "body"]) {
  test("agent history can replace or expire a stalled " + stage + " read", async () => {
    for (const replace of [true, false]) {
      const timers = new Map();
      const clock = {
        setTimeout(callback, ms) { timers.set(0, { callback, ms }); return 0; },
        clearTimeout(id) { timers.delete(id); }
      };
      const entered = Promise.withResolvers();
      const late = Promise.withResolvers();
      const owner = new AbortController();
      let active, reads = 0;
      const reply = {
        status: 200, headers: new Headers({ "Cache-Control": "no-store", "Content-Type": "application/json" }),
        json() { reads++; entered.resolve(); return late.promise; }
      };
      const pending = loadAgentHistory(period, {
        clock, signal: owner.signal, request(_, { signal }) {
          active = signal;
          if (stage === "body") return reply;
          entered.resolve();
          return late.promise;
        }
      });
      await entered.promise;
      assert.equal(timers.get(0).ms, 15000);
      if (replace) owner.abort();
      else timers.get(0).callback();
      const result = await pending;
      if (replace) assert.equal(result, null);
      else assert.match(result.error, /tarde/);
      assert.equal(active.aborted, true);
      assert.equal(timers.size, 0);
      late.resolve(stage === "body" ? data : reply);
      await late.promise;
      assert.equal(reads, stage === "body" ? 1 : 0);
    }
  });
}
