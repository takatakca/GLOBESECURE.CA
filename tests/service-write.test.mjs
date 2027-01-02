import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { createServiceSubmission, saveServiceDecision } from "../lib/service-submission.mjs";

const id = "3a1e423e-71f5-813c-a7dd-8611d8b04c18";
const key = "dc33db37-da15-4233-b685-5bce3d250b52";
const updated_at = "2027-01-01T10:00:00.000Z";
const input = { service: "alarmes", title: "Visite du site", description: "Une demande de surveillance pour le prochain événement." };
const form = { ...input, consent: true };
const card = { id, createdAt: updated_at };
const created = { request: { ...input, id, created_at: updated_at, updated_at, status: "submitted" }, attemptId: key };
const rows = [created.request];
const decision = { id, action: "acknowledge" };
const saved = { request: { id, updated_at, status: "acknowledged" } };

test("supervisor decisions must correspond to the displayed row and current stage", async () => {
  const calls = [];
  const request = (path, options) => {
    calls.push({ path, options });
    return serviceJson(calls.length === 1 ? saved : { request: { id, updated_at, status: "closed" } });
  };
  for (const [body, list] of [[decision, []], [decision, [saved.request]], [{ id, action: "close" }, rows],
    [{ id: key, action: "acknowledge" }, rows], [{ id, action: "other" }, rows]]) {
    assert.ok((await saveServiceDecision(body, list, { request })).error);
  }
  assert.equal(calls.length, 0);
  assert.deepEqual(await saveServiceDecision({ ...decision, tenant: "ignored" }, rows, { request }), { confirmed: true });
  assert.deepEqual(await saveServiceDecision({ id, action: "close" }, [saved.request], { request }), { confirmed: true });
  assert.equal(calls.length, 2);
  for (const [i, { path, options }] of calls.entries()) {
    assert.equal(path, "/api/supervision/requests");
    assert.equal(options.method, "PATCH");
    assert.equal(options.redirect, "error");
    assert.equal(options.mode, "same-origin");
    assert.deepEqual(JSON.parse(options.body), { id, action: i ? "close" : "acknowledge" });
  }
});

test("wrong or incomplete decision receipts never confirm a transition or expose a remote message", async () => {
  for (const response of [
    serviceJson({ request: { ...saved.request, id: key } }),
    serviceJson({ request: { ...saved.request, status: "closed" } }),
    serviceJson({ request: { ...saved.request, updated_at: "yesterday" } }),
    serviceJson({ request: { ...saved.request, internal_note: "private-value" } }),
    serviceJson({ ...saved, error: "private-value" }),
    serviceJson(saved, { status: 201 }), new Response(JSON.stringify(saved)),
    serviceJson({ error: "private-value" }, { status: 409 })
  ]) {
    const result = await saveServiceDecision(decision, rows, { request: () => response });
    assert.equal(result.confirmed, undefined);
    assert.doesNotMatch(result.error, /private-value/);
    if (response.status === 409) assert.equal(response.bodyUsed, false);
  }
});

test("range-marked POST receipts and refusals leave the same attempt available for a manual retry", async () => {
  const replay = { ...created, replayed: true };
  for (const range of ["", "bytes 0-12/100"]) {
    for (const [status, body] of [[201, created], [200, replay], [400, { error: "private" }]]) {
      const partial = serviceJson(body, { status, headers: { "Content-Range": range } });
      const calls = [];
      let keys = 0;
      const send = createServiceSubmission((_, options) => {
        calls.push(options.body);
        return calls.length === 1 ? partial : serviceJson(replay);
      }, () => { keys++; return key; });
      const result = await send(form);
      assert.equal(result.confirmed, undefined);
      assert.equal(result.needsChoice, true);
      assert.match(result.error, /non confirmé/);
      assert.equal(partial.bodyUsed, false);
      assert.equal(calls.length, 1);
      assert.deepEqual(await send(form), { confirmed: true, replayed: true, card });
      assert.equal(keys, 1);
      assert.equal(calls.length, 2);
      assert.equal(calls[1], calls[0]);
    }
  }
});

test("a range-marked PATCH leaves the decision unconfirmed and available for a manual lookup", async () => {
  for (const range of ["", "bytes 0-12/100"]) {
    for (const [status, body] of [[200, saved], [400, { error: "private" }]]) {
      const partial = serviceJson(body, { status, headers: { "Content-Range": range } });
      let calls = 0;
      const result = await saveServiceDecision(decision, rows, { request: () => { calls++; return partial; } });
      assert.equal(result.confirmed, undefined);
      assert.match(result.error, /non confirmée/);
      assert.deepEqual(result.lookup, decision);
      assert.equal(partial.bodyUsed, false);
      assert.equal(calls, 1);
    }
  }
});

for (const method of ["POST", "PATCH"]) {
  for (const stage of ["headers", "body"]) {
    test(method + " during " + stage + " settles on deadline or departure without an automatic retry", async () => {
      for (const reason of ["deadline", "departure"]) {
        const active = new AbortController();
        const waiting = Promise.withResolvers();
        const late = Promise.withResolvers();
        const timers = new Map();
        const clock = {
          setTimeout(callback, delay) { timers.set(0, { callback, delay }); return 0; },
          clearTimeout(timer) { timers.delete(timer); }
        };
        const calls = [];
        let reads = 0;
        let keys = 0;
        const response = {
          status: method === "POST" ? 201 : 200,
          headers: new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json" }),
          json() { reads++; waiting.resolve(); return late.promise; }
        };
        const request = (_, options) => {
          calls.push(options);
          if (calls.length > 1) return serviceJson({ ...created, replayed: true });
          if (stage === "body") return response;
          waiting.resolve();
          return late.promise;
        };
        const send = createServiceSubmission(request, () => { keys++; return key; }, clock);
        const pending = method === "POST" ? send(form, { signal: active.signal }) :
          saveServiceDecision(decision, rows, { request, clock, signal: active.signal });
        await waiting.promise;
        assert.equal(timers.get(0).delay, 45000);
        if (method === "POST") {
          send.prepareAnother();
          assert.equal((await send(form)).confirmed, undefined);
        }
        if (reason === "deadline") timers.get(0).callback();
        else active.abort();
        const outcome = await pending;
        assert.equal(outcome.confirmed, undefined);
        assert.match(outcome.error, /non confirmé/);
        assert.equal(calls[0].signal.aborted, true);
        assert.equal(timers.size, 0);
        late.resolve(stage === "headers" ? response : method === "POST" ? created : saved);
        await late.promise;
        assert.equal(reads, stage === "body" ? 1 : 0);
        assert.equal(calls.length, 1);
        if (method === "POST") {
          assert.equal(outcome.needsChoice, true);
          assert.deepEqual(await send(form), { confirmed: true, replayed: true, card });
          assert.equal(calls[0].body, calls[1].body);
          assert.equal(keys, 1);
        }
      }
    });
  }
}
