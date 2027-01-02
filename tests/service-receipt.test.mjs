import test from "node:test";
import { serviceJson } from "./fixtures/service-response.mjs";
import assert from "node:assert/strict";
import { createServiceSubmission } from "../lib/service-submission.mjs";
import { requestAttempt } from "../lib/client-requests.mjs";

const first = "123e4567-e89b-42d3-a456-426614174001";
const second = "123e4567-e89b-42d3-a456-426614174002";
const input = { title: "Entrée du site", description: "Surveillance fictive du site pendant la fin de semaine.",
  service: "chantiers", consent: true };
const row = { id: "123e4567-e89b-82d3-a456-426614174003", title: input.title, description: input.description,
  service: input.service, status: "submitted", created_at: "2027-01-01T15:00:00.000Z", updated_at: "2027-01-01T15:00:00.000Z" };
const receipt = { request: row, attemptId: first };

function fixture(read, clock) {
  const calls = [];
  let keys = 0;
  const submit = createServiceSubmission((path, options) => {
    calls.push({ path, options });
    if (options.method === "POST") throw Error("response lost");
    return read();
  }, () => [first, second][keys++], clock);
  return { calls, submit };
}

test("a receipt lookup accepts exactly one normalized v4 attempt key", () => {
  assert.equal(requestAttempt(first.toUpperCase()), first);
  for (const key of [null, "", [first], row.id, first + ", " + first, " " + first, first + " "]) {
    assert.equal(requestAttempt(key), null);
  }
});

for (const status of ["submitted", "acknowledged", "closed"]) {
  test("retrieve a " + status + " receipt without sending the edited draft or consuming another attempt", async () => {
    const { calls, submit } = fixture(() => serviceJson({ ...receipt, request: { ...row, status } }));
    assert.equal(await submit.checkReceipt(), null);
    assert.equal((await submit(input)).needsChoice, true);
    const edited = { ...input, title: "Texte modifié" };
    assert.equal((await submit(edited)).needsChoice, true);
    const result = await submit.checkReceipt();
    assert.equal(result.received, true);
    assert.equal(result.needsChoice, true);
    assert.deepEqual(result.card, { id: row.id, createdAt: row.created_at });
    assert.equal(JSON.stringify(result).includes(first), false);
    assert.equal(JSON.stringify(result).includes(input.description), false);
    assert.equal((await submit(edited)).received, true);
    assert.equal(calls.length, 2);
    const { path, options } = calls[1];
    assert.equal(path, "/api/client/requests/receipt");
    const { signal, ...settings } = options;
    assert.ok(signal instanceof AbortSignal);
    assert.deepEqual(settings, { method: "GET", mode: "same-origin", credentials: "same-origin",
      redirect: "error", cache: "no-store", headers: { "X-Request-Attempt": first } });
    submit.prepareAnother();
    assert.equal(await submit.checkReceipt(), null);
    await submit(edited);
    assert.equal(JSON.parse(calls[2].options.body).attemptId, second);
  });
}

test("only an exact empty receipt indicates a momentary absence", async () => {
  const replies = [
    () => serviceJson({ attemptId: first, request: null }),
    () => serviceJson({ attemptId: second, request: null }),
    () => serviceJson({ ...receipt, request: { ...row, title: "Different" } }),
    () => serviceJson({ ...receipt, request: { ...row, internal_note: "private" } }),
    () => serviceJson({ ...receipt, replayed: true }),
    () => serviceJson({ ...receipt, attemptId: second }),
    () => serviceJson(receipt, { status: 201 }),
    () => serviceJson({ error: "private" }, { status: 403 }),
    () => new Response(JSON.stringify(receipt)),
    () => serviceJson(receipt),
  ];
  const { calls, submit } = fixture(() => replies.shift()());
  await submit(input);
  assert.match((await submit.checkReceipt()).message, /Aucun reçu pour le moment/);
  while (replies.length > 1) {
    const invalid = await submit.checkReceipt();
    assert.equal(invalid.needsChoice, true);
    assert.doesNotMatch(invalid.error, /private|Aucun reçu/);
  }
  assert.equal((await submit.checkReceipt()).received, true);
  assert.equal(calls.filter(call => call.options.method === "POST").length, 1);
  assert.ok(calls.slice(1).every(call => call.options.headers["X-Request-Attempt"] === first));
});

test("a range-marked lookup proves neither receipt nor absence and preserves the pending key", async () => {
  for (const range of ["", "bytes 0-12/100"]) {
    for (const body of [receipt, { attemptId: first, request: null }]) {
      const partial = serviceJson(body, { headers: { "Content-Range": range } });
      const replies = [partial, serviceJson(receipt)];
      const { calls, submit } = fixture(() => replies.shift());
      await submit(input);
      const result = await submit.checkReceipt();
      assert.equal(result.needsChoice, true);
      assert.ok(result.error);
      assert.equal(result.received, undefined);
      assert.equal(result.message, undefined);
      assert.equal(partial.bodyUsed, false);
      assert.equal(calls.length, 2);
      assert.equal((await submit.checkReceipt()).received, true);
      assert.deepEqual(calls.map(call => call.options.method), ["POST", "GET", "GET"]);
      assert.ok(calls.slice(1).every(call => call.options.headers["X-Request-Attempt"] === first));
    }
  }
});

for (const reason of ["deadline", "hidden"]) {
  test("a pending GET blocks writes and cannot confirm after " + reason, async () => {
    const owner = new AbortController();
    const waiting = Promise.withResolvers();
    const entered = Promise.withResolvers();
    let timer;
    const clock = {
      setTimeout(fn, ms) { timer = { fn, ms }; return timer; },
      clearTimeout(key) { if (key === timer) timer = null; },
    };
    const { calls, submit } = fixture(() => ({
      status: 200, headers: new Headers({ "Cache-Control": "private, no-store", "Content-Type": "application/json" }),
      json() { entered.resolve(); return waiting.promise; },
    }), clock);
    await submit(input);
    const read = submit.checkReceipt({ signal: owner.signal });
    await entered.promise;
    assert.equal(timer.ms, 15000);
    assert.equal(await submit.checkReceipt(), null);
    submit.prepareAnother();
    assert.equal((await submit(input)).needsChoice, true);
    assert.equal(calls.length, 2);
    if (reason === "deadline") timer.fn();
    else owner.abort();
    const result = await read;
    if (reason === "deadline") assert.ok(result.error);
    else assert.equal(result, null);
    assert.equal(timer, null);
    assert.equal(calls[1].options.signal.aborted, true);
    waiting.resolve(receipt);
    await waiting.promise;
    await submit(input);
    assert.equal(JSON.parse(calls[2].options.body).attemptId, first);
  });
}
