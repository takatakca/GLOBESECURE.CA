import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readPatrolJson } from "../lib/patrol-read.mjs";

const path = "/api/supervision/patrol/schedule";
const data = { plans: [], period: null };

// Neither pending promise reacts to abort. The read must settle independently.
function begin(parent = new AbortController(), throwOnRequest = false) {
  const headers = Promise.withResolvers();
  const body = Promise.withResolvers();
  const requested = Promise.withResolvers();
  const reading = Promise.withResolvers();
  const calls = [];
  let reads = 0;
  const timers = new Map();
  const delays = [];
  const clock = {
    setTimeout(fn, ms) {
      const id = delays.push(ms);
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  function request(url, options) {
    calls.push({ url, ...options });
    requested.resolve(options.signal);
    if (throwOnRequest) throw new Error("request failed");
    return headers.promise;
  }
  function respond(status = 200, redirected = false, fields = { "Content-Type": "application/json" }) {
    headers.resolve({
      status, redirected, ok: status >= 200 && status < 300, headers: new Headers(fields),
      json() {
        reads++;
        reading.resolve();
        return body.promise;
      },
    });
  }
  const result = readPatrolJson(path, parent.signal, request, clock);
  return {
    result, parent, body, respond, reject: headers.reject, requested: requested.promise, reading: reading.promise,
    expire() {
      assert.equal(timers.size, 1);
      const [[id, fire]] = timers;
      timers.delete(id);
      fire();
    },
    check(expectedReads, attempts = 1) {
      assert.equal(reads, expectedReads);
      assert.equal(calls.length, attempts);
      assert.deepEqual(delays, attempts ? [15_000] : []);
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(parent.signal, "abort").length, 0);
      if (!attempts) return;
      const [call] = calls;
      assert.equal(call.url, path);
      assert.equal(call.method ?? "GET", "GET");
      assert.equal(call.mode, "same-origin");
      assert.equal(call.credentials, "same-origin");
      assert.equal(call.redirect, "error");
      assert.equal(call.cache, "no-store");
      assert.ok(call.signal instanceof AbortSignal);
      assert.notEqual(call.signal, parent.signal);
    },
  };
}

test("only a complete direct 200 with a JSON media type reads the patrol response body", async () => {
  for (const type of ["application/json", "Application/JSON; charset=UTF-8", "APPLICATION/JSON; profile=patrol"]) {
    const success = begin();
    success.respond(200, false, { "Content-Type": type });
    success.body.resolve(data);
    assert.deepEqual(await success.result, { status: 200, data });
    success.check(1);
  }
  for (const [status, redirected] of [[422, false], [204, false], [206, false], [200, true]]) {
    const read = begin();
    read.respond(status, redirected);
    read.body.resolve(data);
    assert.deepEqual(await read.result, { status: redirected ? 0 : status });
    read.check(0);
  }
});

test("invalid media types and any Content-Range on a 200 stop before JSON decoding", async () => {
  for (const fields of [
    {}, { "Content-Type": "" }, { "Content-Type": "text/plain" },
    { "Content-Type": "application/jsonp" }, { "Content-Type": "application/json, text/html" },
    { "Content-Type": "application/json", "Content-Range": "" },
    { "Content-Type": "application/json; charset=utf-8", "Content-Range": "bytes 0-12/50" }
  ]) {
    const read = begin();
    read.respond(200, false, fields);
    read.body.resolve(data);
    assert.deepEqual(await read.result, { status: 0 });
    read.check(0);
  }
});

test("transport and decoding failures release the deadline and listener", async () => {
  const thrown = begin(new AbortController(), true);
  assert.deepEqual(await thrown.result, { status: 0 });
  thrown.check(0);
  const rejected = begin();
  rejected.reject(new Error("offline"));
  assert.deepEqual(await rejected.result, { status: 0 });
  rejected.check(0);
  const invalid = begin();
  invalid.respond();
  await invalid.reading;
  invalid.body.reject(new SyntaxError("invalid JSON"));
  assert.deepEqual(await invalid.result, { status: 0 });
  invalid.check(1);
});

test("an already aborted caller starts no request or timer", async () => {
  const parent = new AbortController();
  parent.abort();
  const read = begin(parent);
  assert.deepEqual(await read.result, { status: 0 });
  read.check(0, 0);
});

for (const stage of ["fetch", "json"]) {
  for (const cause of ["timeout", "abort"]) {
    test(cause + " interrupts stalled " + stage + " and ignores late success", async () => {
      const read = begin();
      const child = await read.requested;
      if (stage === "json") {
        read.respond();
        await read.reading;
      }
      assert.equal(child.aborted, false);
      if (cause === "timeout") read.expire();
      else read.parent.abort();
      assert.deepEqual(await read.result, { status: 0 });
      assert.equal(child.aborted, true);
      assert.equal(read.parent.signal.aborted, cause === "abort");
      if (stage === "fetch") read.respond();
      read.body.resolve(data);
      assert.deepEqual(await read.result, { status: 0 });
      read.check(stage === "json" ? 1 : 0);
    });
  }
}

test("one deadline leaves the other read under the same parent active", async () => {
  const parent = new AbortController();
  const first = begin(parent);
  const second = begin(parent);
  const [a, b] = await Promise.all([first.requested, second.requested]);
  assert.notEqual(a, b);
  first.expire();
  assert.deepEqual(await first.result, { status: 0 });
  assert.equal(a.aborted, true);
  assert.equal(b.aborted, false);
  assert.equal(parent.signal.aborted, false);
  second.respond();
  second.body.resolve(data);
  assert.deepEqual(await second.result, { status: 200, data });
  first.check(0);
  second.check(1);
});
