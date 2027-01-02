import test from "node:test";
import assert from "node:assert/strict";
import { createSubmission } from "../lib/public-intake.mjs";

function fixture(endpoint = "/api/contact") {
  const form = new FormData();
  form.set("name", "  Formulaire test  ");
  form.set("email", "  form@example.test  ");
  form.set("message", "  Texte fictif avec & et ?  ");
  if (endpoint === "/api/contact") form.set("service", "evenementiel");
  else form.set("interest", "agent");
  form.set("consent", "on");
  form.set("website", "");
  return form;
}

const receiptHeaders = { "Content-Type": "application/json", "Cache-Control": "private, no-store" };
const success = () => Response.json({ ok: true }, { status: 201, headers: receiptHeaders });
const badRequest = { ok: false, message: "Vérifiez les champs du formulaire." };

test("a refusal pauses only manual transmission until the indicated time", async () => {
  for (const endpoint of ["/api/contact", "/api/careers"]) {
    const clock = fakeClock();
    let now = 1700000000123;
    clock.now = () => now;
    const bodies = [];
    const send = createSubmission(endpoint, (_, options) => {
      bodies.push(JSON.parse(options.body));
      return bodies.length === 1
        ? new Response(null, { status: 429, headers: { "Retry-After": "600" } }) : success();
    }, clock);
    const fields = fixture(endpoint);
    const refusal = await send(fields);
    assert.equal(refusal.retryAt, now + 600000);
    assert.match(refusal.message, /heure locale/);
    assert.equal(clock.pending, 0);
    assert.equal(send.allowRetry(), false);
    fields.set("message", "Texte modifié pendant le délai.");
    now += 599999;
    assert.deepEqual(await send(fields, assert.fail), refusal);
    now++;
    assert.equal(bodies.length, 1);
    assert.equal(clock.scheduled, 1);
    assert.deepEqual(await send(fields), { ok: true });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[1].message, fields.get("message"));
  }
});

for (const endpoint of ["/api/contact", "/api/careers"]) {
  test(endpoint + " uses monotonic time for each 429 window and waits for a manual retry", async () => {
    const clock = fakeClock();
    let wall = 1700000000123;
    let elapsed = 0;
    clock.now = () => wall;
    clock.performance = { now: () => elapsed };
    const fields = fixture(endpoint);
    const messages = [];
    const windows = [4, 17];
    const send = createSubmission(endpoint, (_, { body }) => {
      const seconds = windows[messages.length];
      messages.push(JSON.parse(body).message);
      return seconds ? new Response(null, {
        status: 429, headers: { "Retry-After": String(seconds) }
      }) : success();
    }, clock);

    for (const [index, seconds] of windows.entries()) {
      const expected = fields.get("message").trim();
      const refusal = await send(fields);
      const duration = seconds * 1000;
      assert.equal(messages[index], expected);
      assert.equal(refusal.retryAt, wall + duration);
      assert.equal(refusal.remaining(), duration);
      fields.set("message", "Texte modifié pendant le délai " + (index + 1));
      wall += 3600000;
      elapsed += 1000.25;
      assert.equal(refusal.remaining(), duration - 1000);
      assert.deepEqual(await send(fields, assert.fail), refusal);
      wall -= 7200000;
      elapsed += duration - 1000.5;
      assert.equal(refusal.remaining(), 1);
      assert.deepEqual(await send(fields, assert.fail), refusal);
      elapsed += 0.25;
      assert.equal(refusal.remaining(), 0);
      assert.equal(clock.pending, 0);
      assert.equal(clock.scheduled, index + 1);
      assert.equal(messages.length, index + 1);
    }
    assert.deepEqual(await send(fields), { ok: true });
    assert.equal(messages.length, 3);
    assert.equal(messages[2], fields.get("message"));
  });
}

test("an unsupported Retry-After does not disable manual retry or echo the header", async () => {
  for (const value of [null, "0", "-10", "1.25", "1e2", "601", "Sun, 03 Jan 2027 12:00:00 GMT"]) {
    let calls = 0;
    const send = createSubmission("/api/contact", () => ++calls === 1
      ? new Response(null, { status: 429, headers: value ? { "Retry-After": value } : {} })
      : success());
    assert.deepEqual(await send(fixture()), { ok: false, message: "Trop de demandes. Patientez avant de réessayer." });
    assert.equal(calls, 1);
    assert.deepEqual(await send(fixture()), { ok: true });
  }
});

