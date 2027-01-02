import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { shiftRequest } from "../lib/shift-request.mjs";
import { shiftActions } from "../lib/shift-controls.mjs";
import { CONSENT_VERSION as consentVersion } from "../lib/shifts.mjs";

const shiftId = "aaa00000-1111-4000-9111-111111111111";
const position = { latitude: 1, longitude: 2, accuracy: 10 };
const start = { action: "start", consent: true, consentVersion, position };
const stop = { action: "stop", shiftId };
const grant = { action: "grant", shiftId, consent: true, consentVersion };
const revoke = { action: "revoke", shiftId };
const heartbeat = { shiftId, position };
const started = { id: shiftId, started_at: "2028-02-29T10:00:00.123Z" };
const stopped = { ...started, stopped_at: "2028-02-29T18:00:00.456Z" };
const active = { ...started, consent_active: true };
const status = { active, consentVersion };
const ok = { ok: true };
const marker = "private-server-detail";

function response(data, code = 200) {
  return Response.json(data, { status: code, headers: { "Cache-Control": "no-store" } });
}

function transport(respond) {
  const calls = [], timers = new Map(), delays = [];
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
  const controller = new AbortController();
  const send = (route, body) => shiftRequest(route, controller.signal, body, { request, clock });
  return { send, controller, timers, delays, calls };
}

function rejected(result) {
  return assert.rejects(result, error => {
    assert.ok(error instanceof Error);
    assert.ok(error.message.trim());
    assert.ok(!error.message.includes(marker));
    return true;
  });
}

test("one private request accepts only the receipt for the requested shift operation", async () => {
  for (const [route, body, expected] of [
    ["shifts", undefined, status],
    ["shifts", undefined, { ...status, active: null }],
    ["shifts", undefined, { ...status, active: { ...active, consent_active: false } }],
    ["shifts", start, { ...ok, shift: started }],
    ["shifts", stop, { ...ok, shift: stopped }],
    ["shifts", { action: "stop" }, { ...ok, shift: stopped }],
    ["consent", grant, ok], ["consent", revoke, ok], ["position", heartbeat, ok]
  ]) {
    const fake = transport(() => response(expected));
    assert.deepEqual(await fake.send(route, body), expected);
    assert.equal(fake.calls.length, 1);
    const [{ url, init }] = fake.calls;
    assert.equal(url, "/api/agent/" + route);
    assert.equal(init.method ?? "GET", body ? "POST" : "GET");
    assert.equal(init.mode, "same-origin");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    if (body) {
      assert.match(new Headers(init.headers).get("content-type"), /^application\/json\b/i);
      assert.deepEqual(JSON.parse(init.body), body);
    } else assert.ok(init.body == null);
    assert.deepEqual(fake.delays, [15000]);
    assert.equal(fake.timers.size, 0);
  }
});

test("malformed references or unexpected location data cannot leave the browser", async () => {
  const fake = transport(() => response(ok));
  for (const [route, body] of [
    ["shifts", { action: "stop", shiftId: undefined }], ["shifts", { ...stop, shiftId: "bad" }],
    ["shifts", { ...stop, position }], ["shifts", { ...start, consent: false }],
    ["position", { position }], ["position", { ...heartbeat, position: { ...position, extra: marker } }],
    ["consent", { ...grant, consentVersion: "older" }], ["consent", { ...revoke, position }],
    ["unknown", heartbeat]
  ]) await rejected(fake.send(route, body));
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.timers.size, 0);
});

