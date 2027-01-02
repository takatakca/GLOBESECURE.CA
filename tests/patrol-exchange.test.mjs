import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { patrolExchange } from "../lib/patrol-exchange.mjs";

const payload = {
  code: "Q".repeat(32), shiftId: "123e4567-e89b-42d3-a456-426614174000",
  attemptId: "123e4567-e89b-42d3-a456-426614174001"
};
const operations = [
  { kind: "read", path: "/api/agent/shifts", input: null, status: 200, data: { active: null } },
  { kind: "visit", path: "/api/agent/patrol", input: payload, status: 201,
    data: { attemptId: payload.attemptId, visit: { id: "123e4567-e89b-42d3-a456-426614174002" } } }
];

function start({ kind, input }, reply, owner = new AbortController()) {
  const calls = [], delays = [];
  let timer = null;
  const clock = {
    setTimeout(fn, ms) { timer = fn; delays.push(ms); return 0; },
    clearTimeout(id) { assert.equal(id, 0); timer = null; }
  };
  const result = patrolExchange(kind, input, {
    signal: owner.signal, clock,
    request(url, options) { calls.push({ url, options }); return reply(); }
  });
  function check(count = 1) {
    assert.equal(calls.length, count);
    assert.deepEqual(delays, count ? [15000] : []);
    assert.equal(timer, null);
    assert.equal(getEventListeners(owner.signal, "abort").length, 0);
  }
  return { owner, result, calls, check, expire: () => timer() };
}

test("the portal sends no visit without a valid attempt, shift and single code", async () => {
  for (const change of [{ attemptId: undefined }, { attemptId: "bad" }, { shiftId: null },
    { shiftId: [payload.shiftId] }, { code: "short" }, { debug: true }]) {
    const run = start({ kind: "visit", input: { ...payload, ...change } }, () => null);
    assert.equal(await run.result, null);
    run.check(0);
  }
});

for (const operation of operations) {
  const { kind, path, status, data } = operation;
  test(kind + " makes one same-origin request and returns the complete JSON response", async () => {
    const statuses = kind === "read" ? [200] : [201, 400, 401, 403, 404, 409];
    for (const code of statuses) {
      const body = code === status ? data : { error: "Synthetic refusal" };
      const run = start(operation, () => Response.json(body, {
        status: code, headers: { "Content-Type": "application/json; charset=utf-8" }
      }));
      assert.deepEqual(await run.result, { status: code, data: body });
      run.check();
      const [{ url, options }] = run.calls;
      assert.equal(url, path);
      assert.equal(options.method, kind === "read" ? "GET" : "POST");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.cache, "no-store");
      assert.equal(options.redirect, "error");
      if (kind === "read") assert.equal(options.body, undefined);
      else {
        assert.equal(new Headers(options.headers).get("Content-Type"), "application/json");
        assert.deepEqual(JSON.parse(options.body), payload);
      }
    }
  });

  test(kind + " refuses unexpected statuses, partial responses, redirects and invalid JSON", async () => {
    for (const reply of [
      () => Response.json(data, { status: kind === "read" ? 201 : 200 }),
      () => Response.json(data, { status: 503 }), () => Response.json(data, { status: 206 }),
      () => Response.json(data, { status, headers: { "Content-Range": "bytes 0-49/100" } }),
      () => Object.defineProperty(Response.json(data, { status }), "redirected", { value: true }),
      () => new Response(JSON.stringify(data), { status }),
      () => new Response("{", { status, headers: { "Content-Type": "application/json" } }),
      () => Promise.reject(new Error("private transport details"))
    ]) {
      const run = start(operation, reply);
      assert.equal(await run.result, null);
      run.check();
    }
  });

  test(kind + " aborts before sending or while waiting for headers or JSON without retry", async () => {
    const owner = new AbortController();
    owner.abort();
    const skipped = start(operation, () => Response.json(data, { status }), owner);
    assert.equal(await skipped.result, null);
    skipped.check(0);
    for (const stage of ["headers", "body"]) {
      for (const cancel of [true, false]) {
        const blocked = Promise.withResolvers(), late = Promise.withResolvers();
        const stall = () => { blocked.resolve(); return late.promise; };
        const run = start(operation, () => stage === "headers" ? stall()
          : Object.assign(Response.json(data, { status }), { json: stall }));
        await blocked.promise;
        const signal = run.calls[0].options.signal;
        assert.equal(signal.aborted, false);
        if (cancel) run.owner.abort();
        else run.expire();
        assert.equal(await run.result, null);
        assert.equal(signal.aborted, true);
        assert.equal(run.owner.signal.aborted, cancel);
        late.resolve(stage === "headers" ? Response.json(data, { status }) : data);
        await Promise.resolve();
        run.check();
      }
    }
  });
}
