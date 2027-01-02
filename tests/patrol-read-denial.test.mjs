import test from "node:test";
import assert from "node:assert/strict";
import { readPatrolJson } from "../lib/patrol-read.mjs";
import { preparePatrolCsv } from "../lib/patrol-export.mjs";

const path = "/api/supervision/patrol/schedule";
const report = { period: null, checked_at: "2027-01-01T12:00:00.000Z", plans: [] };

function begin(csv, owner = new AbortController()) {
  const reply = Promise.withResolvers();
  const calls = [], denials = [];
  const timers = new Map();
  const clock = {
    setTimeout(fn) { timers.set(0, fn); return 0; },
    clearTimeout(id) { timers.delete(id); }
  };
  function request(_, options) {
    calls.push(options);
    return reply.promise;
  }
  function onDenied(...args) { denials.push(args); }
  const result = csv
    ? preparePatrolCsv(report, owner.signal, { request, clock, onDenied })
    : readPatrolJson(path, owner.signal, request, clock, onDenied);
  function respond(status, redirected = false) {
    const response = Response.json({ error: "private fixture" }, { status });
    if (redirected) Object.defineProperty(response, "redirected", { value: true });
    reply.resolve(response);
    return response;
  }
  return { calls, denials, timers, result, owner, respond, reject: reply.reject };
}

for (const csv of [false, true]) {
  const name = csv ? "CSV preparation" : "patrol read";
  test(name + " reports a direct 401 or 403 exactly once without exposing the response", async () => {
    for (const status of [401, 403]) {
      const run = begin(csv);
      const response = run.respond(status);
      assert.deepEqual(await run.result, csv ? null : { status });
      assert.deepEqual(run.denials, [[]]);
      assert.equal(response.bodyUsed, false);
      assert.equal(run.calls.length, 1);
      assert.equal(run.timers.size, 0);
    }
  });

  test(name + " does not withdraw access for redirects or ordinary failures", async () => {
    for (const [status, redirected] of [[401, true], [403, true], [404, false], [503, false]]) {
      const run = begin(csv);
      const response = run.respond(status, redirected);
      assert.deepEqual(await run.result, csv ? null : { status: redirected ? 0 : status });
      assert.deepEqual(run.denials, []);
      assert.equal(response.bodyUsed, false);
    }
    const offline = begin(csv);
    offline.reject(new Error("offline"));
    assert.deepEqual(await offline.result, csv ? null : { status: 0 });
    assert.deepEqual(offline.denials, []);
  });

  test(name + " ignores denials after a read is cancelled, superseded or timed out", async () => {
    const owner = new AbortController();
    owner.abort();
    const skipped = begin(csv, owner);
    assert.deepEqual(await skipped.result, csv ? null : { status: 0 });
    assert.deepEqual(skipped.calls, []);
    assert.deepEqual(skipped.denials, []);
    for (const reason of ["cancel", "queued", "timeout"]) {
      const run = begin(csv);
      const queued = reason === "queued" && run.respond(401);
      if (reason === "timeout") run.timers.get(0)();
      else run.owner.abort();
      assert.deepEqual(await run.result, csv ? null : { status: 0 });
      assert.equal(run.calls[0].signal.aborted, true);
      const response = queued || run.respond(403);
      await Promise.resolve();
      assert.equal(response.bodyUsed, false);
      assert.deepEqual(run.denials, []);
      assert.equal(run.calls.length, 1);
      assert.equal(run.timers.size, 0);
    }
  });
}
