import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { submitIncident } from "../lib/incident-submit.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const attemptId = "bbb00000-1111-4000-9000-111111111111";
const body = { category: "safety", summary: "Une porte temporairement bloquée.", shiftId, attemptId };
const incident = { id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T10:00:00.123Z" };
const created = { ok: true, shiftId, attemptId, incident };
const replayed = { ...created, replayed: true };
const conflict = { shiftId, attemptId, code: "INCIDENT_ATTEMPT_CONFLICT", error: "Tentative incompatible." };
const shifted = { ...conflict, code: "INCIDENT_SHIFT_CHANGED" };

function reply(status, data) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

function transport(respond) {
  const calls = [], delays = [], timers = new Map();
  const clock = {
    setTimeout(fn, ms) {
      const id = delays.length;
      delays.push(ms);
      timers.set(id, fn);
      return id;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  const request = async (url, init) => {
    calls.push({ url, init });
    return respond();
  };
  return { calls, delays, timers, send: (input, signal) => submitIncident(input, { request, clock, signal }) };
}

test("only a normalized, shift-bound incident with a v4 attempt can leave the browser", async () => {
  const fake = transport(() => reply(201, created));
  for (const input of [null, [], {}, { ...body, agent_sub: "other" },
    { category: body.category, summary: body.summary, shiftId },
    { category: body.category, summary: body.summary, attemptId },
    { ...body, category: "invalid" }, { ...body, summary: "short" },
    { ...body, summary: " " + body.summary }, { ...body, shiftId: [shiftId] },
    { ...body, attemptId: incident.id }, { ...body, attemptId: attemptId.toUpperCase() }]) {
    assert.equal(await fake.send(input), "unknown");
  }
  assert.equal(fake.calls.length, 0);
});

test("one private POST distinguishes a new incident, exact replay, refusal and each conflict", async () => {
  for (const [status, data, result] of [[201, created, "created"], [200, replayed, "replayed"],
    [409, conflict, "conflict"], [409, shifted, "shift"], [400, { error: "Résumé trop court." }, "invalid"]]) {
    const fake = transport(() => reply(status, data));
    assert.equal(await fake.send(body), result);
    assert.equal(fake.calls.length, 1);
    const [{ url, init }] = fake.calls;
    assert.equal(url, "/api/agent/incidents");
    assert.equal(init.method, "POST");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.match(new Headers(init.headers).get("content-type"), /^application\/json\b/i);
    assert.deepEqual(JSON.parse(init.body), body);
    assert.deepEqual(fake.delays, [15000]);
    assert.equal(fake.timers.size, 0);
  }
});

test("a mismatched or incomplete receipt never confirms this attempt", async () => {
  const invalid = [
    [200, created], [201, replayed], [200, { ...replayed, replayed: false }],
    [201, { ...created, ok: false }], [201, { ...created, incident: null }],
    [201, { ...created, incident: { ...incident, id: attemptId } }],
    [201, { ...created, incident: { ...incident, id: "invalid" } }],
    [201, { ...created, incident: { ...incident, summary: body.summary } }],
    [409, { error: "Conflit" }], [409, { ...conflict, code: "OTHER" }],
    [409, { ...shifted, error: " " }], [400, { error: "\t" }], [400, {}],
    [206, created], [403, { error: "Refus" }], [503, created]
  ];
  for (const created_at of ["2027-02-29T10:00:00.123Z", "2028-02-29T10:00:00Z", "2028-02-29T10:00:00.123+00:00"]) {
    invalid.push([201, { ...created, incident: { ...incident, created_at } }]);
  }
  for (const [status, data] of [[201, created], [200, replayed], [409, conflict], [409, shifted]]) {
    for (const patch of [{ shiftId: attemptId }, { attemptId: shiftId }, { attemptId: undefined },
      { shiftId: undefined }, { extra: "unexpected" }]) invalid.push([status, { ...data, ...patch }]);
  }
  for (const [status, data] of invalid) {
    const fake = transport(() => reply(status, data));
    assert.equal(await fake.send(body), "unknown");
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

test("redirects, partial responses, invalid JSON and network failures never trigger retries", async () => {
  for (const respond of [
    () => Object.defineProperty(reply(201, created), "redirected", { value: true }),
    () => Response.json(created, { status: 201, headers: { "Content-Range": "bytes 0-14/100" } }),
    () => new Response(JSON.stringify(created), { status: 201, headers: { "Content-Type": "text/plain" } }),
    () => new Response("{", { status: 201, headers: { "Content-Type": "application/json" } }),
    () => { throw new Error("unavailable"); }
  ]) {
    const fake = transport(respond);
    assert.equal(await fake.send(body), "unknown");
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

test("cancelling before submission prevents a request", async () => {
  const fake = transport(() => reply(201, created));
  assert.equal(await fake.send(body, AbortSignal.abort()), "unknown");
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.timers.size, 0);
});

for (const stage of ["headers", "json"]) {
  test("the same deadline and caller cancellation settle even with stalled " + stage, async () => {
    for (const stop of ["timeout", "abort"]) {
      const pending = Promise.withResolvers();
      const controller = new AbortController();
      const response = reply(201, created);
      let reads = 0;
      response.json = () => { reads++; return pending.promise; };
      const fake = transport(() => stage === "headers" ? pending.promise : response);
      const result = fake.send(body, controller.signal);
      await settle();
      assert.equal(reads, stage === "json" ? 1 : 0);
      assert.deepEqual(fake.delays, [15000]);
      const child = fake.calls[0].init.signal;
      assert.equal(child.aborted, false);
      if (stop === "timeout") fake.timers.get(0)();
      else controller.abort();
      assert.equal(await result, "unknown");
      assert.equal(child.aborted, true);
      assert.equal(fake.timers.size, 0);
      pending.resolve(stage === "headers" ? response : created);
      await settle();
      assert.equal(reads, stage === "json" ? 1 : 0);
      assert.equal(fake.calls.length, 1);
      assert.equal(fake.timers.size, 0);
    }
  });
}
