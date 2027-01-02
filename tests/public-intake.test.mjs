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

function fakeClock() {
  const timers = new Map();
  let next = 0;
  return {
    setTimeout(fn, ms) { timers.set(next, { fn, ms }); return next++; },
    clearTimeout(id) { timers.delete(id); },
    get pending() { return timers.size; },
    expire() {
      assert.equal(timers.size, 1);
      const [[id, { fn, ms }]] = timers;
      assert.equal(ms, 45000);
      timers.delete(id);
      fn();
    }
  };
}

function assertUncertain(result) {
  assert.equal(result.ok, false);
  assert.equal(result.uncertain, true);
  assert.match(result.message, /non confirmé/);
  assert.doesNotMatch(result.message, /sensitive/);
}

for (const [endpoint, stage] of [["/api/contact", "request"], ["/api/careers", "body"]]) {
  for (const trigger of ["timeout", "interrupt"]) {
    test(endpoint + " " + trigger + " settles a pending " + stage + " even if abort is ignored", async () => {
      const clock = fakeClock();
      const started = Promise.withResolvers();
      const late = Promise.withResolvers();
      const retry = Promise.withResolvers();
      const signals = [];
      function delay() { started.resolve(); return late.promise; }
      const send = createSubmission(endpoint, (_, { signal }) => {
        signals.push(signal);
        if (signals.length === 2) return retry.promise;
        if (signals.length > 2) return success();
        return stage === "body" ? { status: 201, json: delay } : delay();
      }, clock);
      assert.equal(send.allowRetry(), false);
      const first = send(fixture());
      await started.promise;
      assert.equal(send.allowRetry(), false);
      if (trigger === "timeout") clock.expire();
      else send.interrupt();
      assertUncertain(await first);
      assert.equal(signals[0].aborted, true);
      assert.equal(clock.pending, 0);
      assert.equal(await send(fixture()), null);
      assert.equal(send.allowRetry(), true);
      assert.equal(send.allowRetry(), false);
      assert.equal(signals.length, 1, "permission alone never submits");

      const second = send(fixture());
      late.resolve(stage === "body" ? { ok: true } : success());
      await late.promise;
      assert.equal(await send(fixture()), null, "late success cannot release an in-flight retry");
      assert.equal(signals[1].aborted, false);
      assert.equal(clock.pending, 1);
      retry.resolve(Response.json({ error: "À corriger." }, { status: 400 }));
      assert.deepEqual(await second, { ok: false, message: "À corriger." });
      assert.deepEqual(await send(fixture()), { ok: true }, "late success cannot lock the corrected submission");
      assert.equal(signals.length, 3);
      assert.equal(clock.pending, 0);
      assert.equal(send.allowRetry(), false);
    });
  }
}

test("network failures, inconsistent acknowledgments and 502 require explicit retry permission", async () => {
  for (const respond of [
    () => Promise.reject(new Error("sensitive")),
    () => new Response("sensitive", { status: 201 }),
    () => Response.json({ ok: false }, { status: 201 }),
    () => Response.json({ ok: true }, { status: 200 }),
    () => Response.json({ error: "sensitive" }, { status: 502 })
  ]) {
    const clock = fakeClock();
    let calls = 0;
    const send = createSubmission("/api/careers", () => ++calls === 1 ? respond() : success(), clock);
    assertUncertain(await send(fixture()));
    assert.equal(await send(fixture()), null);
    assert.equal(send.allowRetry(), true);
    assert.equal(send.allowRetry(), false);
    assert.equal(calls, 1);
    assert.deepEqual(await send(fixture()), { ok: true });
    assert.equal(clock.pending, 0);
  }
});

test("explicit refusals release the form without automatically resubmitting", async () => {
  for (const status of [400, 403, 413, 415, 429, 503]) {
    const clock = fakeClock();
    let calls = 0;
    const send = createSubmission("/api/contact", () =>
      ++calls === 1 ? Response.json({ error: "Refus." }, { status }) : success(), clock);
    const refusal = await send(fixture());
    assert.equal(refusal.ok, false);
    assert.notEqual(refusal.uncertain, true);
    assert.equal(send.allowRetry(), false);
    assert.equal(calls, 1);
    assert.deepEqual(await send(fixture()), { ok: true });
    assert.equal(calls, 2);
    assert.equal(clock.pending, 0);
  }
});
