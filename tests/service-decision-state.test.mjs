import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { readDecisionState, saveServiceDecision } from "../lib/service-submission.mjs";

const id = "627c31c3-5011-4f65-878d-5ef2cad8a055";
const lookup = { id, action: "acknowledge" };
const updated_at = "2027-01-01T15:15:00.000Z";
const rows = [{ id, status: "submitted", title: "Synthetic request", updated_at }];
const row = { id, status: "acknowledged", updated_at };

test("only a conflict or uncertain PATCH offers a separate, manual state check", async () => {
  for (const status of [400, 403, 409, 413, 415, 429, 503, 200]) {
    const calls = [];
    const result = await saveServiceDecision({ ...lookup, note: "fixture" }, rows, {
      request(url, options) {
        calls.push([url, options.method]);
        return serviceJson({ error: "not a receipt" }, { status });
      }
    });
    assert.deepEqual(calls, [["/api/supervision/requests", "PATCH"]]);
    assert.deepEqual(result.lookup, [409, 503, 200].includes(status) ? lookup : undefined);
    assert.equal(result.confirmed, undefined);
  }
  const lost = await saveServiceDecision(lookup, rows, { request() { throw new Error(); } });
  assert.deepEqual(lost.lookup, lookup);
});

test("read only the selected state even if the request has already advanced further", async () => {
  for (const status of ["submitted", "acknowledged", "closed"]) {
    const calls = [];
    const result = await readDecisionState({ ...lookup, id: id.toUpperCase(), note: "private" }, {
      request(url, { signal, ...options }) {
        assert.equal(signal.aborted, false);
        calls.push({ url, ...options });
        return serviceJson({ request: { ...row, status } });
      }
    });
    assert.deepEqual(calls, [{
      url: "/api/supervision/requests/state", method: "GET", credentials: "same-origin",
      mode: "same-origin", cache: "no-store", redirect: "error", headers: { "X-Service-Request": id }
    }]);
    assert.deepEqual(result, { status, updatedAt: updated_at });
  }
  assert.deepEqual(await readDecisionState({ id, action: "close" }, {
    request: () => serviceJson({ request: null })
  }), { missing: true });
});

test("access denial ends both decision and state checks before reading even a partial response", async () => {
  for (const status of [401, 403]) {
    for (const headers of [{}, { "Content-Range": "bytes 0-19/100" }]) {
      const replies = [];
      const request = (_, { method }) => {
        const response = serviceJson({ error: "private-value", request: row }, { status, headers });
        replies.push({ method, response });
        return response;
      };
      assert.deepEqual(await readDecisionState(lookup, { request }), { denied: true });
      const result = await saveServiceDecision(lookup, rows, { request });
      assert.deepEqual(result, { denied: true, error: result.error });
      assert.match(result.error, /\S/);
      assert.doesNotMatch(result.error, /private-value/);
      assert.deepEqual(replies.map(reply => reply.method), ["GET", "PATCH"]);
      assert.ok(replies.every(({ response }) => !response.bodyUsed));
    }
  }
});

test("discard unrelated, ambiguous and unvalidated responses", async () => {
  let calls = 0;
  for (const input of [null, {}, { ...lookup, action: "unknown" }, { ...lookup, id: "invalid" }]) {
    assert.equal(await readDecisionState(input, { request() { calls++; } }), null);
  }
  assert.equal(calls, 0);
  for (const bad of [
    new Response(JSON.stringify({ request: row })),
    serviceJson({ request: { ...row, id: "59b6626c-76a7-4ee6-971e-9437fbbabc8b" } }),
    serviceJson({ request: { ...row, status: "other" } }),
    serviceJson({ request: { ...row, updated_at: "yesterday" } }),
    serviceJson({ request: { ...row, internal_note: "private" } }),
    serviceJson({ request: null, reviewer_sub: "private" })
  ]) assert.equal(await readDecisionState(lookup, { request: () => bad }), null);
});

test("a partial state read proves neither a transition nor the absence of a request", async () => {
  for (const candidate of [null, row]) {
    const methods = [];
    let decodes = 0;
    const request = (_, options) => {
      methods.push(options.method);
      if (methods.length === 2) return serviceJson({ request: candidate });
      return {
        status: 200,
        headers: new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json", "Content-Range": "bytes 0-22/200" }),
        json() { decodes++; return { request: candidate }; }
      };
    };
    assert.equal(await readDecisionState(lookup, { request }), null);
    assert.deepEqual(methods, ["GET"]);
    assert.equal(decodes, 0);
    assert.deepEqual(await readDecisionState(lookup, { request }),
      candidate ? { status: row.status, updatedAt: updated_at } : { missing: true });
    assert.deepEqual(methods, ["GET", "GET"]);
  }
});

test("navigation and a 15-second deadline retire an unfinished state read without replay", async () => {
  for (const cancel of [true, false]) {
    const owner = new AbortController();
    const late = Promise.withResolvers();
    const decoding = Promise.withResolvers();
    let expire, cleared = false, calls = 0, child;
    const clock = {
      setTimeout(callback, ms) { assert.equal(ms, 15000); expire = callback; return 0; },
      clearTimeout() { cleared = true; }
    };
    const pending = readDecisionState(lookup, {
      clock, signal: owner.signal, request(_, { signal }) {
        child = signal;
        calls++;
        return { status: 200, headers: new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json" }),
          json() { decoding.resolve(); return late.promise; } };
      }
    });
    await decoding.promise;
    if (cancel) owner.abort();
    else expire();
    assert.equal(await pending, null);
    assert.equal(child.aborted, true);
    assert.equal(cleared, true);
    late.resolve({ request: row });
    await late.promise;
    assert.equal(calls, 1);
  }
});
