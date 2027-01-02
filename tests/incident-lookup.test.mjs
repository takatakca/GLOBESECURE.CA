import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { lookupIncident } from "../lib/incident-lookup.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const attemptId = "bbb00000-1111-4000-9000-111111111111";
const scope = { shiftId, attemptId };
const text = { category: "access", summary: "La porte du stationnement reste ouverte." };
const draft = { ...scope, ...text };
const incident = { ...text, id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T15:32:01.012Z" };
const matched = { ...scope, incident };
const pending = { ...scope, incident: null };
const changed = { ...scope, code: "INCIDENT_SHIFT_CHANGED" };

function receipt(data = matched, status = 200) {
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
  return { calls, delays, timers, read: (input, signal) => lookupIncident(input, { request, clock, signal }) };
}

test("a private GET sends only the references and compares the category and text locally", async () => {
  for (const [status, data, expected] of [
    [200, matched, "matched"], [200, pending, "pending"], [409, changed, "shift"],
    [200, { ...scope, incident: { ...incident, category: "safety" } }, "different"],
    [200, { ...scope, incident: { ...incident, summary: text.summary.toUpperCase() } }, "different"]
  ]) {
    const fake = transport(() => receipt(data, status));
    assert.equal(await fake.read(draft), expected);
    assert.equal(fake.calls.length, 1);
    const [{ url, init }] = fake.calls;
    assert.equal(url, "/api/agent/incidents/receipt");
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    assert.ok(init.body == null);
    const headers = new Headers(init.headers);
    assert.equal(headers.get("X-Incident-Shift"), shiftId);
    assert.equal(headers.get("X-Incident-Attempt"), attemptId);
    for (const value of headers.values()) {
      assert.ok(!value.includes(text.category));
      assert.ok(!value.includes(text.summary));
      assert.ok(!value.includes(encodeURIComponent(text.summary)));
    }
    assert.deepEqual(fake.delays, [15000]);
    assert.equal(fake.timers.size, 0);
  }
});

test("invalid drafts and prior cancellation never start a lookup", async () => {
  const fake = transport(() => receipt());
  for (const input of [null, text, { ...text, attemptId }, { ...text, shiftId },
    { ...draft, shiftId: [shiftId] }, { ...draft, shiftId: "invalid" },
    { ...draft, attemptId: incident.id }, { ...draft, attemptId: attemptId.toUpperCase() },
    { ...draft, summary: " " + text.summary }, { ...draft, category: "invalid" },
    { ...draft, agent_sub: "extra" }]) {
    assert.equal(await fake.read(input), "unknown");
  }
  assert.equal(await fake.read(draft, AbortSignal.abort()), "unknown");
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.timers.size, 0);
});

test("only exact replies for this shift and attempt have a known outcome", async () => {
  const invalid = [
    [200, scope], [200, changed], [409, matched], [409, pending],
    [409, { ...changed, code: "INCIDENT_ATTEMPT_CONFLICT" }],
    [409, { ...changed, error: "extra" }], [201, matched], [206, matched], [404, pending], [503, pending]
  ];
  for (const [status, data] of [[200, matched], [200, pending], [409, changed]]) {
    for (const patch of [{ shiftId: attemptId }, { attemptId: shiftId }, { shiftId: undefined },
      { attemptId: undefined }, { ok: true }]) invalid.push([status, { ...data, ...patch }]);
  }
  for (const patch of [
    { id: attemptId }, { id: "invalid" }, { category: "invalid" }, { summary: "short" },
    { summary: undefined }, { agent_sub: "extra" }, { created_at: "2027-02-29T15:32:01.012Z" },
    { created_at: "2028-02-29T15:32:01Z" }, { created_at: "2028-02-29T15:32:01.012+00:00" }
  ]) invalid.push([200, { ...scope, incident: { ...incident, ...patch } }]);
  for (const [status, data] of invalid) {
    const fake = transport(() => receipt(data, status));
    assert.equal(await fake.read(draft), "unknown");
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

test("redirects, partial responses, bad JSON and network errors never trigger a retry", async () => {
  for (const respond of [
    () => Object.defineProperty(receipt(), "redirected", { value: true }),
    () => Response.json(matched, { headers: { "Content-Range": "bytes 0-14/500" } }),
    () => new Response(JSON.stringify(matched), { headers: { "Content-Type": "text/plain" } }),
    () => new Response("{", { headers: { "Content-Type": "application/json" } }),
    () => { throw new Error("unavailable"); }
  ]) {
    const fake = transport(respond);
    assert.equal(await fake.read(draft), "unknown");
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

for (const stage of ["headers", "json"]) {
  test("deadline and cancellation settle a stalled lookup during " + stage, async () => {
    for (const stop of ["timeout", "abort"]) {
      const controller = new AbortController();
      const deferred = Promise.withResolvers();
      const response = receipt();
      let reads = 0;
      response.json = () => { reads++; return deferred.promise; };
      const fake = transport(() => stage === "headers" ? deferred.promise : response);
      const result = fake.read(draft, controller.signal);
      await settle();
      assert.deepEqual(fake.delays, [15000]);
      assert.equal(reads, stage === "json" ? 1 : 0);
      const child = fake.calls[0].init.signal;
      assert.equal(child.aborted, false);
      if (stop === "timeout") fake.timers.get(0)();
      else controller.abort();
      assert.equal(await result, "unknown");
      assert.equal(child.aborted, true);
      assert.equal(fake.timers.size, 0);
      deferred.resolve(stage === "headers" ? response : matched);
      await settle();
      assert.equal(reads, stage === "json" ? 1 : 0);
      assert.equal(fake.calls.length, 1);
      assert.equal(fake.timers.size, 0);
    }
  });
}
