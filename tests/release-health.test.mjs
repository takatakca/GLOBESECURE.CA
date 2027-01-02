import test from "node:test";
import assert from "node:assert/strict";
import { checkRelease, exitStatus } from "../lib/release-health.mjs";

const expected = "0123456789abcdef".repeat(2) + "01234567";
const now = () => Date.parse("2026-07-01T12:00:00.000Z");
const marker = "private-test-value";
const healthy = {
  ok: true, service: "globesecure-web", release: expected, timestamp: new Date(now()).toISOString()
};
const headers = { "Cache-Control": "no-store", "Content-Type": "application/json; charset=utf-8" };

function response(body = healthy, options = {}) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { headers, ...options });
}

async function probe(reply) {
  const calls = [];
  const result = await checkRelease(expected, {
    now,
    request: async (url, options) => {
      calls.push({ url, options });
      if (reply instanceof Error) throw reply;
      return reply;
    }
  });
  assert.equal(calls.length, 1);
  const [{ url, options }] = calls;
  assert.equal(url, "https://globesecure.ca/api/health");
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "manual");
  assert.equal(options.credentials, "omit");
  assert.equal(options.cache, "no-store");
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers, { Accept: "application/json" });
  assert.equal(typeof result.available, "boolean");
  assert.equal(typeof result.verified, "boolean");
  assert.equal(typeof result.reason, "string");
  assert.ok(!JSON.stringify(result).includes(marker), "Do not expose private response or error text");
  return result;
}

test("a fresh matching release verifies, and a later check cannot reuse the earlier result", async () => {
  const match = await probe(response());
  assert.equal(match.available, true);
  assert.equal(match.verified, true);
  assert.equal(exitStatus(match), 0);
  for (const release of ["local", "b".repeat(40)]) {
    const other = await probe(response({ ...healthy, release }));
    assert.equal(other.available, true);
    assert.equal(other.verified, false);
    assert.equal(exitStatus(other), 2);
  }
});

test("an invalid expected release never triggers a request", async () => {
  let calls = 0;
  const request = async () => { calls++; return response(); };
  for (const value of [undefined, null, "", "local", "0".repeat(40), "g".repeat(40),
    expected.toUpperCase(), expected.slice(1), expected + "0", expected + "\n"]) {
    const result = await checkRelease(value, { request, now });
    assert.equal(result.verified, false);
    assert.equal(exitStatus(result), 64);
    assert.equal(calls, 0);
  }
});

test("wrong identity, stale or malformed timestamps and unsuccessful health cannot verify", async () => {
  for (const change of [
    { ok: false }, { ok: "true" }, { service: marker }, { release: marker },
    { timestamp: new Date(now() - 600000).toISOString() }, { timestamp: "invalid" }, { timestamp: undefined }
  ]) {
    assert.equal((await probe(response({ ...healthy, ...change }))).verified, false);
  }
});

test("redirects, non-200 responses and missing cache or JSON safeguards cannot verify", async () => {
  for (const options of [
    { status: 302, headers: { ...headers, Location: "https://example.test/" + marker } },
    { status: 201 }, { status: 404 }, { status: 503 },
    { headers: { "Content-Type": "application/json" } },
    { headers: { ...headers, "Cache-Control": "public, max-age=60" } },
    { headers: { ...headers, "Content-Type": "text/plain" } }
  ]) {
    assert.equal((await probe(response(healthy, options))).verified, false);
  }
});

test("reject malformed or oversized bodies and keep transport errors private", async () => {
  const oversized = JSON.stringify(healthy).padEnd(8193, " ");
  for (const reply of [response("{" + marker), response(oversized), new Error(marker)]) {
    assert.equal((await probe(reply)).verified, false);
  }
});

test("a cached or old response cannot establish present availability", async () => {
  for (const reply of [
    response(healthy, { headers: { ...headers, Age: "9" } }),
    response(healthy, { headers: { ...headers, "Cache-Control": 'private="no-store"' } }),
    response({ ...healthy, timestamp: new Date(now() - 90001).toISOString() }),
    response({ ...healthy, timestamp: new Date(now() + 90001).toISOString() })
  ]) {
    const result = await probe(reply);
    assert.equal(result.available, false);
    assert.equal(exitStatus(result), 1);
  }
});

test("byte limit is enforced across chunks without a content length", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      const bytes = new TextEncoder();
      controller.enqueue(bytes.encode(JSON.stringify(healthy).padEnd(8192, " ")));
      controller.enqueue(bytes.encode(" "));
    },
    cancel() { cancelled = true; }
  });
  const refusal = await probe(new Response(body, { headers }));
  assert.equal(refusal.verified, false);
  assert.equal(cancelled, true);
  const exact = await probe(response(JSON.stringify(healthy).padEnd(8192, " ")));
  assert.equal(exact.verified, true);
});
