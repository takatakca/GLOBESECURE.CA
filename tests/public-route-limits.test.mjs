import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

test("quote and career limits are independent and throttled requests never reach the outbox", async t => {
  const site = "https://forms.invalid";
  const start = 1700000000000;
  let now = start;
  t.mock.method(Date, "now", () => now);
  withPublicEnv(t, {
    NEXT_PUBLIC_SITE_URL: site, GLOBESECURE_TRUST_PROXY_HEADERS: "true",
    PRIVACY_POLICY_APPROVED: "true", CONTACT_TO_EMAIL: "quotes@example.invalid",
    CAREERS_TO_EMAIL: "careers@example.invalid"
  });
  const routes = [];
  for (const name of ["contact", "careers"]) {
    const { POST, calls } = await loadPublicRoute(name);
    const input = {
      name: "Form test", email: "sender+tag@example.invalid", consent: true,
      message: "A synthetic request for the route test.",
      ...(name === "contact" ? { service: "chantiers" } : { interest: "agent" })
    };
    const submit = () => POST(new Request(site + "/api/" + name, {
      method: "POST", body: JSON.stringify(input),
      headers: { origin: site, "x-real-ip": "192.0.2.12", "content-type": "application/json" }
    }));
    for (let count = 1; count <= 5; count++) {
      const response = await submit();
      assert.equal(response.status, 201);
      assert.equal(response.headers.has("Retry-After"), false);
      assert.equal(calls.length, count);
      assert.equal(calls.at(-1).replyTo, input.email);
    }
    routes.push({ submit, calls });
  }
  for (const [elapsed, seconds] of [[0, "600"], [598999, "2"], [599999, "1"]]) {
    now = start + elapsed;
    for (const { submit, calls } of routes) {
      const refusal = await submit();
      assert.equal(refusal.status, 429);
      assert.equal(refusal.headers.get("Retry-After"), seconds);
      assert.equal(refusal.headers.get("Cache-Control"), "private, no-store");
      assert.deepEqual(Object.keys(await refusal.json()), ["error"]);
      assert.equal(calls.length, 5);
    }
  }
  now = start + 600000;
  for (const { submit, calls } of routes) {
    const response = await submit();
    assert.equal(response.status, 201);
    assert.equal(response.headers.has("Retry-After"), false);
    assert.equal(calls.length, 6);
  }
});
