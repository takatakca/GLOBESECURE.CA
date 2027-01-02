import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { createServiceSubmission } from "../lib/service-submission.mjs";

const input = {
  service: "alarmes", title: "Suivi du bâtiment", consent: true,
  description: "Une demande synthétique pour le bâtiment de démonstration."
};
const keys = ["698b652c-abaa-40af-ba66-e2d41cb11625", "3561f4b9-e776-44b8-bfa8-7be1bb4b7530"];
const receipt = {
  id: "0269d5ae-f54d-8cb9-b76d-3f65572a2fd9", service: input.service, title: input.title,
  description: input.description, status: "submitted",
  created_at: "2028-02-29T23:59:59.999Z", updated_at: "2028-02-29T23:59:59.999Z"
};
const card = { id: receipt.id, createdAt: receipt.created_at };
const created = { attemptId: keys[0], request: receipt };
const replayed = {
  ...created, replayed: true,
  request: { ...receipt, status: "closed", updated_at: "2028-03-01T01:00:00.000Z" }
};

test("invalid Unicode never starts a submission or replaces a lost receipt key", async () => {
  const sent = [];
  let generated = 0;
  const submit = createServiceSubmission((_, options) => {
    sent.push(JSON.parse(options.body));
    if (sent.length === 1) throw Error("lost response");
    return serviceJson(replayed);
  }, () => keys[generated++]);
  const invalid = [
    { title: "   🔒🔒🔒  " }, { description: "🔒".repeat(29) },
    { title: "Objet\u0000invalide" }, { description: input.description + "\ud800" },
  ];
  for (const change of invalid) assert.equal((await submit({ ...input, ...change })).needsChoice, false);
  assert.equal(generated, 0);
  assert.equal(sent.length, 0);
  assert.equal((await submit(input)).needsChoice, true);
  for (const change of invalid) assert.equal((await submit({ ...input, ...change })).needsChoice, true);
  assert.equal(sent.length, 1);
  assert.deepEqual(await submit(input), { confirmed: true, replayed: true, card });
  assert.equal(generated, 1);
  assert.deepEqual(sent, [{ ...input, attemptId: keys[0] }, { ...input, attemptId: keys[0] }]);
});

test("manual retry recovers one receipt and a later intentional submission gets a new key", async () => {
  const sent = [];
  let next = 0;
  const send = createServiceSubmission((path, options) => {
    assert.equal(path, "/api/client/requests");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    sent.push(JSON.parse(options.body));
    if (sent.length === 1) throw Error("response lost");
    if (sent.length === 2) return serviceJson(replayed);
    return serviceJson({ attemptId: keys[1], request: { ...receipt, id: "11af354d-96f7-43ca-8cd8-94799b165b61" } }, { status: 201 });
  }, () => keys[next++]);
  assert.equal((await send({ ...input, attemptId: keys[1], tenant: "other" })).needsChoice, true);
  assert.equal((await send({ ...input, title: "Un autre suivi" })).needsChoice, true);
  assert.equal((await send({ ...input, consent: false })).confirmed, undefined);
  assert.deepEqual(sent, [{ ...input, attemptId: keys[0] }]);
  assert.deepEqual(await send({ ...input, title: "  " + input.title }), { confirmed: true, replayed: true, card });
  assert.deepEqual(sent[1], sent[0]);
  assert.deepEqual(await send(input), { confirmed: true, replayed: false,
    card: { id: "11af354d-96f7-43ca-8cd8-94799b165b61", createdAt: receipt.created_at } });
  assert.equal(sent[2].attemptId, keys[1]);
});

test("a refusal after an ambiguous response does not silently discard the earlier key", async () => {
  const sent = [];
  let next = 0;
  const send = createServiceSubmission((_, options) => {
    sent.push(JSON.parse(options.body).attemptId);
    if (sent.length === 1) return serviceJson({ ...created, request: { ...receipt, title: "Autre" } }, { status: 201 });
    return serviceJson({ error: "Limite atteinte." }, { status: 429 });
  }, () => keys[next++]);
  assert.equal((await send(input)).needsChoice, true);
  assert.equal((await send(input)).needsChoice, true);
  send.prepareAnother();
  assert.deepEqual(sent, [keys[0], keys[0]]);
  assert.equal((await send({ ...input, title: "Autre suivi" })).needsChoice, false);
  assert.deepEqual(sent, [keys[0], keys[0], keys[1]]);
});

