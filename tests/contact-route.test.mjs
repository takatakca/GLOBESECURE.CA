import test from "node:test";
import assert from "node:assert/strict";
import { loadPublicRoute, withPublicEnv } from "./helpers/public-route.mjs";

const { POST, calls } = await loadPublicRoute("contact");
const site = "https://quote.invalid";
const form = {
  name: "Test QA", email: "qa@example.invalid", message: "Demande de devis pour un chantier.",
  service: "chantiers", consent: true
};
const inbox = "inbox@example.invalid";
const cases = [
  ["disabled form", 503, { approved: false }],
  ["other origin", 403, { origin: "https://other.invalid" }],
  ["wrong content type", 415, { type: "text/plain" }],
  ["malformed JSON", 400, { raw: "{" }],
  ["oversized body", 413, { raw: "x".repeat(12001) }],
  ["no consent", 400, { fields: { consent: false } }],
  ["invalid service", 400, { fields: { service: "unknown" } }],
  ["no recipient", 503, { to: "" }],
  ["invalid recipient", 503, { to: "invalid" }],
  ["invalid reply address", 400, { fields: { email: "a,b@example.invalid" } }],
  ["failed delivery", 502, { fields: { email: "fail@example.invalid" } }],
  ["valid quote", 201, {}],
];
for (const [label, status, opts] of cases) {
  test("POST contact / " + label, async t => {
    withPublicEnv(t, { NEXT_PUBLIC_SITE_URL: site, CONTACT_TO_EMAIL: opts.to ?? inbox,
      GLOBESECURE_TRUST_PROXY_HEADERS: "false", PRIVACY_POLICY_APPROVED: String(opts.approved ?? true) });
    const before = calls.length;
    const response = await POST(new Request(site + "/api/contact", {
      method: "POST", headers: { origin: opts.origin ?? site, "content-type": opts.type ?? "application/json" },
      body: opts.raw ?? JSON.stringify({ ...form, ...opts.fields }),
    }));
    assert.equal(response.status, status);
    assert.equal(calls.length - before, [502, 201].includes(status) ? 1 : 0);
    const result = await response.json();
    if (status === 201) {
      assert.deepEqual(result, { ok: true });
      assert.equal(calls.at(-1).to, inbox);
      assert.equal(calls.at(-1).replyTo, form.email);
      assert.ok(calls.at(-1).text.includes(form.message));
    } else {
      assert.equal(typeof result.error, "string");
      assert.equal(result.ok, undefined);
    }
  });
}