test("malformed or crossed receipts cannot confirm consent, position or a shift change", async () => {
  const invalid = [
    ["shifts", undefined, { active }], ["shifts", undefined, { consentVersion }],
    ["shifts", undefined, { ...status, consentVersion: 1 }],
    ["shifts", undefined, { ...status, active: { ...active, consent_active: "false" } }],
    ["shifts", undefined, { ...status, active: { ...active, latitude: 1 } }],
    ["shifts", undefined, { ...status, agent_sub: marker }],
    ["shifts", start, ok], ["shifts", start, { ok: false, shift: started }],
    ["shifts", start, { ...ok, shift: stopped }],
    ["shifts", stop, { ...ok, shift: started }],
    ["shifts", stop, { ...ok, shift: { ...stopped, id: "bbb00000-1111-4000-9111-111111111111" } }],
    ["shifts", stop, { ...ok, shift: { ...stopped, stopped_at: "2028-02-29T10:00:00.122Z" } }],
    ["shifts", stop, { ...ok, shift: { ...stopped, stopped_at: "2028-02-29T18:00:00Z" } }],
    ["shifts", stop, { ...ok, shift: stopped, error: marker }],
    ["position", heartbeat, { ...ok, position }], ["position", heartbeat, { ok: 1 }],
    ["consent", grant, { ...ok, shift: started }], ["consent", revoke, { ok: false }]
  ];
  for (const patch of [{ id: "invalid" }, { started_at: null }, { started_at: "2027-02-29T10:00:00.123Z" },
    { started_at: "2028-02-29T10:00:00Z" }, { started_at: "2028-02-29T10:00:00.123+00:00" }]) {
    invalid.push(["shifts", undefined, { ...status, active: { ...active, ...patch } }],
      ["shifts", start, { ...ok, shift: { ...started, ...patch } }],
      ["shifts", stop, { ...ok, shift: { ...stopped, ...patch } }]);
  }
  for (const [route, body, data] of invalid) {
    const fake = transport(() => response(data));
    await rejected(fake.send(route, body));
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

test("HTTP errors, partial replies and transport errors stay private and never retry", async () => {
  for (const respond of [
    () => response(ok, 201), () => response(ok, 206),
    () => response({ error: marker }, 409), () => response({ error: marker }, 503),
    () => Object.defineProperty(response(ok), "redirected", { value: true }),
    () => Response.json(ok, { headers: { "Content-Range": "bytes 0-10/100" } }),
    () => new Response(JSON.stringify(ok), { headers: { "Content-Type": "text/plain" } }),
    () => new Response(marker, { headers: { "Content-Type": "application/json" } }),
    () => { throw new Error(marker); }
  ]) {
    const fake = transport(respond);
    await rejected(fake.send("consent", revoke));
    assert.equal(fake.calls.length, 1);
    assert.equal(fake.timers.size, 0);
  }
});

test("prior cancellation prevents a location update", async () => {
  const fake = transport(() => response(ok));
  fake.controller.abort(new Error(marker));
  await rejected(fake.send("position", heartbeat));
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.timers.size, 0);
});

test("invalid references never become an unscoped STOP or a location request", async () => {
  const fake = transport(() => response(ok));
  for (const [route, body] of [
    ["shifts", { ...stop, shiftId: undefined }], ["shifts", { ...stop, shiftId: null }],
    ["shifts", { ...stop, position }], ["shifts", { ...start, consent: false }],
    ["position", { ...heartbeat, shiftId: "" }], ["position", { position }],
    ["position", { ...heartbeat, position: { ...position, extra: marker } }],
    ["consent", { ...grant, consentVersion: "old" }], ["shifts?debug=1", start]
  ]) await rejected(fake.send(route, body));
  assert.equal(fake.calls.length, 0);
  assert.equal(fake.timers.size, 0);
});

test("STOP preempts a blocked consent body and sends no position", async () => {
  const actions = shiftActions();
  const pending = Promise.withResolvers();
  const entered = Promise.withResolvers();
  const consent = actions.begin("consent");
  const slow = shiftRequest("consent", consent, revoke, {
    request: () => Object.assign(response(ok), {
      json() { entered.resolve(); return pending.promise; }
    })
  });
  await entered.promise;
  const closing = actions.begin("stop");
  await rejected(slow);
  assert.equal(actions.finish(consent), false);
  const sent = [];
  const result = await shiftRequest("shifts", closing, stop, {
    request(_url, init) { sent.push(JSON.parse(init.body)); return response({ ...ok, shift: stopped }); }
  });
  pending.resolve(ok);
  assert.deepEqual(sent, [{ action: "stop", shiftId }]);
  assert.deepEqual(result.shift, stopped);
  assert.equal(actions.finish(closing), true);
  assert.equal(actions.finish(consent), false);
});

for (const stage of ["headers", "json"]) {
  test("the deadline and caller cancellation settle even when " + stage + " ignore abort", async () => {
    for (const end of ["timeout", "cancel"]) {
      const deferred = Promise.withResolvers();
      const data = { ...ok, shift: stopped };
      const reply = response(data);
      let reads = 0;
      reply.json = () => { reads++; return deferred.promise; };
      const fake = transport(() => stage === "headers" ? deferred.promise : reply);
      const result = fake.send("shifts", stop);
      await settle();
      assert.deepEqual(fake.delays, [15000]);
      assert.equal(reads, stage === "json" ? 1 : 0);
      const signal = fake.calls[0].init.signal;
      assert.equal(signal.aborted, false);
      if (end === "timeout") fake.timers.get(0)();
      else fake.controller.abort(new Error(marker));
      await rejected(result);
      assert.equal(signal.aborted, true);
      assert.equal(fake.timers.size, 0);
      deferred.resolve(stage === "headers" ? reply : data);
      await settle();
      assert.equal(reads, stage === "json" ? 1 : 0);
      assert.equal(fake.calls.length, 1);
      assert.equal(fake.timers.size, 0);
    }
  });
}
