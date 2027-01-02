import test from "node:test";
import assert from "node:assert/strict";
import { createServiceSubmission } from "../lib/service-submission.mjs";

const input = {
  service: "alarmes", title: "Suivi du bâtiment", consent: true,
  description: "Une demande synthétique pour le bâtiment de démonstration."
};
const keys = ["698b652c-abaa-40af-ba66-e2d41cb11625", "3561f4b9-e776-44b8-bfa8-7be1bb4b7530"];
const receipt = { ...input, id: "0269d5ae-f54d-8cb9-b76d-3f65572a2fd9" };

test("manual retry recovers one receipt and a later intentional submission gets a new key", async () => {
  const sent = [];
  let next = 0;
  const send = createServiceSubmission((path, options) => {
    assert.equal(path, "/api/client/requests");
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    sent.push(JSON.parse(options.body));
    if (sent.length === 1) throw Error("response lost");
    if (sent.length === 2) return Response.json({ request: receipt, replayed: true });
    return Response.json({ request: receipt }, { status: 201 });
  }, () => keys[next++]);
  assert.equal((await send({ ...input, attemptId: keys[1], tenant: "other" })).needsChoice, true);
  assert.equal((await send({ ...input, title: "Un autre suivi" })).needsChoice, true);
  assert.equal((await send({ ...input, consent: false })).confirmed, undefined);
  assert.deepEqual(sent, [{ ...input, attemptId: keys[0] }]);
  assert.deepEqual(await send({ ...input, title: "  " + input.title }), { confirmed: true, replayed: true });
  assert.deepEqual(sent[1], sent[0]);
  assert.deepEqual(await send(input), { confirmed: true, replayed: false });
  assert.equal(sent[2].attemptId, keys[1]);
});

test("a refusal after an ambiguous response does not silently discard the earlier key", async () => {
  const sent = [];
  let next = 0;
  const send = createServiceSubmission((_, options) => {
    sent.push(JSON.parse(options.body).attemptId);
    if (sent.length === 1) return Response.json({ request: { ...receipt, title: "Autre" } }, { status: 201 });
    return Response.json({ error: "Limite atteinte." }, { status: 429 });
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
    () => Response.json({ request: receipt }),
    () => Response.json({ request: { ...receipt, id: null }, replayed: true }),
    () => Response.json({ error: "indisponible" }, { status: 503 })
  ]) {
    let keysUsed = 0;
    const send = createServiceSubmission(respond, () => keys[keysUsed++]);
    assert.equal((await send(input)).needsChoice, true);
    assert.equal((await send(input)).needsChoice, true);
    assert.equal(keysUsed, 1);
  }
});