test("public intake puts form values only in a JSON body on a fixed local route", async () => {
  for (const endpoint of ["/api/contact", "/api/careers"]) {
    let captured;
    const send = createSubmission(endpoint, (path, options) => {
      captured = { path, options };
      return success();
    });
    const fields = fixture(endpoint);
    fields.set("unexpected", "ignored");
    assert.deepEqual(await send(fields), { ok: true });
    assert.equal(captured.path, endpoint);
    const { method, mode, redirect, cache, headers, body } = captured.options;
    assert.equal(method, "POST");
    assert.equal(mode, "same-origin");
    assert.equal(redirect, "error");
    assert.equal(cache, "no-store");
    assert.deepEqual(headers, { "Content-Type": "application/json" });
    assert.deepEqual(JSON.parse(body), {
      name: "Formulaire test", email: "form@example.test",
      message: "Texte fictif avec & et ?", consent: true,
      ...(endpoint === "/api/contact"
        ? { service: "evenementiel", organization: "", phone: "" }
        : { interest: "agent", city: "" })
    });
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
  const fields = fixture("/api/careers");
  fields.delete("consent");
  const missing = await send(fields);
  assert.equal(missing.ok, false);
  assert.equal(missing.field, "consent");
  assert.equal(calls, 0);
  fields.set("consent", "on");
  assert.deepEqual(await send(fields), badRequest);
  assert.equal(calls, 1);
  assert.deepEqual(await send(fields), { ok: true });
  assert.equal(calls, 2);
});

test("a lost or inconsistent acknowledgment never counts as success", async () => {
  for (const respond of [
    () => { throw new Error("sensitive local details"); },
    () => new Response("unexpected", { status: 201 }),
    () => Response.json({ ok: false }, { status: 201, headers: receiptHeaders }),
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
    get scheduled() { return next; },
    expire() {
      assert.equal(timers.size, 1);
      const [[id, { fn, ms }]] = timers;
      assert.equal(ms, 45000);
      timers.delete(id);
      fn();
    }
  };
}

for (const endpoint of ["/api/contact", "/api/careers"]) {
  test(endpoint + " requires an exact 201 receipt before confirming delivery", async () => {
    for (const receipt of [
      { ok: true, error: "sensitive" }, { ok: true, extra: null }, [{ ok: true }],
      { ok: "true" }, { ok: 1 }, {}, null
    ]) {
      const clock = fakeClock();
      let calls = 0;
      const send = createSubmission(endpoint, () =>
        ++calls === 1 ? Response.json(receipt, { status: 201, headers: receiptHeaders }) : success(), clock);
      assertUncertain(await send(fixture(endpoint)));
      assert.equal(await send(fixture(endpoint)), null);
      assert.equal(calls, 1);
      assert.equal(send.allowRetry(), true);
      assert.deepEqual(await send(fixture(endpoint)), { ok: true });
      assert.equal(calls, 2);
      assert.equal(clock.pending, 0);
    }
  });

  test(endpoint + " rejects HTTP 400 locally without reading even a stalled response", async () => {
    for (const refusal of [
      Response.json({ error: "sensitive upstream details" }, { status: 400 }),
      new Response("{", { status: 400 }),
      new Response(new ReadableStream(), { status: 400 })
    ]) {
      const clock = fakeClock();
      let calls = 0;
      const send = createSubmission(endpoint, () => ++calls === 1 ? refusal : success(), clock);
      const result = send(fixture(endpoint));
      await Promise.resolve();
      assert.equal(refusal.bodyUsed, false);
      assert.deepEqual(await result, badRequest);
      assert.equal(refusal.bodyUsed, false);
      assert.equal(clock.pending, 0);
      assert.equal(calls, 1);
      assert.equal(send.allowRetry(), false);
      assert.deepEqual(await send(fixture(endpoint)), { ok: true });
      assert.equal(calls, 2);
    }
  });

  test(endpoint + " identifies invalid fields before starting a timer or request and accepts corrections", async () => {
    const clock = fakeClock();
    let calls = 0;
    let starts = 0;
    const starting = () => { starts++; };
    const send = createSubmission(endpoint, () => { calls++; return success(); }, clock);
    const fields = fixture(endpoint);
    const contact = endpoint === "/api/contact";
    const choice = contact ? "service" : "interest";
    const optional = contact ? "organization" : "city";
    for (const [key, value, method = "set"] of [
      ["name", " x "], ["name", "x".repeat(101)], ["email", "invalid@"],
      ["email", "a,b@example.invalid"], ["email", "<reply@example.invalid>"],
      ["email", "a;b@example.invalid"], ["email", "x".repeat(246) + "@example.invalid"],
      ["message", " ".repeat(25)], ["message", "\u0001".repeat(2000)],
      [choice, "unknown"], [optional, "x".repeat(121)],
      ["website", "trap"], ["consent", "true"], ["consent", "on", "append"],
      [choice, fields.get(choice), "append"], [optional, new File(["text"], "sample.txt")]
    ]) {
      const prior = fields.get(key);
      fields[method](key, value);
      const result = await send(fields, starting);
      assert.match(result.message, /\S/);
      assert.deepEqual(result, { ok: false, message: result.message, field: key === "website" ? null : key });
      if (prior === null) fields.delete(key);
      else fields.set(key, prior);
    }
    assert.equal(calls, 0);
    assert.equal(clock.scheduled, 0);
    assert.equal(starts, 0);
    assert.deepEqual(await send(fields, starting), { ok: true });
    assert.equal(starts, 1);
    assert.equal(calls, 1);
  });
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
      // A transport may ignore cancellation and still resolve a pending
      // read. Keep this distinct from native stream cancellation below.
      let cancelled = 0;
      let released = 0;
      const reader = {
        read: delay, cancel() { cancelled++; }, releaseLock() { released++; }
      };
      const send = createSubmission(endpoint, (_, { signal }) => {
        signals.push(signal);
        if (signals.length === 2) return retry.promise;
        if (signals.length > 2) return success();
        return stage === "body" ? {
          status: 201, headers: new Headers(receiptHeaders),
          body: { getReader: () => reader }
        } : delay();
      }, clock);
      assert.equal(send.allowRetry(), false);
      const first = send(fixture(endpoint));
      await started.promise;
      assert.equal(send.allowRetry(), false);
      if (trigger === "timeout") clock.expire();
      else send.interrupt();
      assertUncertain(await first);
      assert.equal(signals[0].aborted, true);
      assert.equal(clock.pending, 0);
      assert.equal(await send(fixture(endpoint)), null);
      assert.equal(send.allowRetry(), true);
      assert.equal(send.allowRetry(), false);
      assert.equal(signals.length, 1, "permission alone never submits");

      const second = send(fixture(endpoint));
      const lateResponse = success();
      late.resolve(stage === "body" ? { done: false, value: new TextEncoder().encode('{"ok":true}') } : lateResponse);
      await late.promise;
      if (stage === "body") {
        assert.equal(cancelled, 1);
        assert.equal(released, 1);
      } else {
        assert.equal(lateResponse.bodyUsed, true, "an abandoned receipt is cancelled on arrival");
        assert.equal(lateResponse.body.locked, false);
      }
      assert.equal(await send(fixture(endpoint)), null, "late success cannot release an in-flight retry");
      assert.equal(signals[1].aborted, false);
      assert.equal(clock.pending, 1);
      retry.resolve(Response.json({ error: "À corriger." }, { status: 400 }));
      assert.deepEqual(await second, badRequest);
      assert.deepEqual(await send(fixture(endpoint)), { ok: true }, "late success cannot lock the corrected submission");
      assert.equal(signals.length, 3);
      assert.equal(clock.pending, 0);
      assert.equal(send.allowRetry(), false);
    });
  }
}

