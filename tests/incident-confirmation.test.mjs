import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as settle } from "node:timers/promises";
import { submitIncident } from "../lib/incident-submit.mjs";
import { lookupIncident } from "../lib/incident-lookup.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const attemptId = "bbb00000-1111-4000-9000-111111111111";
const scope = { shiftId, attemptId };
const text = { category: "safety", summary: "Une porte temporairement bloquée." };
const draft = { ...scope, ...text };
const incident = { id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T10:00:00.123Z" };
const created = { ...scope, ok: true, incident };
const matched = { ...scope, incident: { ...incident, ...text } };
const successes = [
  [submitIncident, 201, created, "created"],
  [submitIncident, 200, { ...created, replayed: true }, "replayed"],
  [lookupIncident, 200, matched, "matched"]
];

async function exchange(send, status, body, result, expected) {
  const calls = [];
  const outcome = await send(draft, {
    request: () => Response.json(body, { status }),
    onReceipt: (...args) => calls.push(args)
  });
  assert.equal(outcome, result);
  assert.deepEqual(calls, expected);
}

test("each confirmed incident supplies one minimal receipt while retaining its result code", async () => {
  for (const [send, status, body, result] of successes) {
    await exchange(send, status, body, result, [[{ ...incident, shiftId, category: text.category }]]);
    for (const invalid of [
      { ...body, shiftId: attemptId }, { ...body, attemptId: shiftId },
      { ...body, incident: { ...body.incident, id: attemptId } },
      { ...body, incident: { ...body.incident, created_at: "invalid" } },
      { ...body, error: "unexpected" }
    ]) await exchange(send, status, invalid, "unknown", []);
  }
});

test("pending, mismatched, refused and conflicting attempts never publish a receipt", async () => {
  const shifted = { ...scope, code: "INCIDENT_SHIFT_CHANGED" };
  for (const [send, status, body, result] of [
    [lookupIncident, 200, { ...scope, incident: null }, "pending"],
    [lookupIncident, 200, { ...scope, incident: { ...matched.incident, category: "other" } }, "different"],
    [lookupIncident, 200, { ...scope, incident: { ...matched.incident, summary: text.summary + " Suite." } }, "different"],
    [lookupIncident, 409, shifted, "shift"],
    [submitIncident, 409, { ...shifted, error: "Quart fermé." }, "shift"],
    [submitIncident, 409, { ...scope, code: "INCIDENT_ATTEMPT_CONFLICT", error: "Conflit." }, "conflict"],
    [submitIncident, 400, { error: "Données invalides." }, "invalid"],
    [submitIncident, 403, created, "denied"], [lookupIncident, 401, matched, "denied"]
  ]) await exchange(send, status, body, result, []);
});

test("a successful body arriving after cancellation or timeout cannot publish a receipt", async () => {
  for (const [send, status, body] of successes) {
    for (const reason of ["abort", "timeout"]) {
      const owner = new AbortController();
      const entered = Promise.withResolvers();
      const late = Promise.withResolvers();
      const calls = [];
      let expire;
      const result = send(draft, {
        signal: owner.signal,
        clock: {
          setTimeout(fn) { expire = fn; return 0; },
          clearTimeout() { expire = null; }
        },
        request() {
          const response = Response.json(body, { status });
          response.json = () => { entered.resolve(); return late.promise; };
          return response;
        },
        onReceipt: receipt => calls.push(receipt)
      });
      await entered.promise;
      if (reason === "abort") owner.abort();
      else expire();
      assert.equal(await result, "unknown");
      assert.equal(expire, null);
      late.resolve(body);
      await settle();
      assert.deepEqual(calls, []);
    }
  }
});
