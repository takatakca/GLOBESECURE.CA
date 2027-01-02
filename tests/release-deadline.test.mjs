import test from "node:test";
import assert from "node:assert/strict";
import { checkRelease } from "../lib/release-health.mjs";

const expected = "a".repeat(40);
const timestamp = "2026-07-01T12:00:00.000Z";
const headers = { "Content-Type": "application/json", "Cache-Control": "no-store" };

function probe(reply, sha = expected) {
  const signals = [];
  const timers = new Map();
  let scheduled = 0;
  const clock = {
    setTimeout(fn, ms) {
      timers.set(scheduled, { fn, ms });
      return scheduled++;
    },
    clearTimeout(id) { timers.delete(id); }
  };
  const result = checkRelease(sha, {
    clock, now: () => Date.parse(timestamp),
    request(_url, { signal }) { signals.push(signal); return reply; }
  });
  return {
    result, signals, timers,
    get scheduled() { return scheduled; },
    expire() {
      assert.equal(timers.size, 1);
      const { fn, ms } = timers.get(0);
      assert.equal(ms, 8000);
      timers.delete(0);
      fn();
    }
  };
}

async function expectTimeout(check) {
  check.expire();
  const outcome = await check.result;
  assert.equal(outcome.reason, "timeout");
  assert.equal(outcome.available, false);
  assert.equal(outcome.verified, false);
  assert.equal(check.signals.length, 1);
  assert.equal(check.signals[0].aborted, true);
  assert.equal(check.timers.size, 0);
}

test("a request ignoring abort times out before headers and discards the late body unread", async () => {
  const late = Promise.withResolvers();
  const check = probe(late.promise);
  await expectTimeout(check);
  const discarded = Promise.withResolvers();
  let reads = 0;
  const body = new ReadableStream({
    pull() { reads++; },
    cancel() { discarded.resolve(); }
  }, { highWaterMark: 0 });
  late.resolve(new Response(body, { headers }));
  await discarded.promise;
  assert.equal(reads, 0);
  assert.equal(body.locked, false);
  assert.equal(check.signals.length, 1);
});

test("the deadline cancels a pending read and releases its reader lock", async () => {
  const reading = Promise.withResolvers();
  let cancellations = 0;
  const body = new ReadableStream({
    pull() { reading.resolve(); },
    cancel() { cancellations++; }
  }, { highWaterMark: 0 });
  const check = probe(new Response(body, { headers }));
  await reading.promise;
  assert.equal(body.locked, true);
  await expectTimeout(check);
  assert.equal(cancellations, 1);
  assert.equal(body.locked, false);
});

test("a 503 resolves without waiting for a stalled cancellation", async () => {
  let cancellations = 0;
  const body = new ReadableStream({
    cancel() { cancellations++; return new Promise(() => {}); }
  });
  const check = probe(new Response(body, { status: 503 }));
  assert.deepEqual(await check.result, { available: false, verified: false, status: 503, reason: "http_status" });
  assert.equal(cancellations, 1);
  assert.equal(check.signals.length, 1);
  assert.equal(check.timers.size, 0);
});

test("a fast match clears timer zero and an invalid SHA schedules nothing", async () => {
  const healthy = { ok: true, service: "globesecure-web", release: expected, timestamp };
  const fast = probe(Response.json(healthy, { headers }));
  assert.equal((await fast.result).reason, "match");
  assert.equal(fast.signals.length, 1);
  assert.equal(fast.scheduled, 1);
  assert.equal(fast.timers.size, 0);

  const invalid = probe(null, "local");
  assert.equal((await invalid.result).reason, "invalid_expected_sha");
  assert.equal(invalid.signals.length, 0);
  assert.equal(invalid.scheduled, 0);
});
