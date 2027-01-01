import test from "node:test";
import assert from "node:assert/strict";
import { createSubmission } from "../lib/public-intake.mjs";

function fixture() {
  const form = new FormData();
  form.set("email", "form@example.test");
  form.set("message", "Texte fictif avec & et ?");
  form.set("consent", "on");
  form.set("website", "");
  return form;
}

const success = () => Response.json({ ok: true }, { status: 201 });

test("public intake puts form values only in a JSON body on a fixed local route", async () => {
  for (const endpoint of ["/api/contact", "/api/careers"]) {
    let captured;
    const send = createSubmission(endpoint, (path, options) => {
      captured = { path, options };
      return success();
    });
    const fields = fixture();
    assert.deepEqual(await send(fields), { ok: true });
    assert.equal(captured.path, endpoint);
    const { method, mode, redirect, cache, headers, body } = captured.options;
    assert.equal(method, "POST");
    assert.equal(mode, "same-origin");
    assert.equal(redirect, "error");
    assert.equal(cache, "no-store");
    assert.deepEqual(headers, { "Content-Type": "application/json" });
    assert.deepEqual(JSON.parse(body), { ...Object.fromEntries(fields), consent: true });
  }
  for (const wrong of ["/contact", "/api/contact?q=value", "https://example.test/api/contact"]) {
    assert.throws(() => createSubmission(wrong, assert.fail), /Destination/);
  }
});

test("only one submission can be pending or confirmed for a mounted form", async () => {
  const pending = Promise.withResolvers();
  let calls = 0;
  const send = createSubmission("/api/contact", () => { calls++; return pending.promise; });
  const first = send(fixture());
  assert.equal(await send(fixture()), null);
  pending.resolve(success());
  assert.deepEqual(await first, { ok: true });
  assert.equal(await send(fixture()), null);
  assert.equal(calls, 1);
});

test("required consent and explicit corrections are handled without automatic retries", async () => {
  let calls = 0;
  const send = createSubmission("/api/careers", () => {
    calls++;
    return calls === 1 ? Response.json({ error: "Message invalide." }, { status: 400 }) : success();
  });
  const fields = fixture();
  fields.delete("consent");
  assert.equal((await send(fields)).ok, false);
  assert.equal(calls, 0);
  fields.set("consent", "on");
  assert.deepEqual(await send(fields), { ok: false, message: "Message invalide." });
  assert.equal(calls, 1);
  assert.deepEqual(await send(fields), { ok: true });
  assert.equal(calls, 2);
});

test("a lost or inconsistent acknowledgment never counts as success", async () => {
  for (const respond of [
    () => { throw new Error("sensitive local details"); },
    () => new Response("unexpected", { status: 201 }),
    () => Response.json({ ok: false }, { status: 201 }),
    () => Response.json({ ok: true }, { status: 200 }),
    () => Response.json({ error: "sensitive local details" }, { status: 502 })
  ]) {
    let calls = 0;
    const send = createSubmission("/api/contact", () => { calls++; return respond(); });
    const result = await send(fixture());
    assert.equal(calls, 1);
    assert.equal(result.ok, false);
    assert.match(result.message, /non confirmé/);
    assert.doesNotMatch(result.message, /sensitive/);
  }
});
