import test from "node:test";
import assert from "node:assert/strict";
import { planIncident } from "../lib/incident-review.mjs";
import { submitIncident } from "../lib/incident-submit.mjs";

const shiftId = "aaa00000-1111-4000-9000-111111111111";
const attemptId = "bbb00000-1111-4000-9000-111111111111";
const incident = { id: "ccc00000-1111-8000-9000-111111111111", created_at: "2028-02-29T10:00:00.123Z" };
const created = { ok: true, shiftId, attemptId, incident };
const refusal = { error: "Demande trop volumineuse." };

function sizedDraft(bytes) {
  // Count both UUIDs and the escaped quotes and backslash on the wire.
  const draft = { shiftId, category: "safety", summary: 'Zone "A" \\ ' + "雪".repeat(3945) };
  const used = Buffer.byteLength(JSON.stringify({ ...draft, attemptId }), "utf8");
  draft.summary += "x".repeat(bytes - used);
  assert.ok(draft.summary.length <= 4000);
  assert.equal(Buffer.byteLength(JSON.stringify({ ...draft, attemptId }), "utf8"), bytes);
  return draft;
}

test("exactly 12000 serialized UTF-8 bytes can be planned and submitted once", async () => {
  const draft = sizedDraft(12000);
  const plan = planIncident(draft, null, null, () => attemptId);
  assert.deepEqual(plan, { kind: "send", body: { ...draft, attemptId } });
  const calls = [];
  const result = await submitIncident(plan.body, {
    request(_, options) { calls.push(options); return Response.json(created, { status: 201 }); }
  });
  assert.equal(result, "created");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].mode, "same-origin");
  assert.equal(Buffer.byteLength(calls[0].body, "utf8"), 12000);
  assert.deepEqual(JSON.parse(calls[0].body), plan.body);
});

test("one extra byte blocks key generation and direct submission even within the character limit", async () => {
  const draft = sizedDraft(12001);
  let keys = 0, requests = 0;
  const plan = planIncident(draft, null, null, () => { keys++; return attemptId; });
  assert.deepEqual(plan, { kind: "tooLarge" });
  assert.equal(keys, 0);
  const result = await submitIncident({ ...draft, attemptId }, {
    request() { requests++; return Response.json(created, { status: 201 }); }
  });
  assert.equal(result, "tooLarge");
  assert.equal(requests, 0);
});

test("only the exact server size refusal confirms a 413 without retrying", async () => {
  const body = { ...sizedDraft(12000), attemptId };
  for (const [data, expected] of [
    [refusal, "tooLarge"], [{ message: refusal.error }, "unknown"],
    [{ error: "Unrelated refusal" }, "unknown"], [{ ...refusal, ok: true }, "unknown"]
  ]) {
    let requests = 0;
    const result = await submitIncident(body, {
      request() { requests++; return Response.json(data, { status: 413 }); }
    });
    assert.equal(result, expected);
    assert.equal(requests, 1);
  }
});