test("unconfirmed replies retain the key until the user chooses a new request", async () => {
  for (const respond of [
    () => new Response("unexpected", { status: 201 }),
    () => new Response(JSON.stringify(created), { status: 201, headers: { "Content-Type": "text/plain" } }),
    () => serviceJson(created),
    () => serviceJson({ ...replayed, request: { ...receipt, id: null } }),
    () => serviceJson({ error: "indisponible" }, { status: 503 })
  ]) {
    let keysUsed = 0;
    const send = createServiceSubmission(respond, () => keys[keysUsed++]);
    assert.equal((await send(input)).needsChoice, true);
    assert.equal((await send(input)).needsChoice, true);
    assert.equal(keysUsed, 1);
  }
});

test("an exact receipt confirms a new request or a replay at any valid workflow stage", async () => {
  const send = createServiceSubmission(() => serviceJson(created, { status: 201 }), () => keys[0]);
  assert.deepEqual(await send(input), { confirmed: true, replayed: false, card });
  for (const status of ["submitted", "acknowledged", "closed"]) {
    const response = { ...replayed, request: { ...replayed.request, status } };
    const recover = createServiceSubmission(() => serviceJson(response), () => keys[0]);
    assert.deepEqual(await recover(input), { confirmed: true, replayed: true, card }, status);
  }
});

test("a mismatched or malformed receipt cannot consume the key needed for recovery", async () => {
  const badRows = [
    { id: "unknown" }, { id: [receipt.id] }, { service: "autre" }, { title: "Autre suivi" },
    { description: input.description + "!" }, { status: "acknowledged" }, { status: "closed" },
    { created_at: "2028-02-30T00:00:00.000Z" }, { updated_at: "2028-03-01T01:00:00Z" },
    { updated_at: undefined }, { consent: true }, { author_sub: "private-test-value" }
  ];
  for (const [status, body] of [
    [201, { request: receipt }], [201, { ...created, attemptId: keys[1] }],
    [200, { ...replayed, attemptId: keys[1] }], [201, { ...created, attemptId: [keys[0]] }],
    [201, { ...created, replayed: false }], [201, { ...created, replayed: true }],
    [200, created], [200, { ...replayed, replayed: "true" }],
    [200, { ...replayed, request: { ...receipt, status: "unknown" } }],
    [201, { ...created, error: "private-test-value" }], [200, { ...replayed, extra: true }],
    [201, { ...created, request: [receipt] }], [201, null], [201, [created]],
    ...badRows.map(change => [201, { ...created, request: { ...receipt, ...change } }])
  ]) {
    const attempts = [];
    let generated = 0;
    const submit = createServiceSubmission((_, options) => {
      attempts.push(JSON.parse(options.body));
      return attempts.length === 1 ? serviceJson(body, { status }) : serviceJson(replayed);
    }, () => keys[generated++]);
    const invalid = await submit(input);
    assert.equal(invalid.needsChoice, true, JSON.stringify(body));
    assert.equal(invalid.confirmed, undefined);
    assert.doesNotMatch(invalid.error, /private-test-value/);
    assert.deepEqual(attempts, [{ ...input, attemptId: keys[0] }]);
    assert.deepEqual(await submit(input), { confirmed: true, replayed: true, card });
    assert.deepEqual(attempts, [attempts[0], attempts[0]]);
    assert.equal(generated, 1);
  }
});

test("an upstream error cannot supply text for the client", async () => {
  for (const status of [400, 403, 409, 413, 415, 429, 503]) {
    const submit = createServiceSubmission(() =>
      serviceJson({ error: "private-test-value" }, { status }), () => keys[0]);
    const result = await submit(input);
    assert.equal(result.confirmed, undefined);
    assert.ok(result.error);
    assert.doesNotMatch(result.error, /private-test-value/);
  }
});
