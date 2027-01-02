import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readActiveShifts, readIncidentJournal } from "../lib/supervisor-read.mjs";

const id = n => "123e4567-e89b-42d3-a456-" + String(n).padStart(12, "0");
const path = [id(3), id(4)];
const incident = {
  id: id(1), category: "safety", summary: "Synthetic observation at the entrance",
  created_at: "2027-01-01T01:00:00.000Z"
};
const journal = { incidents: [incident], next_after: null };
const shift = {
  id: id(2), agent_sub: "agent-sample-private", started_at: "2027-01-01T00:00:00.000Z",
  latitude: null, longitude: null, recorded_at: null, accuracy_m: null
};
const active = { ...journal, shifts: [shift], checkedAt: "2027-01-01T02:00:00.000Z" };
const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store" };
const response = (data, overrides = {}) => Response.json(data, { headers: { ...headers, ...overrides } });

const cases = [
  {
    read: readActiveShifts, first: [], query: path, url: "/api/supervision/active?after=" + id(4),
    data: active, invalid: { ...active, shifts: [{ ...shift, id: path[0] }] },
    page: {
      shifts: [{ id: shift.id, agent: "agent-sample", started: shift.started_at, reading: null }],
      incidents: [incident], checkedAt: active.checkedAt, next: null
    }
  },
  {
    read: readIncidentJournal, first: { category: "", path: [] }, query: { category: "safety", path },
    url: "/api/supervision/incidents?category=safety&after=" + id(4),
    data: journal, invalid: { ...journal, incidents: [{ ...incident, category: "access" }] }, page: journal
  }
];

function begin(read, query, reply, caller = new AbortController()) {
  const calls = [], delays = [];
  let timer = null;
  const clock = {
    setTimeout(fn, delay) { delays.push(delay); timer = fn; return 0; },
    clearTimeout(key) { assert.equal(key, 0); timer = null; }
  };
  const request = (url, options) => {
    calls.push({ url, options });
    return reply();
  };
  const result = read(query, caller.signal, { request, clock });
  function done(count = 1) {
    assert.equal(calls.length, count);
    assert.deepEqual(delays, count ? [15000] : []);
    assert.equal(timer, null);
    assert.deepEqual(getEventListeners(caller.signal, "abort"), []);
  }
  return { result, caller, calls, done, expire: () => timer() };
}

for (const { read, first, query, url, data, invalid, page } of cases) {
  test(read.name + " uses one private same-origin GET and returns a validated display page", async () => {
    for (const type of ["application/json", "application/json; charset=utf-8"]) {
      const run = begin(read, query, () => response(data, { "Content-Type": type }));
      assert.deepEqual(await run.result, { kind: "ready", page });
      run.done();
      const [{ url: actual, options }] = run.calls;
      assert.equal(actual, url);
      assert.equal(options.method, "GET");
      assert.equal(options.mode, "same-origin");
      assert.equal(options.credentials, "same-origin");
      assert.equal(options.redirect, "error");
      assert.equal(options.cache, "no-store");
      assert.equal(options.body, undefined);
    }
  });

  test(read.name + " distinguishes denied access from a lost page boundary", async () => {
    for (const [selection, status, kind] of [
      [first, 401, "denied"], [query, 403, "denied"], [query, 404, "missing"],
      [first, 404, "unavailable"], [query, 206, "unavailable"], [query, 503, "unavailable"]
    ]) {
      const run = begin(read, selection, () => Response.json(data, { status, headers }));
      assert.deepEqual(await run.result, { kind });
      run.done();
    }
  });

  test(read.name + " rejects unsafe metadata, malformed pages and transport errors", async () => {
    for (const reply of [
      () => response(data, { "Content-Type": "application/jsonp" }),
      () => response(data, { "Content-Range": "bytes 0-99/120" }),
      () => response(data, { "Cache-Control": "no-store" }),
      () => response(data, { "Cache-Control": "private" }),
      () => response(data, { "Cache-Control": "private, no-store, public" }),
      () => Object.defineProperty(response(data), "redirected", { value: true }),
      () => new Response("{", { headers }),
      () => response(invalid),
      () => response({ ...data, incidents: [{ ...incident, agent_sub: "private" }] }),
      () => Promise.reject(new Error("private transport details"))
    ]) {
      const run = begin(read, query, reply);
      assert.deepEqual(await run.result, { kind: "unavailable" });
      run.done();
    }
  });

  test(read.name + " stops waiting for headers or JSON even when the transport ignores abort", async () => {
    const caller = new AbortController();
    caller.abort();
    const skipped = begin(read, query, () => response(data), caller);
    assert.equal(await skipped.result, null);
    skipped.done(0);
    for (const stage of ["headers", "json"]) {
      for (const cancel of [true, false]) {
        const blocked = Promise.withResolvers(), late = Promise.withResolvers();
        const run = begin(read, query, () => {
          const stall = () => { blocked.resolve(); return late.promise; };
          return stage === "headers" ? stall() : Object.assign(response(data), { json: stall });
        });
        await blocked.promise;
        const transport = run.calls[0].options.signal;
        assert.equal(transport.aborted, false);
        if (cancel) run.caller.abort();
        else run.expire();
        assert.deepEqual(await run.result, cancel ? null : { kind: "timeout" });
        assert.equal(transport.aborted, true);
        assert.equal(run.caller.signal.aborted, cancel);
        late.resolve(stage === "headers" ? response(data) : data);
        await Promise.resolve();
        run.done();
      }
    }
  });
}

test("invalid boundaries or incident categories never reach the transport", async () => {
  const repeated = [id(1), id(1).toUpperCase()];
  for (const [read, query] of [
    [readActiveShifts, repeated], [readActiveShifts, ["bad"]],
    [readIncidentJournal, { category: "safety", path, day: "2025-02-29" }],
    [readIncidentJournal, { category: "", path: [], day: null }],
    [readIncidentJournal, { category: "", path: repeated }],
    [readIncidentJournal, { category: "unrecognized", path: [] }]
  ]) {
    const run = begin(read, query, () => response(journal));
    assert.deepEqual(await run.result, { kind: "unavailable" });
    run.done(0);
  }
});
