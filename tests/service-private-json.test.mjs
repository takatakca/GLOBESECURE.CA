import test from "node:test";
import assert from "node:assert/strict";
import { loadServicePage } from "../lib/service-page.mjs";
import { createServiceSubmission, readDecisionState, saveServiceDecision } from "../lib/service-submission.mjs";

const id = "123e4567-e89b-82d3-a456-426614174000";
const attemptId = "123e4567-e89b-42d3-a456-426614174001";
const time = "2024-02-29T23:59:59.999Z";
const fields = { service: "alarmes", title: "Accès au site", description: "Demande fictive pour vérifier les accès." };
const row = { ...fields, id, status: "submitted", created_at: time, updated_at: time };
const receipt = { attemptId, request: row };
const decision = { id, action: "acknowledge" };
const state = { request: { id, status: "acknowledged", updated_at: time } };
const safe = { "Content-Type": 'Application/JSON; Charset="UTF-8"', "Cache-Control": "private, no-store" };
const unsafe = [
  { "Content-Type": "application/json" },
  ...["private, no-cache", "no-store, public", "no-store, max-age=60", 'extension="no-store"']
    .map(value => ({ ...safe, "Cache-Control": value })),
  ...["application/json, text/html", "application/json; charset=utf-8, application/json",
    "application/json; charset=latin1", "application/json; charset=utf-8; charset=utf-8"]
    .map(value => ({ ...safe, "Content-Type": value })),
  { ...safe, "Content-Range": "" }
];

for (const role of ["client", "supervision"]) {
  test(role + " lists reject unsafe successful responses before reading any private rows", async () => {
    const entry = { ...row, acknowledged_at: null, closed_at: null };
    if (role === "supervision") entry.author_sub = "synthetic";
    const page = { requests: [entry], next_after: null };
    const load = response => loadServicePage("/api/" + role + "/requests",
      { status: "", path: [null] }, { request: () => response });
    for (const headers of unsafe) {
      const response = Response.json(page, { headers });
      const result = await load(response);
      assert.ok(result.error);
      assert.equal(result.page, undefined);
      assert.equal(response.bodyUsed, false);
    }
    assert.deepEqual(await load(Response.json(page, { headers: safe })), { page });
  });
}

test("an unsafe creation, replay or receipt keeps one attempt available for manual verification", async () => {
  for (const headers of unsafe) {
    const replies = [
      Response.json(receipt, { status: 201, headers }),
      Response.json({ ...receipt, replayed: true }, { headers }),
      Response.json(receipt, { headers }),
      Response.json(receipt, { headers: safe })
    ];
    let generated = 0;
    const calls = [];
    const send = createServiceSubmission((_, options) => {
      calls.push(options);
      return replies[calls.length - 1];
    }, () => { generated++; return attemptId; });
    const post = () => send({ ...fields, consent: true });
    for (const [i, act] of [post, post, send.checkReceipt].entries()) {
      const result = await act();
      assert.ok(result.error);
      assert.equal(result.needsChoice, true);
      assert.equal(result.confirmed, undefined);
      assert.equal(result.received, undefined);
      assert.equal(result.card, undefined);
      assert.equal(replies[i].bodyUsed, false);
      assert.equal(calls.length, i + 1);
    }
    assert.equal((await send.checkReceipt()).received, true);
    assert.equal(generated, 1);
    assert.deepEqual(calls.map(call => call.method), ["POST", "POST", "GET", "GET"]);
    assert.equal(JSON.parse(calls[0].body).attemptId, attemptId);
    assert.equal(calls[1].body, calls[0].body);
    assert.ok(calls.slice(2).every(call => call.headers["X-Request-Attempt"] === attemptId));
  }
});

test("unsafe replies cannot confirm a supervisor decision or establish the current state", async () => {
  for (const headers of unsafe) {
    const patch = Response.json(state, { headers });
    const read = Response.json(state, { headers });
    const result = await saveServiceDecision(decision, [row], { request: () => patch });
    assert.equal(result.confirmed, undefined);
    assert.deepEqual(result.lookup, decision);
    assert.equal(patch.bodyUsed, false);
    assert.equal(await readDecisionState(result.lookup, { request: () => read }), null);
    assert.equal(read.bodyUsed, false);
  }
  const request = () => Response.json(state, { headers: safe });
  assert.deepEqual(await readDecisionState(decision, { request }), { status: "acknowledged", updatedAt: time });
  assert.deepEqual(await saveServiceDecision(decision, [row], { request }), { confirmed: true });
});