for (const endpoint of ["/api/contact", "/api/careers"]) {
  test(endpoint + " releases the receipt reader even when cancellation never settles", async () => {
    for (const trigger of ["timeout", "interrupt"]) {
      const clock = fakeClock();
      const reading = Promise.withResolvers();
      let cancelled = 0;
      const body = new ReadableStream({
        pull() { reading.resolve(); },
        cancel() { cancelled++; return new Promise(() => {}); }
      }, { highWaterMark: 0 });
      let calls = 0;
      const send = createSubmission(endpoint, () => ++calls === 1
        ? new Response(body, { status: 201, headers: receiptHeaders })
        : success(), clock);
      const first = send(fixture(endpoint));
      await reading.promise;
      assert.equal(body.locked, true);
      if (trigger === "timeout") clock.expire();
      else send.interrupt();
      assertUncertain(await first);
      assert.equal(body.locked, false);
      assert.equal(cancelled, 1);
      assert.equal(clock.pending, 0);
      assert.equal(await send(fixture(endpoint)), null);
      assert.equal(send.allowRetry(), true);
      assert.equal(calls, 1);
      assert.deepEqual(await send(fixture(endpoint)), { ok: true });
      assert.equal(calls, 2);
    }
  });
}

test("network failures, inconsistent acknowledgments and 502 require explicit retry permission", async () => {
  for (const respond of [
    () => Promise.reject(new Error("sensitive")),
    () => new Response("sensitive", { status: 201 }),
    () => Response.json({ ok: false }, { status: 201, headers: receiptHeaders }),
    () => Response.json({ ok: true }, { status: 200 }),
    () => Response.json({ error: "sensitive" }, { status: 502 })
  ]) {
    const clock = fakeClock();
    let calls = 0;
    const send = createSubmission("/api/careers", () => ++calls === 1 ? respond() : success(), clock);
    assertUncertain(await send(fixture("/api/careers")));
    assert.equal(await send(fixture("/api/careers")), null);
    assert.equal(send.allowRetry(), true);
    assert.equal(send.allowRetry(), false);
    assert.equal(calls, 1);
    assert.deepEqual(await send(fixture("/api/careers")), { ok: true });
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
