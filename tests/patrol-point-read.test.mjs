import test from "node:test";
import assert from "node:assert/strict";
import { loadPatrolPoints } from "../lib/patrol-point-page.mjs";

const siteId = "517d7cd1-d023-48ae-a765-e87a624932c6";
const cursor = "85ecb060-b95e-46f6-a069-f96fad53c7ea";
const scope = { siteId, siteName: "Site synthétique", seenIds: [cursor], before: "2027-01-01T01:00:00.001Z" };
const point = {
  id: "87a19bfa-f7de-48bd-83eb-d6823e35b32e", label: "Accès nord",
  active: true, site_active: true, site_id: siteId, site_name: scope.siteName,
  created_at: "2027-01-01T01:00:00.000Z", version: "2027-01-01T01:00:00.000001Z",
};
const data = { checkpoints: [point], next_after: null, visits: [] };
const ok = { status: 200, json: async () => data,
  headers: new Headers({ "Content-Type": "application/json", "Cache-Control": "private, no-store" }) };

function deadline() {
  const timers = new Map();
  return {
    setTimeout(callback, delay) { timers.set(callback, delay); return callback; },
    clearTimeout(callback) { timers.delete(callback); },
    expire() {
      assert.deepEqual([...timers.values()], [15000]);
      for (const callback of timers.keys()) callback();
    },
    check() { assert.equal(timers.size, 0); },
  };
}

test("only the site and last boundary go to the directory", async () => {
  const clock = deadline();
  let sent;
  const request = async (url, options) => { sent = { url, options }; return ok; };
  const result = await loadPatrolPoints(scope, new AbortController().signal, { request, clock });
  assert.equal(sent.url, "/api/supervision/patrol?siteId=" + siteId + "&after=" + cursor);
  const { signal, ...options } = sent.options;
  assert.deepEqual(options, { redirect: "error", mode: "same-origin", credentials: "same-origin", cache: "no-store" });
  assert.equal(signal.aborted, true);
  assert.deepEqual(result, {
    points: [{ id: point.id, label: point.label, version: point.version }], next: null, before: point.created_at,
  });
  clock.check();
});

test("errors, redirects, a newer page boundary and invalid JSON publish no options", async () => {
  const clock = deadline();
  for (const response of [
    { ...ok, status: 404 }, { ...ok, status: 206 }, { ...ok, redirected: true },
    { ...ok, headers: new Headers({ "Content-Type": "application/json", "Cache-Control": "private" }) },
    { ...ok, json: async () => { throw new SyntaxError(); } },
    { ...ok, json: async () => ({ ...data, checkpoints: [{ ...point, created_at: "2027-01-01T01:00:00.002Z" }] }) },
  ]) {
    const request = async () => response;
    assert.equal(await loadPatrolPoints(scope, new AbortController().signal, { request, clock }), null);
    clock.check();
  }
});

for (const stage of ["headers", "body"]) {
  for (const reason of ["timeout", "navigation"]) {
    test(reason + " releases a stalled " + stage + " read even when the transport ignores abort", async () => {
      const clock = deadline();
      const owner = new AbortController();
      const started = Promise.withResolvers();
      const waiting = Promise.withResolvers();
      let calls = 0;
      const request = async (_url, { signal }) => {
        calls++;
        if (stage === "headers") {
          started.resolve(signal);
          return waiting.promise;
        }
        return { ...ok, json() { started.resolve(signal); return waiting.promise; } };
      };
      const result = loadPatrolPoints(scope, owner.signal, { request, clock });
      const transport = await started.promise;
      if (reason === "navigation") owner.abort();
      else clock.expire();
      assert.equal(await result, null);
      assert.equal(transport.aborted, true);
      assert.equal(owner.signal.aborted, reason === "navigation");
      clock.check();
      waiting.resolve(stage === "headers" ? ok : data);
      assert.equal(await result, null);
      assert.equal(calls, 1);
    });
  }
}
