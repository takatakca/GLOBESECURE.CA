import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const origin = "https://forms.invalid";
const headers = new Headers({ origin, "Content-Type": "application/json" });

async function unavailable(response, calls) {
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await response.json(), { error: "Service temporairement indisponible." });
  assert.deepEqual(calls, []);
}

for (const route of ["contact", "careers"]) {
  const destination = route === "contact" ? "CONTACT_TO_EMAIL" : "CAREERS_TO_EMAIL";
  const inbox = route + "@example.invalid";
  const settings = {
    NEXT_PUBLIC_SITE_URL: origin, GLOBESECURE_TRUST_PROXY_HEADERS: "false",
    PRIVACY_POLICY_APPROVED: "true", [destination]: inbox
  };
  const payload = JSON.stringify({
    name: "Formulaire test", email: "form@example.invalid", consent: true,
    message: "Demande fictive avec private-test-value.",
    ...(route === "contact" ? { service: "alarmes" } : { interest: "agent" })
  });

  for (const [reason, override] of [
    ["privacy disabled", { PRIVACY_POLICY_APPROVED: "false" }],
    ["missing recipient", { [destination]: "" }],
    ["invalid recipient", { [destination]: "private-test-value" }],
    ["missing SMTP", { SMTP_HOST: "" }]
  ]) {
    test(route + " refuses before acquiring a body reader with " + reason, async t => {
      withPublicEnv(t, { ...settings, ...override });
      const { POST, calls } = await loadPublicRoute(route);
      const getReader = t.mock.fn(() => { throw new Error("unexpected body access"); });
      const response = await POST({ headers, signal: new AbortController().signal, body: { getReader } });
      assert.equal(getReader.mock.callCount(), 0);
      await unavailable(response, calls);
    });
  }

  for (const [key, changed] of [
    ["PRIVACY_POLICY_APPROVED", "false"], [destination, "other@example.invalid"], ["SMTP_HOST", ""]
  ]) {
    test(route + " refuses an upload after " + key + " changes before delivery", async t => {
      withPublicEnv(t, settings);
      const { POST, calls } = await loadPublicRoute(route);
      const original = process.env[key];
      const bytes = new TextEncoder().encode(payload);
      const waiting = Promise.withResolvers();
      const body = new ReadableStream({
        start(source) { source.enqueue(bytes.slice(0, 10)); },
        pull(source) { waiting.resolve(source); }
      }, { highWaterMark: 0 });
      const pending = POST({ headers, signal: new AbortController().signal, body });
      const source = await Promise.race([waiting.promise, pending.then(() => null)]);
      assert.ok(source, "the valid upload must reach the second read");
      assert.deepEqual(calls, []);
      try {
        process.env[key] = changed;
        source.enqueue(bytes.slice(10));
        source.close();
        await unavailable(await pending, calls);
      } finally {
        process.env[key] = original;
      }

      const fresh = await POST(new Request(origin + "/api/" + route, { method: "POST", headers, body: payload }));
      assert.equal(fresh.status, 201);
      assert.deepEqual(await fresh.json(), { ok: true });
      assert.equal(calls.length, 1);
      assert.equal(calls[0].to, inbox);
      assert.equal(calls[0].replyTo, "form@example.invalid");
    });
  }
}
