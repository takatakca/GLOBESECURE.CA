import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { submitEnrollment } from "../lib/agent-enrollment.mjs";

const ok = { ok: true };
const reply = (status = 200, headers = {}) =>
  Response.json(ok, { status, headers: { "Cache-Control": "no-store", ...headers } });

function start(respond, owner = new AbortController()) {
  const calls = [], delays = [], timers = new Map();
  const result = submitEnrollment({
    signal: owner.signal,
    request(url, options) { calls.push({ url, options }); return respond(); },
    clock: {
      setTimeout(fn, delay) { delays.push(delay); timers.set(0, fn); return 0; },
      clearTimeout(id) { timers.delete(id); }
    }
  });
  return {
    result, calls, owner, expire: () => timers.get(0)(),
    check(attempts = 1) {
      assert.equal(calls.length, attempts);
      assert.deepEqual(delays, attempts ? [15000] : []);
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(owner.signal, "abort").length, 0);
    }
  };
}

test("enrollment sends a single bodyless same-origin POST and accepts an exact receipt", async () => {
  const run = start(() => reply());
  assert.equal(await run.result, "confirmed");
  run.check();
  const [{ url, options }] = run.calls;
  assert.equal(url, "/api/agent/roster");
  assert.equal(options.method, "POST");
  assert.ok(options.body == null);
  assert.equal(options.mode, "same-origin");
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.cache, "no-store");
  assert.equal(options.redirect, "error");
  assert.ok(options.signal instanceof AbortSignal);
});

test("only direct denials withdraw access and incomplete or redirected responses stay unread", async () => {
  for (const [response, expected] of [
    [reply(401), "denied"], [reply(403), "denied"],
    [Object.defineProperty(reply(403), "redirected", { value: true }), "unknown"],
    [Object.defineProperty(reply(), "redirected", { value: true }), "unknown"],
    [reply(201), "unknown"], [reply(206), "unknown"], [reply(503), "unknown"],
    [reply(200, { "Content-Range": "" }), "unknown"],
    [reply(200, { "Content-Range": "bytes 0-9/20" }), "unknown"],
    [reply(200, { "Content-Type": "text/plain" }), "unknown"],
    [reply(200, { "Content-Type": "application/jsonp" }), "unknown"]
  ]) {
    const run = start(() => response);
    assert.equal(await run.result, expected);
    assert.equal(response.bodyUsed, false);
    run.check();
  }
});

test("ambiguous JSON and network failures cannot confirm or replay enrollment", async () => {
  for (const data of [null, [ok], {}, { ok: "true" }, { ok: false }, { ...ok, error: "private" }]) {
    const run = start(() => Response.json(data));
    assert.equal(await run.result, "unknown");
    run.check();
  }
  for (const respond of [
    () => new Response("{", { headers: { "Content-Type": "application/json" } }),
    () => { throw new Error("offline"); }
  ]) {
    const run = start(respond);
    assert.equal(await run.result, "unknown");
    run.check();
  }
});

test("a cancelled owner cannot initiate enrollment", async () => {
  const owner = new AbortController();
  owner.abort();
  const run = start(() => reply(), owner);
  assert.equal(await run.result, "unknown");
  run.check(0);
});

for (const stage of ["headers", "body"]) {
  test("timeout and caller cancellation settle independently of stalled " + stage, async () => {
    for (const reason of ["timeout", "cancel"]) {
      const entered = Promise.withResolvers();
      const late = Promise.withResolvers();
      const response = reply();
      const run = start(() => {
        if (stage === "headers") { entered.resolve(); return late.promise; }
        response.json = () => { entered.resolve(); return late.promise; };
        return response;
      });
      await entered.promise;
      if (reason === "timeout") run.expire();
      else run.owner.abort();
      assert.equal(await run.result, "unknown");
      assert.equal(run.calls[0].options.signal.aborted, true);
      run.check();
      late.resolve(stage === "headers" ? response : ok);
      await late.promise;
      if (stage === "headers") assert.equal(response.bodyUsed, false);
      run.check();
    }
  });
}
