import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { matchesPatrolCreation, refreshAfterPatrol, requestPatrolCreation } from "../lib/patrol-create.mjs";

const now = Date.parse("2027-11-07T04:00:00.000Z");
const input = {
  assignmentId: "123e4567-e89b-42d3-a456-426614174001",
  checkpointId: "123e4567-e89b-42d3-a456-426614174002",
  dueAt: "2027-11-07T06:15:00.000Z", graceMinutes: 20,
};
const plan = {
  id: "123e4567-e89b-42d3-a456-426614174003",
  assignment_id: input.assignmentId, checkpoint_id: input.checkpointId,
  due_at: input.dueAt, grace_minutes: input.graceMinutes, status: "scheduled",
};
const success = { status: 201, redirected: false, json: async () => ({ plan }) };

test("only a complete 201 receipt for this assignment, checkpoint, instant and grace confirms creation", () => {
  const matches = (body, status = 201) => matchesPatrolCreation(input, status, body, now);
  assert.equal(matches({ plan }), true);
  const cutoff = Date.parse(input.dueAt) + 5 * 60000;
  assert.equal(matchesPatrolCreation(input, 201, { plan }, cutoff), true);
  assert.equal(matchesPatrolCreation(input, 201, { plan }, cutoff + 1), false);
  for (const status of [200, 202, 204, 409]) assert.equal(matches({ plan }, status), false);
  for (const body of [null, [], {}, { plan: null }, { plan: [plan] }, { plan, error: "unexpected" }]) {
    assert.equal(matches(body), false);
  }
  for (const key of Object.keys(plan)) {
    const partial = { ...plan };
    delete partial[key];
    assert.equal(matches({ plan: partial }), false, key);
  }
  for (const change of [
    { id: "bad" }, { id: [plan.id] }, { assignment_id: input.checkpointId }, { checkpoint_id: input.assignmentId },
    { due_at: "2027-11-07T05:15:00.000Z" }, { due_at: "2027-11-07T06:15:00Z" },
    { grace_minutes: 15 }, { grace_minutes: "20" }, { status: "pending" }, { agent_sub: "private" },
  ]) assert.equal(matches({ plan: { ...plan, ...change } }), false);
});

function simulate(reply, fields = input, parent = new AbortController()) {
  const calls = [];
  const timers = new Map();
  const delays = [];
  const clock = {
    setTimeout(callback, ms) {
      const id = delays.push(ms);
      timers.set(id, callback);
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  const request = (url, options) => {
    calls.push({ url, options });
    return reply();
  };
  const result = requestPatrolCreation(fields, parent.signal, request, clock, now);
  return {
    calls, parent, result, delays,
    expire() {
      assert.deepEqual(delays, [15000]);
      assert.equal(timers.size, 1);
      timers.get(1)();
    },
    clean(count = 1) {
      assert.equal(calls.length, count);
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(parent.signal, "abort").length, 0);
    },
  };
}

test("one same-origin POST sends the normalized schedule and clears the deadline on success", async () => {
  const run = simulate(async () => success, { ...input, dueAt: "2027-11-07T01:15-05:00" });
  assert.equal((await run.result).kind, "saved");
  run.clean();
  assert.deepEqual(run.delays, [15000]);
  const [{ url, options }] = run.calls;
  assert.equal(url, "/api/supervision/patrol/schedule");
  assert.equal(options.method, "POST");
  assert.equal(options.credentials, "same-origin");
  assert.equal(options.mode, "same-origin");
  assert.equal(options.cache, "no-store");
  assert.equal(options.redirect, "error");
  assert.equal(new Headers(options.headers).get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(options.body), input);
  assert.ok(options.signal instanceof AbortSignal);
  assert.notEqual(options.signal, run.parent.signal);
});

test("invalid schedules and already aborted callers never send a request", async () => {
  for (const change of [
    { assignmentId: "bad" }, { checkpointId: null }, { graceMinutes: 4 }, { dueAt: "2027-11-07T01:15" },
    { dueAt: "2027-11-07T03:54:59.999Z" },
  ]) {
    const fields = { ...input, ...change };
    assert.equal(matchesPatrolCreation(fields, 201, { plan }, now), false);
    const run = simulate(async () => success, fields);
    assert.equal((await run.result).kind, "invalid");
    run.clean(0);
  }
  const parent = new AbortController();
  parent.abort();
  const run = simulate(async () => success, input, parent);
  assert.equal((await run.result).kind, "aborted");
  run.clean(0);
});

test("known refusals and uncertain replies never cause a second attempt", async () => {
  for (const [status, kind] of [
    [400, "invalid"], [422, "invalid"], [401, "denied"], [403, "denied"], [404, "denied"],
    [409, "conflict"], [200, "uncertain"], [503, "uncertain"],
  ]) {
    const run = simulate(async () => ({ ...success, status }));
    assert.equal((await run.result).kind, kind, String(status));
    run.clean();
  }
  for (const reply of [
    async () => ({ ...success, redirected: true }),
    async () => ({ ...success, json: async () => ({ plan, error: "unexpected" }) }),
    async () => ({ ...success, json: async () => { throw new SyntaxError("invalid JSON"); } }),
    async () => { throw new Error("offline"); },
  ]) {
    const run = simulate(reply);
    assert.equal((await run.result).kind, "uncertain");
    run.clean();
  }
});

test("a saved plan stays confirmed when the independent list refresh times out", async () => {
  const run = simulate(async () => success);
  const receipt = await run.result;
  assert.equal(receipt.kind, "saved");
  let expire, readSignal, cleared = false;
  const clock = {
    setTimeout(callback, duration) { assert.equal(duration, 15000); expire = callback; return 4; },
    clearTimeout(token) { assert.equal(token, 4); cleared = true; },
  };
  const read = refreshAfterPatrol(signal => {
    readSignal = signal;
    return new Promise(() => {});
  }, run.parent.signal, clock);
  expire();
  assert.equal((await read).kind, "unavailable");
  assert.ok(readSignal.aborted && cleared);
  assert.equal(receipt.kind, "saved");
  assert.equal((await refreshAfterPatrol(async () => {}, run.parent.signal, clock)).kind, "refreshed");
  run.clean();
});

for (const stage of ["headers", "body"]) {
  test("a stalled " + stage + " read releases the caller even if the request ignores abort", async () => {
    for (const cause of ["deadline", "caller"]) {
      let resume, entered;
      const blocked = new Promise(resolve => { resume = resolve; });
      const started = new Promise(resolve => { entered = resolve; });
      const stall = () => { entered(); return blocked; };
      const run = simulate(stage === "headers" ? stall : async () => ({ ...success, json: stall }));
      await started;
      if (cause === "deadline") run.expire();
      else run.parent.abort();
      const kind = cause === "deadline" ? "uncertain" : "aborted";
      assert.equal((await run.result).kind, kind);
      assert.equal(run.calls[0].options.signal.aborted, true);
      assert.equal(run.parent.signal.aborted, cause === "caller");
      run.clean();
      let lateReads = 0;
      resume(stage === "headers" ? { ...success, json: async () => { lateReads++; return { plan }; } } : { plan });
      assert.equal((await run.result).kind, kind);
      assert.equal(lateReads, 0);
      run.clean();
    }
  });
}
