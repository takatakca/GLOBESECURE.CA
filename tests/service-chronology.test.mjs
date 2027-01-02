import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { validServicePage } from "../lib/service-page.mjs";
import { createServiceSubmission, saveServiceDecision } from "../lib/service-submission.mjs";

const id = "123e4567-e89b-82d3-a456-426614174000";
const attemptId = "123e4567-e89b-42d3-a456-426614174001";
const earlier = "2024-02-29T23:59:59.999Z";
const created = "2024-03-01T00:00:00.000Z";
const acknowledged = "2024-03-01T00:00:00.001Z";
const closed = "2024-03-01T00:00:00.002Z";
const fields = { service: "chantiers", title: "Accès au site", description: "Demande fictive pour vérifier les accès." };
const submitted = { id, ...fields, status: "submitted", created_at: created, updated_at: created };

for (const role of ["client", "supervision"]) {
  test(role + " checks every known milestone while permitting historical gaps and ties", () => {
    const row = { ...submitted, status: "closed", acknowledged_at: acknowledged, closed_at: closed, updated_at: closed,
      ...(role === "supervision" ? { author_sub: "synthetic" } : {}) };
    const valid = patch => validServicePage({ requests: [{ ...row, ...patch }], next_after: null },
      "/api/" + role + "/requests", { path: [null], status: "" });
    for (const patch of [
      {}, { acknowledged_at: null }, { closed_at: null }, { acknowledged_at: null, closed_at: null },
      { acknowledged_at: created, closed_at: created, updated_at: created },
      { status: "acknowledged", acknowledged_at: null, closed_at: null }
    ]) assert.equal(valid(patch), true);
    for (const patch of [
      { acknowledged_at: earlier }, { acknowledged_at: null, closed_at: earlier },
      { acknowledged_at: closed, closed_at: acknowledged }, { updated_at: acknowledged },
      { closed_at: null, updated_at: created }, { acknowledged_at: null, closed_at: null, updated_at: earlier },
      { status: "submitted", acknowledged_at: null, closed_at: null, updated_at: earlier }
    ]) assert.equal(valid(patch), false, JSON.stringify(patch));
  });
}

test("a backwards submission, replay and receipt preserve the original attempt until a valid manual read", async () => {
  const bad = { attemptId, request: { ...submitted, updated_at: earlier } };
  const replies = [
    serviceJson(bad, { status: 201 }), serviceJson({ ...bad, replayed: true }),
    serviceJson(bad), serviceJson({ attemptId, request: submitted })
  ];
  const calls = [];
  let generated = 0;
  const send = createServiceSubmission((_, options) => {
    calls.push(options);
    return replies.shift();
  }, () => { generated++; return attemptId; });
  const submit = () => send({ ...fields, consent: true });
  for (const act of [submit, submit, send.checkReceipt]) {
    const result = await act();
    assert.ok(result.error);
    assert.equal(result.needsChoice, true);
    assert.equal(result.confirmed, undefined);
    assert.equal(result.received, undefined);
    assert.equal(result.card, undefined);
  }
  assert.equal((await send.checkReceipt()).received, true);
  assert.equal(generated, 1);
  assert.deepEqual(calls.map(call => call.method), ["POST", "POST", "GET", "GET"]);
  assert.ok(calls.every(call => (call.method === "GET" ? call.headers["X-Request-Attempt"] :
    JSON.parse(call.body).attemptId) === attemptId));
});

test("a decision must be at least as recent as the displayed update, even when creation was earlier", async () => {
  const decision = { id, action: "close" };
  const row = { ...submitted, status: "acknowledged", updated_at: acknowledged, acknowledged_at: acknowledged,
    closed_at: null, author_sub: "synthetic" };
  const calls = [];
  const save = (displayed, updated_at) => saveServiceDecision(decision, [displayed], {
    request(_, options) {
      calls.push(options.method);
      return serviceJson({ request: { id, status: "closed", updated_at } });
    }
  });
  const missing = { ...row };
  delete missing.updated_at;
  for (const invalid of [missing, { ...row, updated_at: null }, { ...row, updated_at: "2024-02-30T00:00:00.000Z" }]) {
    assert.ok((await save(invalid, closed)).error);
  }
  assert.deepEqual(calls, []);
  const stale = await save(row, created);
  assert.equal(stale.confirmed, undefined);
  assert.ok(stale.error);
  assert.deepEqual(stale.lookup, decision);
  for (const time of [acknowledged, closed]) assert.deepEqual(await save(row, time), { confirmed: true });
  assert.deepEqual(calls, ["PATCH", "PATCH", "PATCH"]);
});

test("a pending response cannot use a replacement timestamp to confirm an older decision", async () => {
  const row = { ...submitted, status: "acknowledged", updated_at: acknowledged };
  const decision = { id, action: "close" };
  const reply = Promise.withResolvers();
  const pending = saveServiceDecision(decision, [row], { request: () => reply.promise });
  row.updated_at = created;
  reply.resolve(serviceJson({ request: { id, status: "closed", updated_at: created } }));
  const result = await pending;
  assert.equal(result.confirmed, undefined);
  assert.deepEqual(result.lookup, decision);
});
