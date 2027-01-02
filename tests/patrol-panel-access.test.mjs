import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { patrolReportPath } from "../lib/patrol-period.mjs";
import { readPatrolJson, retirePatrolAccess, watchPatrolReads } from "../lib/patrol-read.mjs";

const period = { start: "2027-11-07", end: "2027-11-07", hour: "2027-11-07T06:00:00.000Z" };
const paths = ["/api/supervision/assignments", "/api/supervision/patrol", patrolReportPath(period)];

for (const path of paths) {
  test("direct refusal retires the whole panel even with stalled siblings at " + path, async () => {
    const doc = Object.assign(new EventTarget(), { hidden: false });
    const win = new EventTarget();
    const timers = new Set();
    win.setInterval = tick => { timers.add(tick); return tick; };
    win.clearInterval = tick => timers.delete(tick);
    const reader = { current: null };
    const report = { current: { period } };
    const download = new AbortController();
    const exporting = { current: download };
    const calls = [];
    const aborted = [];
    const pending = Promise.withResolvers();
    const done = Promise.withResolvers();
    const request = (url, { signal }) => {
      calls.push(url);
      signal.addEventListener("abort", () => aborted.push(url));
      return url === path ? new Response(null, { status: 403 }) : pending.promise;
    };
    const atAbort = [];
    download.signal.addEventListener("abort", () => atAbort.push(reader.current, report.current, exporting.current));
    const deny = () => retirePatrolAccess(reader, report, exporting);
    reader.current = watchPatrolReads(async signal => {
      await Promise.all(paths.map(url => readPatrolJson(url, signal, request, globalThis, deny)));
      done.resolve(signal.aborted);
    }, () => {}, doc, win);
    const former = reader.current;
    assert.equal(await done.promise, true);
    assert.deepEqual(atAbort, [null, null, null]);
    assert.deepEqual(aborted.sort(), [...paths].sort());
    assert.equal(timers.size, 0);
    assert.equal(getEventListeners(doc, "visibilitychange").length, 0);
    assert.equal(getEventListeners(win, "pageshow").length, 0);
    pending.resolve(Response.json({ plans: [] }));
    win.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    await former.refresh();
    assert.deepEqual(calls, paths);
    // Only an explicit retry creates another owner for the applied hour.
    const manual = [];
    reader.current = watchPatrolReads(() => manual.push(patrolReportPath(period)), () => {}, doc, win);
    assert.deepEqual(manual, [paths[2]]);
    assert.ok(manual[0].includes("06%3A00"));
    assert.equal(timers.size, 1);
    retirePatrolAccess(reader, report, exporting);
    assert.equal(timers.size, 0);
  });
}
