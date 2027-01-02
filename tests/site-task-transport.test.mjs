import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { requestAgentProgress, requestSiteTasks } from "../lib/site-task-transport.mjs";

const url = "/api/agent/tasks";
const taskId = "123e4567-e89b-42d3-a456-426614174001";
const shiftId = "123e4567-e89b-42d3-a456-426614174002";
const acknowledge = { action: "acknowledge", taskId, version: 1, shiftId };
const page = { tasks: [], tasks_page: 1, tasks_next: null, tasks_total: 0, tasks_truncated: false };
const receipt = { task: {
  id: taskId, title: "Portail", instructions: "Fermer le portail.", due_at: "2028-02-29T12:00:00.000Z",
  version: 1, status: "acknowledged", shift_id: shiftId, proof: "",
} };

function fixture(change, stage, parent = new AbortController()) {
  const timers = new Map();
  const delays = [];
  const calls = [];
  const clock = {
    setTimeout(fn, ms) {
      const id = delays.push(ms);
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
  };
  // The stalled operation deliberately ignores the signal. Neither abort
  // nor the deadline can depend on the transport settling its promise.
  const started = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const data = change ? receipt : page;
  let reads = 0;
  const response = {
    status: 200, ok: true,
    headers: new Headers({ "Content-Type": "application/json", "Cache-Control": "private, no-store" }),
    async json() {
      reads++;
      if (stage !== "json") return data;
      started.resolve();
      return pending.promise;
    },
  };
  function request(path, options) {
    calls.push({ path, ...options });
    if (stage !== "fetch") return Promise.resolve(response);
    started.resolve();
    return pending.promise;
  }
  const displayed = { ...receipt.task, status: "pending", can_act: true, shift_started_at: "2028-02-29T10:00:00.000Z" };
  const result = change ? requestAgentProgress(change, [displayed], parent.signal, request, clock)
    : requestSiteTasks(url, null, parent.signal, request, clock);
  return {
    result, parent, calls, started: started.promise,
    resume() { pending.resolve(stage === "fetch" ? response : data); },
    fail() { pending.reject(new Error("connection lost")); },
    expire() {
      assert.equal(timers.size, 1);
      const [[id, fire]] = timers;
      timers.delete(id);
      fire();
    },
    checkCleanup(attempts = 1) {
      assert.equal(calls.length, attempts);
      assert.equal(reads, stage === "fetch" ? 0 : attempts);
      if (attempts) {
        assert.equal(calls[0].path, url);
        assert.equal(calls[0].method ?? "GET", change ? "POST" : "GET");
      }
      assert.deepEqual(delays, attempts ? [15_000] : []);
      assert.equal(timers.size, 0);
      assert.equal(getEventListeners(parent.signal, "abort").length, 0);
    },
  };
}

test("the generic request path cannot submit an unbound acknowledgement or completion", async () => {
  let calls = 0;
  const request = () => { calls++; };
  for (const change of [acknowledge, { ...acknowledge, action: "complete" }]) {
    for (const path of [url, "/api/supervision/tasks"]) {
      const result = await requestSiteTasks(path, change, new AbortController().signal, request);
      assert.deepEqual(result, { kind: "invalid" });
    }
  }
  assert.equal(calls, 0);
});

for (const change of [null, acknowledge]) {
  const method = change ? "POST" : "GET";
  const failure = { kind: change ? "uncertain" : "unavailable" };

  test(method + " releases the deadline and parent listener on success", async () => {
    const run = fixture(change);
    assert.deepEqual(await run.result, change ? { kind: "saved" } : { kind: "page", data: page });
    run.checkCleanup();
  });

  test(method + " skips a request already cancelled by the caller", async () => {
    const parent = new AbortController();
    parent.abort();
    const run = fixture(change, undefined, parent);
    assert.deepEqual(await run.result, { kind: "aborted" });
    run.checkCleanup(0);
  });

  for (const stage of ["fetch", "json"]) {
    test(method + " cleans up after a rejected " + stage + " without retrying", async () => {
      const run = fixture(change, stage);
      await run.started;
      run.fail();
      assert.deepEqual(await run.result, failure);
      run.checkCleanup();
    });

    for (const reason of ["timeout", "abort"]) {
      test(method + " settles during stalled " + stage + " on " + reason, async () => {
        const run = fixture(change, stage);
        await run.started;
        const child = run.calls[0].signal;
        assert.notEqual(child, run.parent.signal);
        assert.equal(child.aborted, false);
        if (reason === "abort") run.parent.abort();
        else run.expire();
        const expected = reason === "abort" ? { kind: "aborted" } : failure;
        assert.deepEqual(await run.result, expected);
        assert.equal(child.aborted, true);
        assert.equal(run.parent.signal.aborted, reason === "abort");
        run.checkCleanup();
        run.resume();
        assert.deepEqual(await run.result, expected);
        run.checkCleanup();
      });
    }
  }
}
